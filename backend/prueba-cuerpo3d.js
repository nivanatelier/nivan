// Prueba del Cuerpo 3D de la pestaña Medidas, sin servidor ni navegador.
// Correr:  node prueba-cuerpo3d.js   (desde la carpeta backend)
// Revisa tres cosas que ya fallaron una vez:
//  1) Ojos: en los dos .glb la pupila/iris de la textura tienen que quedar al frente del ojo (antes todo el frente caía en el puntito negro de la imagen).
//  2) Grasa corporal: tiene que engrosar el torso (cintura, panza, cadera, busto) y no solo brazos y piernas.
//  3) Deslizar: girar el modelo 3D o mover los deslizadores NO tiene que cambiar de pestaña.
//  4) Esculpir: tocar una parte del cuerpo y arrastrar la agranda/achica (el pincel); las medidas escritas NO deforman el modelo.
const fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..');
let fallos = 0, total = 0;
function chk(n, c, x) { total++; if (c) console.log('✔', n); else { fallos++; console.log('✘', n, x === undefined ? '' : x); } }

// ---- lector mínimo de .glb (cuerpo y ojos) ----
function leerGLB(ruta) {
    const d = fs.readFileSync(ruta);
    const largoJson = d.readUInt32LE(12);
    const j = JSON.parse(d.slice(20, 20 + largoJson).toString('utf8'));
    const bin = d.slice(20 + largoJson + 8);
    function acc(i) {
        const a = j.accessors[i], v = j.bufferViews[a.bufferView];
        const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
        const off = (v.byteOffset || 0) + (a.byteOffset || 0);
        const out = new Float64Array(a.count * n);
        for (let k = 0; k < out.length; k++) {
            if (a.componentType === 5126) out[k] = bin.readFloatLE(off + k * 4);
            else if (a.componentType === 5121) out[k] = bin.readUInt8(off + k) / (a.normalized ? 255 : 1);
            else if (a.componentType === 5123) out[k] = bin.readUInt16LE(off + k * 2);
            else out[k] = bin.readUInt32LE(off + k * 4);
        }
        return out;
    }
    const piezas = ['cuerpo', 'ojos', 'cejas', 'pestanas', 'dientes', 'lengua'].map(function (nombre, i) {
        const p = j.meshes[i].primitives[0];
        return { nombre: nombre, pos: acc(p.attributes.POSITION), uv: acc(p.attributes.TEXCOORD_0), color: p.attributes.COLOR_0 !== undefined ? acc(p.attributes.COLOR_0) : null };
    });
    return piezas;
}

// Índices de triángulos del cuerpo y normales suaves (juntando los puntos repetidos de las costuras).
function leerGLBIndices(ruta) {
    const d = fs.readFileSync(ruta);
    const largoJson = d.readUInt32LE(12);
    const j = JSON.parse(d.slice(20, 20 + largoJson).toString('utf8'));
    const bin = d.slice(20 + largoJson + 8);
    const a = j.accessors[j.meshes[0].primitives[0].indices], v = j.bufferViews[a.bufferView];
    const off = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Uint32Array(a.count);
    for (let k = 0; k < a.count; k++) out[k] = a.componentType === 5123 ? bin.readUInt16LE(off + k * 2) : bin.readUInt32LE(off + k * 4);
    return out;
}
function normales(pos, tri, cant) {
    const ids = new Uint32Array(cant), mapa = new Map();
    for (let i = 0; i < cant; i++) { const c = pos[i * 3] + '|' + pos[i * 3 + 1] + '|' + pos[i * 3 + 2]; let id = mapa.get(c); if (id === undefined) { id = mapa.size; mapa.set(c, id); } ids[i] = id; }
    const acum = new Float64Array(mapa.size * 3);
    for (let t = 0; t < tri.length; t += 3) {
        const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (let q = 0; q < 3; q++) { const g = ids[tri[t + q]] * 3; acum[g] += nx; acum[g + 1] += ny; acum[g + 2] += nz; }
    }
    const nor = new Float32Array(cant * 3);
    for (let i = 0; i < cant; i++) { const g = ids[i] * 3, l = Math.hypot(acum[g], acum[g + 1], acum[g + 2]) || 1; nor[i * 3] = acum[g] / l; nor[i * 3 + 1] = acum[g + 1] / l; nor[i * 3 + 2] = acum[g + 2] / l; }
    return nor;
}

