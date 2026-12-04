// NIVAN · Cuerpo 3D: deforma la malla del modelo según las medidas (cm), el género y los deslizadores.
// El modelo no tiene huesos: se deforma por zonas (busto, cintura, cadera, muslos, brazos y altura).
// Es solo matemática sobre listas de números, no usa Three.js: lo usa iniciarCuerpo3D() (12-limites-archivos.js).
var Cuerpo3DNivan = (function () {
    'use strict';

    // Medidas del modelo tal como viene, tomadas sobre la malla (cm).
    var BASE = { altura: 170, busto: 87, cintura: 64, cadera: 95 };
    // Si la persona todavía no cargó una medida, se usa la del modelo (Mujer) o una de referencia (Hombre).
    var POR_DEFECTO = {
        Mujer: BASE,
        Hombre: { altura: 178, busto: 100, cintura: 86, cadera: 99 }
    };
    var LIMITES = { altura: [120, 215], busto: [60, 160], cintura: [45, 160], cadera: [70, 170] };

    // Alturas de cada zona en unidades del modelo (el cuerpo mide 3,86 de pies a cabeza).
    var Y_CUELLO = 0.66, Y_HOMBRO = 0.5, Y_BUSTO = 0.17, Y_CINTURA = -0.17, Y_CADERA = -0.64, Y_ENTREPIERNA = -0.82;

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

    // Hasta dónde llega el torso a cada altura (lo de más afuera son los brazos).
    function bordeTorso(y) {
        if (y <= 0.12) return 0.47;
        if (y < 0.30) return mezcla(0.47, 0.32, (y - 0.12) / 0.18);
        if (y < 0.50) return mezcla(0.32, 0.40, (y - 0.30) / 0.20);
        return 0.46;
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

    // Se llama una vez con la malla original: calcula zonas y pivotes.
    // base = posiciones (x,y,z,x,y,z...). morfo = diferencia hacia la cara de mujer (opcional).
    function preparar(base, morfo) {
        var n = base.length / 3, i, x, y, z;
        var ctx = { n: n, base: base, morfo: morfo || null, pesoTorso: new Float32Array(n), yPies: Infinity, yTope: -Infinity };

        for (i = 0; i < n; i++) {
            x = base[i * 3]; y = base[i * 3 + 1];
            if (y < ctx.yPies) ctx.yPies = y;
            if (y > ctx.yTope) ctx.yTope = y;
            ctx.pesoTorso[i] = 1 - ss((Math.abs(x) - bordeTorso(y)) / 0.12);
        }

        // Centro del torso (hacia adelante/atrás) a cada altura: de 0,70 a -0,90.
        var tTorso = tablaCentros(0.04, -0.9, 41);
        // Centro de cada pierna (x, z) a cada altura: de -0,70 a -2,80. Una tabla por lado.
        var tPierna = [tablaCentros(0.05, -2.8, 43), tablaCentros(0.05, -2.8, 43)];
        // Centro de los brazos (y, z) según qué tan lejos del cuerpo: de 0,40 a 1,60.
        var tBrazo = tablaCentros(0.05, 0.4, 25);

        for (i = 0; i < n; i++) {
            x = base[i * 3]; y = base[i * 3 + 1]; z = base[i * 3 + 2];
            var ax = Math.abs(x);
            if (ctx.pesoTorso[i] > 0.9 && ax < 0.45 && y > -0.9 && y < 0.7 && (y < 0.22 || ax < 0.28)) sumarATabla(tTorso, y, z, z);
            if (y < -0.7 && y > -2.8 && ax > 0.001) sumarATabla(tPierna[x > 0 ? 0 : 1], y, ax, z);
            if (ctx.pesoTorso[i] < 0.5 && ax > 0.4) sumarATabla(tBrazo, ax, y, z);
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

    // Medidas finales (con los valores por defecto ya aplicados) a partir de lo que cargó la persona.
    function resolver(m) {
        m = m || {};
        var genero = m.genero === 'Hombre' ? 'Hombre' : 'Mujer';
        var def = POR_DEFECTO[genero];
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
        var r = resolver(medidas);
        var base = ctx.base, morfo = ctx.morfo, pw = ctx.pesoTorso, n = ctx.n;
        var hombre = r.genero === 'Hombre';
        var sy = r.altura / BASE.altura;               // más alto/bajo
        var ws = 1 + 0.35 * (sy - 1);                  // quien es más alto también es un poco más ancho
        var fB = (r.busto / BASE.busto) / ws;
        var fC = (r.cintura / BASE.cintura) / ws;
        var fH = (r.cadera / BASE.cadera) / ws;
        var fHombro = (1 + 0.5 * (fB - 1)) * (hombre ? 1.10 : 1) * (1 + 0.12 * r.musc);
        var pesoCara = hombre ? 0 : 1;
        var aplanarPecho = hombre ? 0.30 : 0;

        // Aplanar el pecho le quita perímetro: se compensa para que igual dé la medida cargada.
        var puntosF = [[Y_CUELLO, 1], [Y_HOMBRO, fHombro], [Y_BUSTO, fB * (hombre ? 1.08 : 1)], [Y_CINTURA, fC], [Y_CADERA, fH], [Y_ENTREPIERNA, fH]];

        // Grosor extra de brazos y piernas por grasa y musculatura.
        var gr = r.grasa, mu = r.musc;
        var grosorBrazo = 1 + 0.20 * gr + 0.16 * mu;
        var yPies = ctx.yPies;
        var desplHombro = (fHombro * ws - 1) * 0.42;
        var alargarBrazo = (sy - 1) * 0.8;

        for (var i = 0; i < n; i++) {
            var j = i * 3;
            var x = base[j], y = base[j + 1], z = base[j + 2];
            if (morfo && pesoCara) { x += morfo[j]; y += morfo[j + 1]; z += morfo[j + 2]; }
            var wt = pw[i];
            var X, Y, Z;

            // ---- torso y piernas ----
            var xt = x, zt = z;
            if (wt > 0) {
                var f = curva(y, puntosF);
                var zc = leerTabla(ctx.tTorso, y, 'a');
                if (aplanarPecho && z > zc) {
                    var c = gauss(y, Y_BUSTO, 0.14);
                    z = zc + (z - zc) * (1 - aplanarPecho * c);
                }
                var xr = x * f, zr = zc + (z - zc) * f;
                var wl = ss((Y_ENTREPIERNA - y) / 0.16);   // por debajo de la entrepierna, cada pierna se escala por su cuenta
                if (wl > 0) {
                    var lado = x > 0 ? 0 : 1, s = x > 0 ? 1 : -1;
                    var t = (-1.7 - y) / -0.88;            // 1 en la entrepierna, 0 en la rodilla
                    t = t < 0 ? 0 : (t > 1 ? 1 : t);
                    var fl = 1 + (fH - 1) * (t * t * (3 - 2 * t));
                    fl *= 1 + (0.16 * gr + 0.10 * mu) * gauss(y, -1.2, 0.28) + (0.10 * gr + 0.12 * mu) * gauss(y, -1.95, 0.22);
                    // El pivote queda entre el eje y el centro de la pierna: al engrosar, el muslo crece más hacia afuera que hacia la otra pierna.
                    var xcP = s * 0.65 * leerTabla(ctx.tPierna[lado], y, 'a'), zcP = leerTabla(ctx.tPierna[lado], y, 'b');
                    xr = mezcla(xr, xcP + (x - xcP) * fl, wl);
                    zr = mezcla(zr, zcP + (z - zcP) * fl, wl);
                }
                xt = xr * ws; zt = zr * ws;
            }

            // ---- brazos: se corren con el hombro, se alargan con la altura y engrosan ----
            var xa = x, ya = y, za = z;
            if (wt < 1) {
                var ax = x < 0 ? -x : x, sg = x < 0 ? -1 : 1;
                xa = x + sg * (desplHombro + (ax > 0.4 ? (ax - 0.4) * alargarBrazo : 0));
                var rampa = ss((ax - 0.45) / 0.35);
                var fa = 1 + (grosorBrazo - 1) * rampa;
                var yc = leerTabla(ctx.tBrazo, ax, 'a'), zcB = leerTabla(ctx.tBrazo, ax, 'b');
                ya = yc + (y - yc) * fa;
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

    var api = { BASE: BASE, POR_DEFECTO: POR_DEFECTO, LIMITES: LIMITES, preparar: preparar, aplicar: aplicar, resolver: resolver };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    return api;
})();
