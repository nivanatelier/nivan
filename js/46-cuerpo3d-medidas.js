// NIVAN · Cuerpo 3D: deforma la malla del modelo según las medidas (cm), el género y los deslizadores.
// IMPORTANTE: las medidas (busto, cintura, cadera, altura) son solo de REFERENCIA y ya no deforman el modelo desde la app.
// La forma se esculpe tocando el cuerpo y arrastrando (pincel: calcularPincel / esculpir, más abajo).
// Hay dos modelos (modelos/cuerpo3d-mujer.glb y modelos/cuerpo3d-hombre.glb), cada uno con su cuerpo, ojos, cejas, pestañas, dientes y lengua.
// No usa el esqueleto: se deforma por zonas (busto, cintura, cadera, muslos, brazos y altura).
// La grasa corporal engrosa TODO el cuerpo: torso (cintura, panza, cadera, busto), muslos y brazos. Hacia el lado "delgado" cambia menos que hacia el lado "con grasa".
// Es solo matemática sobre listas de números, no usa Three.js: lo usa iniciarCuerpo3D() (12-limites-archivos.js).
// También trae: Cuerpo3DNivan.Respiracion (el cuerpo respira y se mece en reposo) y Cuerpo3DNivan.Ropa (remera y pantalón del armario, con física de tela).
var Cuerpo3DNivan = (function () {
    'use strict';

    // Cada modelo trae sus propias medidas y alturas de referencia (1 unidad del modelo = 10 cm).
    //  base    = medidas del modelo tal como viene (cm), tomadas sobre la malla.
    //  y       = alturas (en unidades del modelo) donde está cada zona del cuerpo.
    //  hombroX = distancia del eje del cuerpo a la articulación del hombro.
    var PERFILES = {
        Mujer: {
            archivo: '/modelos/cuerpo3d-mujer.glb',
            base: { altura: 155, busto: 84, cintura: 63, cadera: 92 },
            hombroX: 1.5,
            y: { pies: 0.007, rodilla: 4.35, entrepierna: 6.9, cadera: 7.5, cintura: 10.0, busto: 11.37, hombro: 12.0, cuello: 13.0, tope: 15.503 }
        },
        Hombre: {
            archivo: '/modelos/cuerpo3d-hombre.glb',
            base: { altura: 170.5, busto: 100, cintura: 75, cadera: 98 },
            hombroX: 2.0,
            y: { pies: -0.006, rodilla: 4.75, entrepierna: 7.4, cadera: 8.5, cintura: 10.6, busto: 12.6, hombro: 13.4, cuello: 14.4, tope: 17.04 }
        }
    };
    var LIMITES = { altura: [120, 215], busto: [60, 160], cintura: [45, 160], cadera: [70, 170] };

    // Cuánto cambia cada zona con el deslizador de grasa al llegar al extremo (0,15 = 15 % más ancho).
    var GRASA = { hombro: 0.03, busto: 0.06, cintura: 0.15, cadera: 0.09, panza: 0.10, muslo: 0.10, pantorrilla: 0.08 };

    // El cálculo se hace en un cuerpo "de referencia" (alturas canónicas) y cada modelo se acomoda a él
    // con sus propias alturas: así los dos cuerpos, aunque tengan otras proporciones, se deforman igual.
    var ORDEN = ['pies', 'rodilla', 'entrepierna', 'cadera', 'cintura', 'busto', 'hombro', 'cuello', 'tope'];
    var CANON = { pies: -2.75, rodilla: -1.7, entrepierna: -0.82, cadera: -0.64, cintura: -0.17, busto: 0.17, hombro: 0.5, cuello: 0.66, tope: 1.109 };
    var K_REF = 3.86;   // alto del cuerpo de referencia

    var Y_CUELLO = CANON.cuello, Y_HOMBRO = CANON.hombro, Y_BUSTO = CANON.busto, Y_CINTURA = CANON.cintura, Y_CADERA = CANON.cadera, Y_ENTREPIERNA = CANON.entrepierna;

    function ss(t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); }
    function mezcla(a, b, t) { return a + (b - a) * t; }
    function gauss(y, c, s) { var d = (y - c) / s; return Math.exp(-d * d); }

    // Valor suave entre puntos [y, valor] ordenados de arriba hacia abajo.
    function curva(y, pts) {
        if (y >= pts[0][0]) return pts[0][1];
        for (var i = 1; i < pts.length; i++) {
            if (y >= pts[i][0]) {
                var t = (pts[i - 1][0] - y) / (pts[i - 1][0] - pts[i][0]);
                return mezcla(pts[i - 1][1], pts[i][1], ss(t));
            }
        }
        return pts[pts.length - 1][1];
    }

    // Pasa una altura del modelo a la altura equivalente del cuerpo de referencia (lineal entre zonas).
    function aCanonica(y, xs, cs) {
        var n = xs.length, i;
        if (y <= xs[0]) return cs[0] + (y - xs[0]) * (cs[1] - cs[0]) / (xs[1] - xs[0]);
        for (i = 1; i < n; i++) {
            if (y <= xs[i]) return cs[i - 1] + (y - xs[i - 1]) * (cs[i] - cs[i - 1]) / (xs[i] - xs[i - 1]);
        }
        return cs[n - 1] + (y - xs[n - 1]) * (cs[n - 1] - cs[n - 2]) / (xs[n - 1] - xs[n - 2]);
    }

    // Tabla a paso fijo: cada casilla guarda el centro (a, b) de los puntos que caen en ella.
    function tablaCentros(paso, desde, cantidad) {
        var t = { paso: paso, desde: desde, n: cantidad, minA: [], maxA: [], minB: [], maxB: [], a: [], b: [] };
        for (var i = 0; i < cantidad; i++) { t.minA.push(Infinity); t.maxA.push(-Infinity); t.minB.push(Infinity); t.maxB.push(-Infinity); }
        return t;
    }
    function sumarATabla(t, clave, a, b) {
        var i = Math.round((clave - t.desde) / t.paso);
        if (i < 0 || i >= t.n) return;
        if (a < t.minA[i]) t.minA[i] = a; if (a > t.maxA[i]) t.maxA[i] = a;
        if (b < t.minB[i]) t.minB[i] = b; if (b > t.maxB[i]) t.maxB[i] = b;
    }
    function cerrarTabla(t) {
        var i, ultimoA = 0, ultimoB = 0;
        for (i = 0; i < t.n; i++) {
            if (t.maxA[i] > -Infinity) { ultimoA = (t.minA[i] + t.maxA[i]) / 2; ultimoB = (t.minB[i] + t.maxB[i]) / 2; }
            t.a[i] = ultimoA; t.b[i] = ultimoB;
        }
        for (i = t.n - 1; i >= 0; i--) { if (t.maxA[i] > -Infinity) { ultimoA = t.a[i]; ultimoB = t.b[i]; } else { t.a[i] = ultimoA; t.b[i] = ultimoB; } }
        // Suaviza un poco para que el pivote no tiemble de una altura a la otra.
        var a2 = t.a.slice(), b2 = t.b.slice();
        for (i = 1; i < t.n - 1; i++) { a2[i] = (t.a[i - 1] + t.a[i] * 2 + t.a[i + 1]) / 4; b2[i] = (t.b[i - 1] + t.b[i] * 2 + t.b[i + 1]) / 4; }
        t.a = a2; t.b = b2;
    }
    function leerTabla(t, clave, campo) {
        var f = (clave - t.desde) / t.paso;
        if (f <= 0) return t[campo][0];
        if (f >= t.n - 1) return t[campo][t.n - 1];
        var i = Math.floor(f);
        return mezcla(t[campo][i], t[campo][i + 1], f - i);
    }

    // Se llama una vez con la malla original de un género.
    //  genero      = 'Mujer' o 'Hombre'
    //  base        = posiciones (x,y,z,x,y,z...) de TODAS las piezas juntas: primero el cuerpo y después ojos, cejas, etc.
    //  cantCuerpo  = cuántos puntos pertenecen al cuerpo (el resto acompaña a la cabeza)
    //  pesoBrazo   = por cada punto del cuerpo, de 0 a 1 cuánto pertenece a un brazo (hombro, brazo o mano)
    function preparar(genero, base, cantCuerpo, pesoBrazo) {
        var perfil = PERFILES[genero === 'Hombre' ? 'Hombre' : 'Mujer'];
        var n = base.length / 3, i, x, y, z;
        var xs = [], cs = [];
        ORDEN.forEach(function (k) { xs.push(perfil.y[k]); cs.push(CANON[k]); });
        var k = (perfil.y.tope - perfil.y.pies) / K_REF;   // cuánto más grande es este modelo que el de referencia

        var ctx = {
            perfil: perfil, n: n, nCuerpo: cantCuerpo, base: base, k: k,
            yPies: perfil.y.pies, yTope: perfil.y.tope,
            yc: new Float32Array(n), pesoTorso: new Float32Array(n)
        };

        for (i = 0; i < n; i++) {
            ctx.yc[i] = aCanonica(base[i * 3 + 1], xs, cs);
            var brazo = i < cantCuerpo && pesoBrazo ? pesoBrazo[i] : 0;
            ctx.pesoTorso[i] = brazo < 0 ? 1 : (brazo > 1 ? 0 : 1 - brazo);
        }

        // Centro del torso (hacia adelante/atrás) a cada altura: de 0,70 a -0,90.
        var tTorso = tablaCentros(0.04, -0.9, 41);
        // Centro de cada pierna (x, z) a cada altura: de -0,70 a -2,80. Una tabla por lado.
        var tPierna = [tablaCentros(0.05, -2.8, 43), tablaCentros(0.05, -2.8, 43)];
        // Centro de los brazos (y, z) según qué tan lejos del cuerpo: de 0,40 a 1,60.
        var tBrazo = tablaCentros(0.05, 0.4, 25);

        for (i = 0; i < cantCuerpo; i++) {
            x = base[i * 3]; y = base[i * 3 + 1]; z = base[i * 3 + 2];
            var ax = Math.abs(x), yc = ctx.yc[i], wt = ctx.pesoTorso[i];
            if (wt > 0.9 && ax < 0.45 * k && yc > -0.9 && yc < 0.7 && (yc < 0.22 || ax < 0.28 * k)) sumarATabla(tTorso, yc, z, z);
            if (wt > 0.9 && yc < -0.7 && yc > -2.8 && ax > 0.001) sumarATabla(tPierna[x > 0 ? 0 : 1], yc, ax, z);
            if (wt < 0.5 && ax > 0.4 * k) sumarATabla(tBrazo, ax / k, y, z);
        }
        cerrarTabla(tTorso); cerrarTabla(tPierna[0]); cerrarTabla(tPierna[1]); cerrarTabla(tBrazo);
        ctx.tTorso = tTorso; ctx.tPierna = tPierna; ctx.tBrazo = tBrazo;
        return ctx;
    }

    function numero(v, clave, porDefecto) {
        var n = Number(v);
        if (!isFinite(n) || n <= 0) n = porDefecto;
        var lim = LIMITES[clave];
        return n < lim[0] ? lim[0] : (n > lim[1] ? lim[1] : n);
    }

    function nombreGenero(g) { return g === 'Hombre' ? 'Hombre' : 'Mujer'; }

    // Medidas finales (con los valores por defecto ya aplicados) a partir de lo que cargó la persona.
    // Si todavía no cargó una medida, se usa la del modelo.
    function resolver(m) {
        m = m || {};
        var genero = nombreGenero(m.genero);
        var def = PERFILES[genero].base;
        var deslizador = function (v) { var d = Number(v); if (!isFinite(d)) d = 50; return (Math.max(0, Math.min(100, d)) - 50) / 50; };
        return {
            genero: genero,
            altura: numero(m.altura, 'altura', def.altura),
            busto: numero(m.busto, 'busto', def.busto),
            cintura: numero(m.cintura, 'cintura', def.cintura),
            cadera: numero(m.cadera, 'cadera', def.cadera),
            musc: deslizador(m.musculatura),
            grasa: deslizador(m.grasa)
        };
    }

    // Escribe en "salida" (x,y,z...) el cuerpo con las medidas. Devuelve el factor de altura.
    function aplicar(ctx, medidas, salida) {
        var m = {};
        for (var campo in medidas) m[campo] = medidas[campo];
        m.genero = ctx.perfil === PERFILES.Hombre ? 'Hombre' : 'Mujer';   // el modelo cargado manda sobre el género
        var r = resolver(m);
        var base = ctx.base, pw = ctx.pesoTorso, n = ctx.n, k = ctx.k, B = ctx.perfil.base;
        var sy = r.altura / B.altura;                  // más alto/bajo
        var ws = 1 + 0.35 * (sy - 1);                  // quien es más alto también es un poco más ancho
        var fB = (r.busto / B.busto) / ws;
        var fC = (r.cintura / B.cintura) / ws;
        var fH = (r.cadera / B.cadera) / ws;
        var fHombro = (1 + 0.5 * (fB - 1)) * (1 + 0.12 * r.musc);

        // Grasa corporal (-1 a 1). Sobre el torso pesa más hacia arriba que hacia abajo: ser muy flaco no achica tanto como engordar agranda.
        var gr = r.grasa, mu = r.musc;
        var gt = gr >= 0 ? gr : 0.6 * gr;
        var fBg = fB * (1 + GRASA.busto * gt);
        var fCg = fC * (1 + GRASA.cintura * gt);
        var fHg = fH * (1 + GRASA.cadera * gt);
        var panza = GRASA.panza * k * gt;               // cuánto se adelanta la panza (en unidades del modelo)

        var puntosF = [[Y_CUELLO, 1], [Y_HOMBRO, fHombro * (1 + GRASA.hombro * gt)], [Y_BUSTO, fBg], [Y_CINTURA, fCg], [Y_CADERA, fHg], [Y_ENTREPIERNA, fHg]];

        // Grosor extra de brazos y piernas por grasa y musculatura.
        var grosorBrazo = 1 + 0.20 * gr + 0.16 * mu;
        var yPies = ctx.yPies;
        var desplHombro = (fHombro * ws - 1) * ctx.perfil.hombroX;
        var alargarBrazo = (sy - 1) * 0.8;
        var finBrazo = 0.4 * k;

        for (var i = 0; i < n; i++) {
            var j = i * 3;
            var x = base[j], y = base[j + 1], z = base[j + 2];
            var yc = ctx.yc[i];
            var wt = pw[i];
            var X, Y, Z;

            // ---- torso, cabeza y piernas ----
            var xt = x, zt = z;
            if (wt > 0) {
                var f = curva(yc, puntosF);
                var zc = leerTabla(ctx.tTorso, yc, 'a');
                var xr = x * f, zr = zc + (z - zc) * f;
                // Panza: la parte de adelante del abdomen (entre la cintura y la cadera) se adelanta; la espalda no se mueve.
                if (panza !== 0) zr += panza * gauss(yc, -0.37, 0.19) * ss((z - zc) / (0.4 * k));
                var wl = ss((Y_ENTREPIERNA - yc) / 0.16);   // por debajo de la entrepierna, cada pierna se escala por su cuenta
                if (wl > 0) {
                    var lado = x > 0 ? 0 : 1, s = x > 0 ? 1 : -1;
                    var t = (-1.7 - yc) / -0.88;            // 1 en la entrepierna, 0 en la rodilla
                    t = t < 0 ? 0 : (t > 1 ? 1 : t);
                    var fl = 1 + (fHg - 1) * (t * t * (3 - 2 * t));
                    fl *= 1 + (GRASA.muslo * gr + 0.10 * mu) * gauss(yc, -1.2, 0.28) + (GRASA.pantorrilla * gr + 0.12 * mu) * gauss(yc, -1.95, 0.22);
                    // El pivote queda entre el eje y el centro de la pierna: al engrosar, el muslo crece más hacia afuera que hacia la otra pierna.
                    var xcP = s * 0.65 * leerTabla(ctx.tPierna[lado], yc, 'a'), zcP = leerTabla(ctx.tPierna[lado], yc, 'b');
                    xr = mezcla(xr, xcP + (x - xcP) * fl, wl);
                    zr = mezcla(zr, zcP + (z - zcP) * fl, wl);
                }
                xt = xr * ws; zt = zr * ws;
            }

            // ---- brazos: se corren con el hombro, se alargan con la altura y engrosan ----
            var xa = x, ya = y, za = z;
            if (wt < 1) {
                var ax = x < 0 ? -x : x, sg = x < 0 ? -1 : 1;
                xa = x + sg * (desplHombro + (ax > finBrazo ? (ax - finBrazo) * alargarBrazo : 0));
                var rampa = ss((ax / k - 0.45) / 0.35);
                var fa = 1 + (grosorBrazo - 1) * rampa;
                var yb = leerTabla(ctx.tBrazo, ax / k, 'a'), zcB = leerTabla(ctx.tBrazo, ax / k, 'b');
                ya = yb + (y - yb) * fa;
                za = zcB + (z - zcB) * fa;
            }

            X = wt * xt + (1 - wt) * xa;
            Y = wt * y + (1 - wt) * ya;
            Z = wt * zt + (1 - wt) * za;

            salida[j] = X;
            salida[j + 1] = yPies + (Y - yPies) * sy;
            salida[j + 2] = Z;
        }
        return sy;
    }

    // ================== ESCULPIR TOCANDO Y ARRASTRANDO ==================
    // La forma que dibuja la persona se guarda como "desplazamientos": por cada punto del cuerpo, cuánto se corrió (x,y,z, en unidades del modelo).
    // El pincel mueve los puntos cercanos al dedo a lo largo de la normal de la piel: hacia afuera agranda, hacia adentro achica.
    var PINCEL_TOPE = 0.12;   // máximo corrimiento de un punto = 12 % del alto del modelo (≈ 19 cm)

    // centros = [{ p: [x,y,z], n: [x,y,z] }] (el punto tocado y, con simetría, su espejo). Devuelve los puntos afectados y su peso.
    // Los puntos que miran para otro lado (la espalda al tocar el pecho, el otro brazo) no se mueven.
    function calcularPincel(pos, nor, cantidad, centros, radio, desplaz) {
        var idx = [], w = [], dir = [], off0 = [], r2 = radio * radio;
        for (var i = 0; i < cantidad; i++) {
            var mejor = 0, dx0 = 0, dy0 = 0, dz0 = 0;
            for (var c = 0; c < centros.length; c++) {
                var ce = centros[c];
                var dx = pos[i * 3] - ce.p[0], dy = pos[i * 3 + 1] - ce.p[1], dz = pos[i * 3 + 2] - ce.p[2];
                var d2 = dx * dx + dy * dy + dz * dz;
                if (d2 >= r2) continue;
                // Campana suave (1 - d²/r²)²: plana en el centro y sin arista en el borde, así la piel se estira como carne y no como un pellizco.
                var u = 1 - d2 / r2, peso = u * u;
                if (peso <= 0) continue;
                var mira = nor[i * 3] * ce.n[0] + nor[i * 3 + 1] * ce.n[1] + nor[i * 3 + 2] * ce.n[2];
                peso *= ss(mira / 0.5);
                if (peso > mejor) { mejor = peso; dx0 = ce.n[0]; dy0 = ce.n[1]; dz0 = ce.n[2]; }
            }
            if (mejor > 0) {
                idx.push(i); w.push(mejor); dir.push(dx0, dy0, dz0);
                off0.push(desplaz[i * 3], desplaz[i * 3 + 1], desplaz[i * 3 + 2]);
            }
        }
        return { idx: Int32Array.from(idx), w: Float32Array.from(w), dir: Float32Array.from(dir), off0: Float32Array.from(off0), tope: PINCEL_TOPE };
    }

    // Aplica el trazo: "cantidad" es cuánto se corrió el dedo, en unidades del modelo (positivo = hacia afuera). Siempre parte de los
    // corrimientos que había al tocar, así que mover el dedo de ida y vuelta no acumula.
    function esculpir(desplaz, pincel, cantidad, altoModelo) {
        var tope = pincel.tope * altoModelo;
        for (var k = 0; k < pincel.idx.length; k++) {
            var i = pincel.idx[k], f = cantidad * pincel.w[k];
            var x = pincel.off0[k * 3] + pincel.dir[k * 3] * f;
            var y = pincel.off0[k * 3 + 1] + pincel.dir[k * 3 + 1] * f;
            var z = pincel.off0[k * 3 + 2] + pincel.dir[k * 3 + 2] * f;
            var largo = Math.sqrt(x * x + y * y + z * z);
            // Tope blando: hasta el 60 % del máximo es libre; de ahí en adelante la piel se va poniendo más resistente hasta frenar en el tope.
            // Solo se frena si este trazo está agrandando el corrimiento: tocar sin mover nunca cambia lo que ya estaba.
            var ant = Math.sqrt(pincel.off0[k * 3] * pincel.off0[k * 3] + pincel.off0[k * 3 + 1] * pincel.off0[k * 3 + 1] + pincel.off0[k * 3 + 2] * pincel.off0[k * 3 + 2]);
            var rodilla = tope * 0.6;
            if (largo > rodilla && largo > ant + 1e-9) {
                var nuevo = rodilla + (tope - rodilla) * Math.tanh((largo - rodilla) / (tope - rodilla));
                if (nuevo < ant) nuevo = ant;
                var e = nuevo / largo; x *= e; y *= e; z *= e;
            }
            desplaz[i * 3] = x; desplaz[i * 3 + 1] = y; desplaz[i * 3 + 2] = z;
        }
    }

    // Guardado: solo los puntos movidos, en milésimas de unidad (enteros), para que quepa en el almacenamiento del celular.
    function serializarForma(desplaz, cantidad) {
        var i = [], d = [];
        for (var k = 0; k < cantidad; k++) {
            var x = Math.round(desplaz[k * 3] * 1000), y = Math.round(desplaz[k * 3 + 1] * 1000), z = Math.round(desplaz[k * 3 + 2] * 1000);
            if (x || y || z) { i.push(k); d.push(x, y, z); }
        }
        return { i: i, d: d };
    }
    function leerForma(obj, desplaz, cantidad) {
        desplaz.fill(0);
        if (!obj || !Array.isArray(obj.i) || !Array.isArray(obj.d) || obj.d.length !== obj.i.length * 3) return false;
        for (var k = 0; k < obj.i.length; k++) {
            var i = obj.i[k];
            if (!(i >= 0 && i < cantidad) || i !== Math.floor(i)) continue;
            for (var c = 0; c < 3; c++) { var v = Number(obj.d[k * 3 + c]); desplaz[i * 3 + c] = isFinite(v) ? v / 1000 : 0; }
        }
        return true;
    }

    // ================== RESPIRACIÓN Y MOVIMIENTO EN REPOSO ==================
    // El modelo no tiene esqueleto, así que "respira" moviendo los puntos de la malla según su zona (todo en unidades del modelo):
    //  - pecho: se ensancha y se adelanta al inspirar; vientre: se adelanta un poquito antes que el pecho (respiración diafragmática)
    //  - hombros, cuello y cabeza: suben un poco al inspirar; los brazos acompañan con un balanceo suave
    //  - balanceo: todo el cuerpo se mece muy despacio (los pies quedan quietos) y la cabeza gira/asiente apenas
    // Parte siempre de "reposo" (el cuerpo ya con deslizadores y esculpido) y escribe en "salida", así no acumula nada.
    var Respiracion = (function () {
        var AMP = { lado: 0.034, frente: 0.090, adelante: 0.055, vientre: 0.080, alzar: 0.065, brazo: 0.045, balanceo: 0.100 };
        var PERIODO = 4.4;   // segundos por respiración (varía un poco solo, para que no parezca un loop)

        // Una respiración de 0 (aire afuera) a 1 (pulmones llenos): inspira un 40 % del ciclo y espira el resto, siempre suave.
        function ciclo(u) {
            u -= Math.floor(u);
            return u < 0.4 ? 0.5 - 0.5 * Math.cos(Math.PI * u / 0.4) : 0.5 + 0.5 * Math.cos(Math.PI * (u - 0.4) / 0.6);
        }

        function preparar(ctx) {
            var n = ctx.n;
            return {
                ctx: ctx, n: n, S: ctx.k / 4, amp: 1, fase: Math.random(), reloj: Math.random() * 40, sucio: true,
                wPecho: new Float32Array(n), wVientre: new Float32Array(n), wAlzar: new Float32Array(n), wBrazo: new Float32Array(n),
                wBalanceo: new Float32Array(n), wCabeza: new Float32Array(n), frente: new Float32Array(n), zc: new Float32Array(n)
            };
        }

        // Cuánto le toca a cada punto de cada movimiento. Se recalcula solo si cambió la forma del cuerpo.
        function pesos(res, reposo) {
            var ctx = res.ctx, n = res.n, k = ctx.k;
            for (var i = 0; i < n; i++) {
                var yc = ctx.yc[i], wt = ctx.pesoTorso[i];
                var zc = leerTabla(ctx.tTorso, yc, 'a');
                res.zc[i] = zc;
                res.frente[i] = ss((reposo[i * 3 + 2] - zc) / (0.25 * k));
                res.wPecho[i] = gauss(yc, 0.10, 0.24) * wt;
                res.wVientre[i] = gauss(yc, -0.28, 0.20) * wt;
                res.wAlzar[i] = ss((yc - 0.12) / 0.30);
                var lejos = Math.abs(reposo[i * 3]) / k - 0.4;
                res.wBrazo[i] = (1 - wt) * (lejos < 0 ? 0 : (lejos > 1.2 ? 1.2 : lejos));
                res.wBalanceo[i] = ss((yc + 2.0) / 2.4);
                res.wCabeza[i] = ss((yc - 0.56) / 0.16);
            }
            res.sucio = false;
        }

        function avanzar(res, dt) {
            res.fase += dt / (PERIODO + 0.3 * Math.sin(res.reloj * 0.11));
            res.fase -= Math.floor(res.fase);
            res.reloj += dt;
        }

        function aplicar(res, reposo, salida) {
            var ctx = res.ctx, n = res.n, S = res.S, amp = res.amp, t = res.reloj, i, j;
            var b = ciclo(res.fase), bv = ciclo(res.fase + 0.06), bb = ciclo(res.fase - 0.15);
            var pecho = b * amp, vient = bv * amp, brz = (bb - 0.5) * 2 * amp;
            var balX = AMP.balanceo * S * Math.sin(t * 0.86) * amp;
            var balZ = 0.45 * AMP.balanceo * S * Math.sin(t * 0.64 + 1.3) * amp;
            var giro = 0.012 * Math.sin(t * 0.70 + 0.7) * amp;                          // la cabeza se inclina de costado
            var cabeceo = (0.018 * Math.sin(t * 1.03) + 0.014 * (b - 0.5)) * amp;       // asiente y sube la mirada al inspirar
            var yN = ctx.perfil.y.cuello, zN = leerTabla(ctx.tTorso, CANON.cuello, 'a');
            for (i = 0; i < n; i++) {
                j = i * 3;
                var x = reposo[j], y = reposo[j + 1], z = reposo[j + 2];
                var dx = 0, dy = 0, dz = 0;
                var f = res.frente[i], wp = res.wPecho[i], wv = res.wVientre[i];
                if (wp > 0.002) {
                    dx += x * AMP.lado * pecho * wp;
                    dz += ((z - res.zc[i]) * AMP.frente + AMP.adelante * S) * f * pecho * wp;
                    dy += 0.5 * AMP.alzar * S * pecho * wp;
                }
                if (wv > 0.002) dz += AMP.vientre * S * f * vient * wv;
                dy += AMP.alzar * S * pecho * res.wAlzar[i];
                var wb = res.wBrazo[i];
                if (wb > 0) dy += AMP.brazo * S * brz * wb;
                var ws = res.wBalanceo[i];
                dx += balX * ws; dz += balZ * ws;
                var wc = res.wCabeza[i];
                if (wc > 0.001) {
                    var ry = y - yN, rz = z - zN;
                    dx -= giro * ry * wc;
                    dy += (giro * x - cabeceo * rz) * wc;
                    dz += cabeceo * ry * wc;
                }
                salida[j] = x + dx; salida[j + 1] = y + dy; salida[j + 2] = z + dz;
            }
        }

        return { preparar: preparar, pesos: pesos, avanzar: avanzar, aplicar: aplicar, ciclo: ciclo, AMP: AMP };
    })();

    // ================== ROPA CON FÍSICA ==================
    // Las prendas NO son un modelo aparte: se sacan de la propia malla del cuerpo (se recorta la zona de la remera o del pantalón y se
    // infla un poquito hacia afuera). Así le quedan bien a cualquier cuerpo, y siguen los deslizadores, el esculpido y la respiración.
    // Cada punto de tela se simula como una partícula "con correa" a su punto del cuerpo (ancla):
    //  - la tela va a donde está el cuerpo, pero le llega la INERCIA: si el cuerpo acelera, frena o gira, la tela se queda atrás, se
    //    abre hacia afuera al girar rápido (fuerza centrífuga) y oscila hasta calmarse. Despacio se mueve poco; rápido, mucho.
    //  - arriba (hombros, cintura) está pegada; abajo (ruedo, puños, botamangas) puede alejarse hasta su "correa" (leash).
    //  - un resorte la devuelve al cuerpo, el amortiguamiento la calma y los puntos vecinos se arrastran entre sí (como una sola tela).
    //  - nunca entra en el cuerpo: se la empuja hacia afuera de la piel (y la remera queda siempre por encima del pantalón).
    // Todo se calcula en coordenadas del mundo; el cuerpo gira alrededor del eje Y (yaw), que es lo que mueve la persona.
    // Es solo matemática: lo dibuja iniciarCuerpo3D() (12-limites-archivos.js).
    var Ropa = (function () {
        var DT = 1 / 60;          // paso fijo de la simulación (s)
        var MAX_PASOS = 3;        // máximo de pasos por cuadro (si el celu va lento se pierde tiempo en vez de acumularlo)
        var ITER = 2;             // repasos de suavizado/colisión por paso
        var SUAVIZADO = 0.35;     // cuánto se arrastran entre sí los puntos vecinos
        var INERCIA = 3.2;        // 1 = físico; más = la tela reacciona más (así se nota también al mover despacio)
        var HOLGURA = 0.02;       // distancia mínima a la piel (unidades del modelo, 0,2 cm)

        var PRENDAS = {
            remera:   { id: 'remera',   nombre: 'Remera básica',   icono: '👕', color: 0xbfc3c9 },
            pantalon: { id: 'pantalon', nombre: 'Pantalón básico', icono: '👖', color: 0x24334f }
        };

        function limitar(v, a, b) { return v < a ? a : (v > b ? b : v); }

        // ¿Este punto del cuerpo (alturas canónicas, ver arriba) queda tapado por la prenda?
        //  wt = 1 torso/piernas/cabeza, 0 brazo.  ax = distancia al eje del cuerpo.
        function enZona(tipo, yc, wt, ax, xManga) {
            if (tipo === 'remera') {
                if (wt >= 0.5) return yc <= 0.56 && yc >= -0.60;   // desde el cuello hasta la cadera
                return ax <= xManga;                                 // manga corta
            }
            return wt >= 0.5 && yc <= -0.30 && yc >= -2.42;         // del talle hasta el tobillo
        }

        // Cómo se comporta cada punto de tela. s = resorte (1 = pegado al cuerpo), leash = cuánto puede alejarse,
        // ease = holgura de la prenda sobre la piel, claro = distancia mínima a la piel.
        function parametros(tipo, yc, wt, ax, hx, xManga) {
            var p = { ease: 0, s: 1, leash: 0, claro: HOLGURA };
            if (tipo === 'remera') {
                if (wt >= 0.5) {
                    var u = limitar((0.30 - yc) / 0.90, 0, 1);
                    p.ease = 0.07 + 0.10 * u + 0.05 * gauss(yc, -0.17, 0.2);   // más suelta hacia el ruedo y en la cintura
                    p.s = curva(yc, [[0.42, 1], [0.22, 0.55], [-0.10, 0.20], [-0.60, 0.05]]);
                    p.leash = curva(yc, [[0.42, 0], [0.22, 0.04], [-0.10, 0.18], [-0.60, 0.46]]);
                    p.claro = HOLGURA + 0.075 * ss((-0.10 - yc) / 0.2);        // abajo queda por encima del pantalón
                } else {
                    var v = limitar((ax - hx) / (xManga - hx), 0, 1);
                    p.ease = 0.08 + 0.05 * v;
                    p.s = mezcla(1, 0.07, ss(v * 1.2));
                    p.leash = 0.38 * ss(v);
                }
            } else {
                p.s = curva(yc, [[-0.42, 1], [-0.80, 0.50], [-1.40, 0.14], [-2.42, 0.06]]);
                p.leash = curva(yc, [[-0.42, 0], [-0.80, 0.05], [-1.40, 0.14], [-2.42, 0.34]]);
                p.ease = curva(yc, [[-0.30, 0.06], [-0.80, 0.055], [-1.50, 0.07], [-2.42, 0.10]]);
            }
            return p;
        }

        // Arma una prenda a partir de la malla del cuerpo.
        //  cuerpo = { indice: triángulos del cuerpo, ids: grupo de cada punto (los repetidos en costuras comparten grupo),
        //             cantidadGrupos, cantidad: puntos del cuerpo }
        // Devuelve null si el cuerpo no tiene esa zona.
        function construir(tipo, ctx, cuerpo) {
            var cant = cuerpo.cantidad, ids = cuerpo.ids, indice = cuerpo.indice, base = ctx.base;
            var hx = ctx.perfil.hombroX, i, t;
            var maxX = 0;
            for (i = 0; i < cant; i++) { var mx = Math.abs(base[i * 3]); if (mx > maxX) maxX = mx; }
            var xManga = hx + 0.27 * (maxX - hx);   // la manga llega a un cuarto del largo del brazo desde el hombro
            if (!(xManga > hx)) xManga = hx + 1;

            var dentro = new Uint8Array(cant);
            for (i = 0; i < cant; i++) dentro[i] = enZona(tipo, ctx.yc[i], ctx.pesoTorso[i], Math.abs(base[i * 3]), xManga) ? 1 : 0;

            // Solo triángulos con sus tres puntos en la zona; los puntos repetidos de las costuras se sueldan en uno.
            var mapa = new Int32Array(cuerpo.cantidadGrupos).fill(-1);
            var reps = [], tris = [];
            function punto(v) {
                var g = ids[v];
                if (mapa[g] < 0) { mapa[g] = reps.length; reps.push(v); }
                return mapa[g];
            }
            for (t = 0; t < indice.length; t += 3) {
                var a = indice[t], b = indice[t + 1], c = indice[t + 2];
                if (!dentro[a] || !dentro[b] || !dentro[c]) continue;
                if (ids[a] === ids[b] || ids[b] === ids[c] || ids[a] === ids[c]) continue;
                tris.push(punto(a), punto(b), punto(c));
            }
            var n = reps.length;
            if (n < 30 || tris.length < 60) return null;

            var p = {
                tipo: tipo, n: n, rep: Int32Array.from(reps), tri: Uint32Array.from(tris),
                ease: new Float32Array(n), muelle: new Float32Array(n), amort: new Float32Array(n), leash: new Float32Array(n), minN: new Float32Array(n),
                libre: new Uint8Array(n),
                aLoc: new Float32Array(n * 3), nLoc: new Float32Array(n * 3), nW: new Float32Array(n * 3),
                o: new Float32Array(n * 3), oq: new Float32Array(n * 3), A1: new Float64Array(n * 3), A2: new Float64Array(n * 3),
                pos: new Float32Array(n * 3), nor: new Float32Array(n * 3),
                acum: 0, yawPrev: 0, reiniciar: true
            };
            for (i = 0; i < n; i++) {
                var r = reps[i];
                var q = parametros(tipo, ctx.yc[r], ctx.pesoTorso[r], Math.abs(base[r * 3]), hx, xManga);
                p.ease[i] = q.ease;
                p.muelle[i] = q.s;
                p.libre[i] = q.s < 0.98 && q.leash > 0 ? 1 : 0;
                p.amort[i] = limitar(1 - 0.6 * Math.sqrt(q.s), 0.35, 0.95);   // amortiguamiento ~0,3 del crítico: oscila un poco y se calma
                p.leash[i] = q.leash;
                p.minN[i] = -Math.max(0, q.ease - q.claro);
            }

            // Vecinos de cada punto (por las aristas de los triángulos), en formato compacto.
            var aristas = new Float64Array(tris.length), m = 0;
            for (t = 0; t < tris.length; t += 3) {
                for (var e = 0; e < 3; e++) {
                    var u0 = tris[t + e], u1 = tris[t + (e + 1) % 3];
                    aristas[m++] = u0 < u1 ? u0 * n + u1 : u1 * n + u0;
                }
            }
            aristas.sort();
            var grado = new Int32Array(n + 1), unicas = [];
            for (i = 0; i < m; i++) {
                if (i > 0 && aristas[i] === aristas[i - 1]) continue;
                var ea = Math.floor(aristas[i] / n), eb = aristas[i] - ea * n;
                unicas.push(ea, eb);
                grado[ea + 1]++; grado[eb + 1]++;
            }
            for (i = 0; i < n; i++) grado[i + 1] += grado[i];
            var relleno = grado.slice(0, n), vecinos = new Int32Array(grado[n]);
            for (i = 0; i < unicas.length; i += 2) {
                vecinos[relleno[unicas[i]]++] = unicas[i + 1];
                vecinos[relleno[unicas[i + 1]]++] = unicas[i];
            }
            p.vecIni = grado; p.vec = vecinos;
            return p;
        }

        function normales(p) {
            var pos = p.pos, nor = p.nor, tri = p.tri, i;
            nor.fill(0);
            for (i = 0; i < tri.length; i += 3) {
                var a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
                var abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
                var acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
                var nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
                nor[a] += nx; nor[a + 1] += ny; nor[a + 2] += nz;
                nor[b] += nx; nor[b + 1] += ny; nor[b + 2] += nz;
                nor[c] += nx; nor[c + 1] += ny; nor[c + 2] += nz;
            }
            for (i = 0; i < nor.length; i += 3) {
                var l = Math.sqrt(nor[i] * nor[i] + nor[i + 1] * nor[i + 1] + nor[i + 2] * nor[i + 2]) || 1;
                nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
            }
        }

        // Un paso de simulación con el cuerpo girado "yaw" radianes alrededor del eje Y.
        function paso(p, yaw) {
            var n = p.n, c = Math.cos(yaw), sn = Math.sin(yaw), i, j;
            var aL = p.aLoc, nL = p.nLoc, nW = p.nW, A1 = p.A1, A2 = p.A2, o = p.o, oq = p.oq;
            var libre = p.libre, mu = p.muelle, am = p.amort, leash = p.leash, minN = p.minN;

            for (i = 0; i < n; i++) {
                j = i * 3;
                var lx = aL[j], lz = aL[j + 2];
                var Ax = c * lx + sn * lz, Ay = aL[j + 1], Az = -sn * lx + c * lz;
                var nx = nL[j], nz = nL[j + 2];
                nW[j] = c * nx + sn * nz; nW[j + 1] = nL[j + 1]; nW[j + 2] = -sn * nx + c * nz;
                // Aceleración del ancla en este paso: la tela la siente como una fuerza en sentido contrario (inercia).
                var gx = Ax - 2 * A1[j] + A2[j], gy = Ay - 2 * A1[j + 1] + A2[j + 1], gz = Az - 2 * A1[j + 2] + A2[j + 2];
                A2[j] = A1[j]; A2[j + 1] = A1[j + 1]; A2[j + 2] = A1[j + 2];
                A1[j] = Ax; A1[j + 1] = Ay; A1[j + 2] = Az;
                if (!libre[i]) continue;
                var d = am[i], k = 1 - mu[i];
                var ox = o[j], oy = o[j + 1], oz = o[j + 2];
                var vx = (ox - oq[j]) * d - gx * INERCIA, vy = (oy - oq[j + 1]) * d - gy * INERCIA, vz = (oz - oq[j + 2]) * d - gz * INERCIA;
                oq[j] = ox; oq[j + 1] = oy; oq[j + 2] = oz;
                o[j] = (ox + vx) * k; o[j + 1] = (oy + vy) * k; o[j + 2] = (oz + vz) * k;
            }

            var vecIni = p.vecIni, vec = p.vec;
            for (var it = 0; it < ITER; it++) {
                // Los vecinos se arrastran entre sí: la tela se mueve como una pieza y no como puntos sueltos.
                for (i = 0; i < n; i++) {
                    if (!libre[i]) continue;
                    var q0 = vecIni[i], q1 = vecIni[i + 1];
                    if (q1 === q0) continue;
                    var sx = 0, sy = 0, sz = 0;
                    for (var q = q0; q < q1; q++) { var jj = vec[q] * 3; sx += o[jj]; sy += o[jj + 1]; sz += o[jj + 2]; }
                    var w = SUAVIZADO / (q1 - q0);
                    j = i * 3;
                    o[j] += sx * w - o[j] * SUAVIZADO; o[j + 1] += sy * w - o[j + 1] * SUAVIZADO; o[j + 2] += sz * w - o[j + 2] * SUAVIZADO;
                }
                // Colisión con la piel y correa.
                for (i = 0; i < n; i++) {
                    if (!libre[i]) continue;
                    j = i * 3;
                    var cx = o[j], cy = o[j + 1], cz = o[j + 2];
                    var dn = cx * nW[j] + cy * nW[j + 1] + cz * nW[j + 2];
                    if (dn < minN[i]) { var e = minN[i] - dn; cx += e * nW[j]; cy += e * nW[j + 1]; cz += e * nW[j + 2]; }
                    var L = leash[i], l2 = cx * cx + cy * cy + cz * cz;
                    if (l2 > L * L) { var f = L / Math.sqrt(l2); cx *= f; cy *= f; cz *= f; }
                    o[j] = cx; o[j + 1] = cy; o[j + 2] = cz;
                }
            }
        }

        function aMundo(p) {
            var n3 = p.n * 3;
            for (var j = 0; j < n3; j++) p.pos[j] = p.A1[j] + p.o[j];
            normales(p);
        }

        // Pone la tela quieta sobre el cuerpo (al ponerse la prenda o cuando cambia la forma del cuerpo).
        function reposar(p, yaw) {
            var n = p.n, c = Math.cos(yaw), sn = Math.sin(yaw);
            for (var i = 0; i < n; i++) {
                var j = i * 3, lx = p.aLoc[j], lz = p.aLoc[j + 2];
                var Ax = c * lx + sn * lz, Ay = p.aLoc[j + 1], Az = -sn * lx + c * lz;
                p.A1[j] = p.A2[j] = Ax; p.A1[j + 1] = p.A2[j + 1] = Ay; p.A1[j + 2] = p.A2[j + 2] = Az;
                p.o[j] = p.o[j + 1] = p.o[j + 2] = 0;
                p.oq[j] = p.oq[j + 1] = p.oq[j + 2] = 0;
            }
            p.yawPrev = yaw; p.acum = 0; p.reiniciar = false;
            aMundo(p);
        }

        // Cada cuadro: cpos/cnor = puntos y normales del cuerpo (ya con respiración), yaw = giro del cuerpo, dt = segundos desde el cuadro anterior.
        // Deja la tela en p.pos / p.nor (coordenadas del mundo). Devuelve true si cambió.
        function actualizar(p, cpos, cnor, yaw, dt) {
            var n = p.n, i, rep, j;
            for (i = 0; i < n; i++) {
                rep = p.rep[i] * 3; j = i * 3;
                var e = p.ease[i];
                p.nLoc[j] = cnor[rep]; p.nLoc[j + 1] = cnor[rep + 1]; p.nLoc[j + 2] = cnor[rep + 2];
                p.aLoc[j] = cpos[rep] + cnor[rep] * e; p.aLoc[j + 1] = cpos[rep + 1] + cnor[rep + 1] * e; p.aLoc[j + 2] = cpos[rep + 2] + cnor[rep + 2] * e;
            }
            if (p.reiniciar) { reposar(p, yaw); return true; }

            p.acum += dt;
            var pasos = 0;
            while (p.acum >= DT && pasos < MAX_PASOS) { p.acum -= DT; pasos++; }
            if (p.acum > DT) p.acum = 0;
            if (pasos === 0) return false;
            var y0 = p.yawPrev;
            for (var s = 1; s <= pasos; s++) paso(p, y0 + (yaw - y0) * (s / pasos));
            p.yawPrev = yaw;
            aMundo(p);
            return true;
        }

        return { PRENDAS: PRENDAS, construir: construir, actualizar: actualizar, reposar: reposar, normales: normales, DT: DT };
    })();

    var api = { PERFILES: PERFILES, LIMITES: LIMITES, nombreGenero: nombreGenero, preparar: preparar, aplicar: aplicar, resolver: resolver,
        calcularPincel: calcularPincel, esculpir: esculpir, serializarForma: serializarForma, leerForma: leerForma, PINCEL_TOPE: PINCEL_TOPE,
        Respiracion: Respiracion, Ropa: Ropa };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    return api;
})();