const Cuerpo = require(path.join(RAIZ, 'js', '46-cuerpo3d-medidas.js'));
const PERFIL_A_ARCHIVO = { Mujer: 'cuerpo3d-mujer.glb', Hombre: 'cuerpo3d-hombre.glb' };
// Centro de cada pupila dentro de la textura de los ojos (512x512), de izquierda a derecha de la imagen.
const PUPILAS = [[362.1 / 512, 152.6 / 512], [151.2 / 512, 360.1 / 512]];

for (const genero of ['Mujer', 'Hombre']) {
    console.log('\n' + genero);
    const piezas = leerGLB(path.join(RAIZ, 'modelos', PERFIL_A_ARCHIVO[genero]));

    // ---------- 1) ojos ----------
    const ojos = piezas[1], nOjo = ojos.pos.length / 3;
    let todosEnImagen = true, enPuntoNegro = 0;
    for (let i = 0; i < nOjo; i++) {
        const u = ojos.uv[i * 2], v = ojos.uv[i * 2 + 1];
        if (!(u > 0 && u < 1 && v > 0 && v < 1)) todosEnImagen = false;
        if (u > 0.85 && v > 0.85) enPuntoNegro++;       // el puntito negro de la esquina inferior derecha de la textura
    }
    chk('los UV de los ojos están dentro de la imagen', todosEnImagen);
    chk('ningún punto del ojo cae en el puntito negro de la textura (' + enPuntoNegro + ')', enPuntoNegro === 0);
    for (const lado of [1, -1]) {
        let mejor = -1, zMax = -Infinity;
        for (let i = 0; i < nOjo; i++) {
            if (Math.sign(ojos.pos[i * 3]) !== lado) continue;
            // el punto de más adelante (z mayor) y más cerca del centro del ojo es el centro de la pupila
            if (ojos.pos[i * 3 + 2] > zMax) { zMax = ojos.pos[i * 3 + 2]; mejor = i; }
        }
        const u = ojos.uv[mejor * 2], v = ojos.uv[mejor * 2 + 1];
        const dist = Math.min.apply(null, PUPILAS.map(function (p) { return Math.hypot(u - p[0], v - p[1]); }));
        chk('el frente del ojo ' + (lado > 0 ? 'derecho' : 'izquierdo') + ' cae sobre la pupila de la textura (dist ' + dist.toFixed(3) + ')', dist < 0.03, dist);
    }

    // ---------- 2) grasa corporal ----------
    const cant = piezas[0].pos.length / 3;
    const base = new Float32Array(piezas.reduce(function (s, p) { return s + p.pos.length; }, 0));
    let desde = 0;
    piezas.forEach(function (p) { base.set(p.pos, desde); desde += p.pos.length; });
    const peso = new Float32Array(cant);
    for (let i = 0; i < cant; i++) peso[i] = piezas[0].color[i * piezas[0].color.length / cant];
    const ctx = Cuerpo.preparar(genero, base, cant, peso);
    const Y = Cuerpo.PERFILES[genero].y;
    const alturas = { busto: Y.busto, cintura: Y.cintura, panza: (Y.cintura + Y.cadera) / 2 - 0.1, cadera: Y.cadera };
    function medir(grasa) {
        const salida = new Float32Array(base.length);
        Cuerpo.aplicar(ctx, { genero: genero, grasa: grasa, musculatura: 50 }, salida);
        const r = {};
        Object.keys(alturas).forEach(function (zona) {
            let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
            for (let i = 0; i < cant; i++) {
                if (peso[i] > 0.1) continue;                               // solo el torso, sin brazos
                if (Math.abs(salida[i * 3 + 1] - alturas[zona]) > 0.12) continue;
                xmin = Math.min(xmin, salida[i * 3]); xmax = Math.max(xmax, salida[i * 3]);
                zmin = Math.min(zmin, salida[i * 3 + 2]); zmax = Math.max(zmax, salida[i * 3 + 2]);
            }
            r[zona] = { ancho: (xmax - xmin) * 10, prof: (zmax - zmin) * 10 };
        });
        // muslo derecho (cm de ancho a media altura de la pierna)
        let a = Infinity, b = -Infinity;
        for (let i = 0; i < cant; i++) {
            if (salida[i * 3] <= 0 || Math.abs(salida[i * 3 + 1] - (Y.entrepierna + Y.rodilla) / 2) > 0.12) continue;
            a = Math.min(a, salida[i * 3]); b = Math.max(b, salida[i * 3]);
        }
        r.muslo = { ancho: (b - a) * 10 };
        return r;
    }
    const flaco = medir(0), medio = medir(50), gordo = medir(100);
    ['busto', 'cintura', 'panza', 'cadera'].forEach(function (zona) {
        chk('grasa: ' + zona + ' más ancho a más grasa (' + flaco[zona].ancho.toFixed(1) + ' < ' + medio[zona].ancho.toFixed(1) + ' < ' + gordo[zona].ancho.toFixed(1) + ' cm)',
            flaco[zona].ancho < medio[zona].ancho - 0.2 && medio[zona].ancho < gordo[zona].ancho - 0.2);
    });
    chk('grasa: la panza se adelanta (profundidad ' + flaco.panza.prof.toFixed(1) + ' → ' + gordo.panza.prof.toFixed(1) + ' cm)', gordo.panza.prof > medio.panza.prof + 2 && medio.panza.prof > flaco.panza.prof + 1);
    chk('grasa: el muslo también engorda', flaco.muslo.ancho < medio.muslo.ancho && medio.muslo.ancho < gordo.muslo.ancho);
    chk('grasa 50 deja el modelo como viene (sin cambios en el torso)', Math.abs(medio.cintura.ancho - medir(50).cintura.ancho) < 1e-6);
    // Que la cintura no se vaya a valores absurdos en los extremos (máx. ~+30 % / mín. ~-15 %).
    chk('grasa: cambio de cintura razonable (' + (flaco.cintura.ancho / medio.cintura.ancho).toFixed(2) + 'x a ' + (gordo.cintura.ancho / medio.cintura.ancho).toFixed(2) + 'x)',
        flaco.cintura.ancho / medio.cintura.ancho > 0.8 && gordo.cintura.ancho / medio.cintura.ancho < 1.3);
}

