// NIVAN · Cuerpo 3D: deforma la malla del modelo según las medidas (cm), el género y los deslizadores.
// IMPORTANTE: las medidas (busto, cintura, cadera, altura) son solo de REFERENCIA y ya no deforman el modelo desde la app.
// La forma se esculpe tocando el cuerpo y arrastrando (pincel: calcularPincel / esculpir, más abajo).
// Hay dos modelos (modelos/cuerpo3d-mujer.glb y modelos/cuerpo3d-hombre.glb), cada uno con su cuerpo, ojos, cejas, pestañas, dientes y lengua.
// No usa el esqueleto: se deforma por zonas (busto, cintura, cadera, muslos, brazos y altura).
// La grasa corporal engrosa TODO el cuerpo: torso (cintura, panza, cadera, busto), muslos y brazos. Hacia el lado "delgado" cambia un poco menos que hacia el lado "con grasa" (85 %).
// Es solo matemática sobre listas de números, no usa Three.js: lo usa iniciarCuerpo3D() (12-limites-archivos.js).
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
        var gt = gr >= 0 ? gr : 0.85 * gr;
        var fBg = fB * (1 + GRASA.busto * gt);
        var fCg = fC * (1 + GRASA.cintura * gt);
        var fHg = fH * (1 + GRASA.cadera * gt);
        var panza = GRASA.panza * k * gt;               // cuánto se adelanta la panza (en unidades del modelo)

        var puntosF = [[Y_CUELLO, 1], [Y_HOMBRO, fHombro * (1 + GRASA.hombro * gt)], [Y_BUSTO, fBg], [Y_CINTURA, fCg], [Y_CADERA, fHg], [Y_ENTREPIERNA, fHg]];

        // Grosor extra de brazos y piernas por grasa y musculatura.
        var grosorBrazo = 1 + 0.20 * gr + 0.16 * mu;
        var yPies = ctx.yPies;
        var desplHombro = (fHombro * (1 + GRASA.hombro * gt) * ws - 1) * ctx.perfil.hombroX;   // los brazos acompañan al hombro también cuando cambia la grasa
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
                if (panza !== 0) zr += panza * gauss(yc, -0.37, 0.24) * ss((z - zc) / (0.4 * k));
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
                var peso = ss(1 - Math.sqrt(d2) / radio);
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
            if (largo > tope) { var e = tope / largo; x *= e; y *= e; z *= e; }
            desplaz[i * 3] = x; desplaz[i * 3 + 1] = y; desplaz[i * 3 + 2] = z;
        }
    }

    // ================== PARTES DEL CUERPO: se agrandan enteras, proporcionalmente (sin bultos) ==================
    var ZONAS = { hombros: 'Hombros', pecho: 'Pecho', espalda: 'Espalda', cintura: 'Cintura', panza: 'Panza', cadera: 'Caderas',
        gluteos: 'Glúteos', muslos: 'Muslos', pantorrillas: 'Pantorrillas', brazos: 'Brazos', antebrazos: 'Antebrazos' };

    function banda(v, desde, hasta, f) { return ss((v - desde) / f + 0.5) * ss((hasta - v) / f + 0.5); }

    // Cuánto pertenece el punto i a una zona (0 a 1).
    function pesoZona(ctx, pos, i, zona, maxBrazo) {
        var k = ctx.k, x = pos[i * 3], ax = Math.abs(x) / k, z = pos[i * 3 + 2], yc = ctx.yc[i];
        var wt = ctx.pesoTorso[i], jx = ctx.perfil.hombroX / k;
        if (zona === 'hombros') return ss(1 - Math.hypot(ax - jx, yc - 0.34) / 0.56);
        if (zona === 'brazos' || zona === 'antebrazos') {
            var t = (ax - jx) / (maxBrazo - jx);
            return (1 - wt) * (zona === 'brazos' ? banda(t, 0.1, 0.43, 0.14) : banda(t, 0.49, 0.77, 0.12));
        }
        var dz = (z - leerTabla(ctx.tTorso, yc, 'a')) / k;
        var frente = ss(dz / 0.14 + 0.3), atras = ss(-dz / 0.14 + 0.3);
        if (zona === 'pecho') return wt * frente * ss((1 - Math.hypot((ax - 0.15) / 0.36, (yc - 0.14) / 0.44)) * 1.4);
        if (zona === 'espalda') return wt * banda(yc, 0.0, 0.5, 0.2) * atras * banda(ax, -1, 0.38, 0.14);
        if (zona === 'cintura') return wt * ss(1 - Math.abs(yc + 0.17) / 0.52);
        if (zona === 'panza') return wt * banda(yc, -0.54, -0.14, 0.22) * frente * banda(ax, -1, 0.22, 0.16);
        if (zona === 'cadera') return wt * ss(1 - Math.abs(yc + 0.64) / 0.56);
        if (zona === 'gluteos') return wt * banda(yc, -0.88, -0.48, 0.24) * atras;
        if (zona === 'muslos') return wt * ss((yc + 1.85) / 0.75) * ss((-0.5 - yc) / 0.6);
        if (zona === 'pantorrillas') return wt * ss((yc + 2.65) / 0.55) * ss((-1.6 - yc) / 0.5);
        return 0;
    }

    function maximoBrazo(ctx, pos) {
        var m = 0;
        for (var i = 0; i < ctx.nCuerpo; i++) if (ctx.pesoTorso[i] < 0.5) m = Math.max(m, Math.abs(pos[i * 3]) / ctx.k);
        return m || 1.3;
    }

    // Qué parte se tocó (i = un punto del triángulo tocado). Cabeza, manos y pies no cambian.
    function zonaEn(ctx, pos, i) {
        var max = maximoBrazo(ctx, pos), mejor = null, valor = 0.2;
        var prioridad = { panza: 1.15, gluteos: 1.15, pecho: 1.1, hombros: 1.05 };
        Object.keys(ZONAS).forEach(function (z) {
            var v = pesoZona(ctx, pos, i, z, max) * (prioridad[z] || 1);
            if (v > valor) { valor = v; mejor = z; }
        });
        return mejor;
    }

    // Igual formato que calcularPincel, así sirven esculpir / deshacer / guardar.
    // "dir" es la distancia al eje de esa parte: la cantidad del arrastre es un porcentaje (0,2 = 20 % más grande).
    function calcularZona(ctx, pos, zona, lado, desplaz) {
        var idx = [], w = [], dir = [], off0 = [], max = maximoBrazo(ctx, pos), k = ctx.k;
        var pareja = !/^(cintura|panza|cadera|espalda)$/.test(zona);
        for (var i = 0; i < ctx.nCuerpo; i++) {
            var peso = pesoZona(ctx, pos, i, zona, max);
            var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], yc = ctx.yc[i], s = x > 0 ? 1 : -1;
            if (lado && pareja) peso *= ss(x * lado / (0.08 * k) + 0.5);
            if (peso <= 0.001) continue;
            var dx = 0, dy = 0, dz = 0;
            if (zona === 'brazos' || zona === 'antebrazos') {
                dy = y - leerTabla(ctx.tBrazo, Math.abs(x) / k, 'a'); dz = z - leerTabla(ctx.tBrazo, Math.abs(x) / k, 'b');
            } else if (zona === 'muslos' || zona === 'pantorrillas') {
                var t = ctx.tPierna[x > 0 ? 0 : 1];
                dx = x - s * 0.85 * leerTabla(t, yc, 'a'); dz = z - leerTabla(t, yc, 'b');
            } else if (zona === 'hombros') {
                dx = (x - s * ctx.perfil.hombroX) * 0.35; dy = (y - ctx.perfil.y.hombro + 0.1 * k) * 0.25; dz = (z - leerTabla(ctx.tTorso, yc, 'a')) * 0.45;
            } else {
                dz = z - leerTabla(ctx.tTorso, yc, 'a');
                dx = x * (zona === 'pecho' || zona === 'gluteos' ? 0.35 : (zona === 'panza' || zona === 'espalda' ? 0.2 : 1));
            }
            idx.push(i); w.push(peso); dir.push(dx, dy, dz);
            off0.push(desplaz[i * 3], desplaz[i * 3 + 1], desplaz[i * 3 + 2]);
        }
        return { idx: Int32Array.from(idx), w: Float32Array.from(w), dir: Float32Array.from(dir), off0: Float32Array.from(off0), tope: PINCEL_TOPE };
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

    var api = { ZONAS: ZONAS, zonaEn: zonaEn, calcularZona: calcularZona, PERFILES: PERFILES, LIMITES: LIMITES, nombreGenero: nombreGenero, preparar: preparar, aplicar: aplicar, resolver: resolver,
        calcularPincel: calcularPincel, esculpir: esculpir, serializarForma: serializarForma, leerForma: leerForma, PINCEL_TOPE: PINCEL_TOPE };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    return api;
})();