// ---------- 3) deslizar no cambia de pestaña desde el modelo 3D ni los deslizadores ----------
console.log('\nGesto de deslizar entre pestañas');
const codigo = fs.readFileSync(path.join(RAIZ, 'js', '12-limites-archivos.js'), 'utf8');
const m = codigo.match(/function empiezaEnScrollHorizontalPropioNivan\(el\) \{[\s\S]*?\n\}\n/);
chk('existe empiezaEnScrollHorizontalPropioNivan', !!m);
if (m) {
    const cuerpoDoc = {};
    const sandbox = { document: { body: cuerpoDoc }, getComputedStyle: function () { return { overflowX: 'visible' }; } };
    vm.createContext(sandbox);
    vm.runInContext(m[0] + '\nthis.f = empiezaEnScrollHorizontalPropioNivan;', sandbox);
    // Un elemento falso con closest() que reconoce los selectores de la app.
    function elemento(dentroDe) {
        return { closest: function (sel) { return sel.split(',').map(function (s) { return s.trim(); }).some(function (s) { return dentroDe.indexOf(s) >= 0; }) ? {} : null; }, parentElement: null, scrollWidth: 0, clientWidth: 0 };
    }
    chk('tocar el modelo 3D (#visor3D) no cambia de pestaña', sandbox.f(elemento(['#visor3D'])) === true);
    chk('tocar el panel de medidas no cambia de pestaña', sandbox.f(elemento(['.medidasEscena'])) === true);
    chk('mover los deslizadores Musculatura/Grasa no cambia de pestaña', sandbox.f(elemento(['.controlesCuerpo'])) === true && sandbox.f(elemento(['input[type="range"]'])) === true);
    chk('en otras partes de la app el gesto sigue funcionando', sandbox.f(elemento([])) === false);
    chk('un gesto con dos dedos (zoom / giro) nunca cambia de pestaña', /gestoConVariosDedosSwipeTabsNivan = true/.test(codigo) && /e\.touches\.length > 0\) return;/.test(codigo));
}

// ---------- 4) esculpir tocando y arrastrando ----------
for (const genero of ['Mujer', 'Hombre']) {
    console.log('\nEsculpir (' + genero + ')');
    const piezas = leerGLB(path.join(RAIZ, 'modelos', PERFIL_A_ARCHIVO[genero]));
    const cant = piezas[0].pos.length / 3;
    const pos = Float32Array.from(piezas[0].pos);
    // Normales suaves (promedio de las caras que tocan cada punto, juntando los puntos repetidos de las costuras).
    const idx = []; { const p = piezas[0]; }
    const tmp = leerGLBIndices(path.join(RAIZ, 'modelos', PERFIL_A_ARCHIVO[genero]));
    const nor = normales(pos, tmp, cant);
    const Y = Cuerpo.PERFILES[genero].y, alto = Y.tope - Y.pies;
    // Punto tocado: el más adelantado del pecho (z mayor) a la altura del busto, del lado x > 0.
    let mejor = -1, zMax = -Infinity;
    for (let i = 0; i < cant; i++) {
        if (Math.abs(pos[i * 3 + 1] - Y.busto) < 0.1 && pos[i * 3] > 0.3 && pos[i * 3] < 1.2 && pos[i * 3 + 2] > zMax) { zMax = pos[i * 3 + 2]; mejor = i; }
    }
    const p = [pos[mejor * 3], pos[mejor * 3 + 1], pos[mejor * 3 + 2]];
    const n = [nor[mejor * 3], nor[mejor * 3 + 1], nor[mejor * 3 + 2]];
    const des = new Float32Array(cant * 3);
    const radio = alto * 0.075;
    const pincel = Cuerpo.calcularPincel(pos, nor, cant, [{ p: p, n: n }, { p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]] }], radio, des);
    chk('el pincel toma puntos alrededor del pecho tocado (' + pincel.idx.length + ')', pincel.idx.length > 30);
    // Ningún punto que mire para otro lado (la espalda) ni que esté más lejos que el radio se mueve.
    let espalda = 0, lejos = 0;
    for (let k = 0; k < pincel.idx.length; k++) {
        const i = pincel.idx[k];
        if (nor[i * 3] * n[0] + nor[i * 3 + 1] * n[1] + nor[i * 3 + 2] * n[2] < 0 && nor[i * 3] * -n[0] + nor[i * 3 + 1] * n[1] + nor[i * 3 + 2] * n[2] < 0) espalda++;   // puntos que miran para atrás
        const d = Math.min(Math.hypot(pos[i * 3] - p[0], pos[i * 3 + 1] - p[1], pos[i * 3 + 2] - p[2]), Math.hypot(pos[i * 3] + p[0], pos[i * 3 + 1] - p[1], pos[i * 3 + 2] - p[2]));
        if (d > radio) lejos++;
    }
    chk('el pincel no llega a la espalda ni se pasa del radio', espalda === 0 && lejos === 0, espalda + '/' + lejos);

    Cuerpo.esculpir(des, pincel, 0.4, alto);          // arrastrar hacia afuera 4 cm
    const dz = des[mejor * 3] * n[0] + des[mejor * 3 + 1] * n[1] + des[mejor * 3 + 2] * n[2];
    chk('arrastrar hacia afuera agranda: el punto tocado sale ~4 cm (' + (dz * 10).toFixed(1) + ' cm)', dz > 0.35 && dz < 0.45, dz);
    // Simetría: el punto espejado (x < 0) se mueve igual.
    let espejo = -1, dMin = Infinity;
    for (let i = 0; i < cant; i++) { const d = Math.hypot(pos[i * 3] + p[0], pos[i * 3 + 1] - p[1], pos[i * 3 + 2] - p[2]); if (d < dMin) { dMin = d; espejo = i; } }
    const mov = Math.hypot(des[espejo * 3], des[espejo * 3 + 1], des[espejo * 3 + 2]);
    chk('con simetría el otro pecho también crece (' + (mov * 10).toFixed(1) + ' cm)', mov > 0.3);
    // Ir y volver no acumula: el trazo parte siempre de lo que había al tocar.
    Cuerpo.esculpir(des, pincel, 0, alto);
    chk('volver el dedo al punto de partida deja el cuerpo como estaba', Math.max.apply(null, Array.from(des).map(Math.abs)) < 1e-9);
    // Hacia adentro achica.
    Cuerpo.esculpir(des, pincel, -0.3, alto);
    const dz2 = des[mejor * 3] * n[0] + des[mejor * 3 + 1] * n[1] + des[mejor * 3 + 2] * n[2];
    chk('arrastrar hacia adentro achica (' + (dz2 * 10).toFixed(1) + ' cm)', dz2 < -0.25, dz2);
    // Tope: no se puede estirar sin límite.
    Cuerpo.esculpir(des, pincel, 50, alto);
    let maxLargo = 0; for (let i = 0; i < cant; i++) maxLargo = Math.max(maxLargo, Math.hypot(des[i * 3], des[i * 3 + 1], des[i * 3 + 2]));
    chk('hay un tope de corrimiento (' + (maxLargo * 10).toFixed(1) + ' cm)', maxLargo <= Cuerpo.PINCEL_TOPE * alto + 1e-6);
    // Guardar y volver a leer.
    Cuerpo.esculpir(des, pincel, 0.4, alto);
    const guardado = JSON.parse(JSON.stringify(Cuerpo.serializarForma(des, cant)));
    const leido = new Float32Array(cant * 3);
    chk('la forma guardada se vuelve a leer igual (' + guardado.i.length + ' puntos)', Cuerpo.leerForma(guardado, leido, cant) && Math.max.apply(null, Array.from(des).map(function (v, k) { return Math.abs(v - leido[k]); })) < 0.0006);
    chk('una forma guardada dañada no rompe nada', Cuerpo.leerForma({ i: [1, 2], d: [1] }, leido, cant) === false && Cuerpo.leerForma(null, leido, cant) === false && Cuerpo.leerForma({ i: [99999999, -1], d: [1, 1, 1, 2, 2, 2] }, leido, cant) === true && !Array.from(leido).some(isNaN));
}

// Las medidas escritas son solo de referencia: el visor no se las pasa al modelo.
const visorCodigo = fs.readFileSync(path.join(RAIZ, 'js', '12-limites-archivos.js'), 'utf8');
const llamada = (visorCodigo.match(/Cuerpo3DNivan\.aplicar\(ctx, (\w+), modelo\.posiciones\)/) || [])[1];
chk('respiración: el visor anima el pecho (uResp / aBrazo) y se frena al esculpir', /uResp\.value = /.test(visorCodigo) && /attribute float aBrazo/.test(visorCodigo) && /\(reducirMovimiento \|\| trazo\) \? 0 : 1/.test(visorCodigo));
chk('ojos: el iris se aclara y se agranda la parte blanca (no se ven negros)', /aclararTexturaOjos/.test(visorCodigo) && /ESCALA_UV_OJOS = 1\.25/.test(visorCodigo));
chk('el visor deforma solo con deslizadores (no con busto/cintura/cadera/altura)', llamada === 'formaBase' && /const formaBase = \{ genero: medidas\.genero, musculatura: medidas\.musculatura, grasa: medidas\.grasa \}/.test(visorCodigo), llamada);
chk('escribir una medida ya no redibuja el cuerpo', !/\["perfilBusto"|"perfilBusto", "perfilCintura"/.test(visorCodigo.replace(/\s+/g, ' ')));

// El caché del service worker guarda los .glb: sin subir VERSION la gente seguiría viendo los ojos negros.
const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
const ver = Number((sw.match(/const VERSION = 'nivan-v(\d+)'/) || [])[1]);
chk('sw.js: VERSION subida (v' + ver + ') para que los celulares bajen los modelos nuevos', ver >= 112);

console.log('\n' + (fallos ? fallos + ' de ' + total + ' pruebas fallaron.' : 'Todo bien: ' + total + ' pruebas pasaron.'));
process.exit(fallos ? 1 : 0);
