// Prueba de los TALLES de una publicación (los escribe la vendedora: el servidor los limpia al guardar). Arrancá el servidor con:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-talles.js
'use strict';
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:' + (process.env.PORT || 3000);
const CLAVE = process.env.ADMIN_CLAVE || 'ClaveDelPanel123';
function pedir(metodo, ruta, cuerpo, cookie) {
    return new Promise(function (ok, mal) {
        const u = new URL(ruta, BASE), d = cuerpo === undefined ? null : JSON.stringify(cuerpo);
        const h = {}; if (d !== null) h['Content-Type'] = 'application/json'; if (cookie) h.Cookie = cookie;
        const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: metodo, headers: h }, function (res) {
            let t = ''; res.on('data', function (c) { t += c; });
            res.on('end', function () { let j = {}; try { j = JSON.parse(t); } catch (e) {} const sc = res.headers['set-cookie']; ok({ e: res.statusCode, j: j, c: sc ? [].concat(sc)[0].split(';')[0] : null }); });
        });
        r.on('error', mal); if (d !== null) r.write(d); r.end();
    });
}
// Publicar exige haber aceptado la cláusula de envío gratis a cargo del vendedor (Argentina y Uruguay): acá se acepta sola.
const post = async function (ruta, cuerpo, cookie) {
    let r = await pedir('POST', ruta, cuerpo || {}, cookie);
    if (ruta === '/api/publicaciones/guardar' && r.e === 403 && r.j && r.j.clausulaEnvio) {
        await pedir('POST', '/api/vendedor/clausula-envio', { acepto: true }, cookie);
        r = await pedir('POST', ruta, cuerpo || {}, cookie);
    }
    return r;
};
const get = function (ruta, cookie) { return pedir('GET', ruta, undefined, cookie); };
// La selfie de verificación lleva un código que emite el servidor: acá se pide solo.
async function conCodigo(b) { const c = await post('/api/verificacion/codigo', {}); return Object.assign({}, b, { codigo: { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma } }); }

let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FOTOS = { dniFrente: PNG, dniDorso: PNG, rostro: PNG };
(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    let r = await post('/api/registro', { nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY', aceptoTerminos: true });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    r = await post('/api/registro', { nombre: 'Talla Tita', email: 'tt' + t + '@gmail.com', password: pw, pais: 'UY', aceptoTerminos: true });
    const vend = r.c, idVend = r.j.usuario.id;
    await post('/api/verificacion', await conCodigo({ fotos: FOTOS }), vend);
    await post('/api/admin/verificacion/resolver', { usuarioId: idVend, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin);
    const guardar = async function (id, extra) { return post('/api/publicaciones/guardar', { publicacion: Object.assign({ id: id, nombre: 'Prenda ' + id, precio: 100, pais: 'UY', stock: 5, medios: [] }, extra) }, vend); };

    console.log('Talles normales (los de siempre y los que escribe la vendedora)');
    r = await guardar('t1', { talles: ['XS', 'S', 'M', '38', 'Talle único', 'A medida'], tablaMedidas: { S: { busto: '88', cintura: '70', cadera: '95', largo: '60' }, '38': { busto: '90', cintura: '72', cadera: '96', largo: '61' } } });
    chequear('se guarda → 200', r.e === 200, r.j);
    chequear('los talles quedan tal cual, en el mismo orden', JSON.stringify(r.j.publicacion.talles) === JSON.stringify(['XS', 'S', 'M', '38', 'Talle único', 'A medida']), r.j.publicacion && r.j.publicacion.talles);
    chequear('las medidas de S y 38 se conservan', r.j.publicacion.tablaMedidas.S.busto === '88' && r.j.publicacion.tablaMedidas['38'].largo === '61', r.j.publicacion.tablaMedidas);

    console.log('Talles raros o mal formados (un cliente modificado podría mandar cualquier cosa)');
    r = await guardar('t2', { talles: ['S', ' s ', '  38  ', '', '<img src=x onerror=1>', 'X'.repeat(40), 123, null, { a: 1 }, 'Talle   doble'] });
    const tl = (r.j.publicacion && r.j.publicacion.talles) || [];
    chequear('se guarda → 200', r.e === 200, r.j);
    chequear('sin vacíos ni repetidos (S y s es el mismo talle)', tl.filter(function (x) { return x.toLowerCase() === 's'; }).length === 1 && tl.indexOf('') === -1, tl);
    chequear('todos son textos de hasta 20 letras', tl.every(function (x) { return typeof x === 'string' && x.length > 0 && x.length <= 20; }), tl);
    chequear('ninguno tiene < ni >', tl.every(function (x) { return !/[<>]/.test(x); }), tl);
    chequear('espacios sobrantes arreglados ("38", "Talle doble")', tl.indexOf('38') !== -1 && tl.indexOf('Talle doble') !== -1, tl);

    console.log('Cantidad y tabla de medidas');
    const muchos = []; for (let i = 1; i <= 60; i++) muchos.push('T' + i);
    r = await guardar('t3', { talles: muchos });
    chequear('como mucho 30 talles', r.e === 200 && r.j.publicacion.talles.length === 30, r.j.publicacion && r.j.publicacion.talles.length);
    r = await guardar('t4', { talles: ['S', 'M'], tablaMedidas: { S: { busto: '88', cintura: '<b>7</b>', cadera: '9'.repeat(30), largo: '60' }, 'Fantasma': { busto: '1' }, M: 'basura' } });
    const tm = (r.j.publicacion && r.j.publicacion.tablaMedidas) || {};
    chequear('la tabla solo tiene filas de talles que existen (sin "Fantasma")', Object.keys(tm).indexOf('Fantasma') === -1 && !!tm.S, tm);
    chequear('los valores de la tabla son cortos y sin < >', !/[<>]/.test(JSON.stringify(tm)) && (tm.S.cadera || '').length <= 8, tm);
    chequear('una fila mal formada ("M": "basura") se descarta', !tm.M, tm);

    console.log('Talles que no son una lista');
    r = await guardar('t5', { talles: 'S, M, L', tablaMedidas: { S: { busto: '1' } } });
    chequear('se guarda sin talles ni tabla (no se inventa nada)', r.e === 200 && r.j.publicacion.talles === undefined && r.j.publicacion.tablaMedidas === undefined, r.j.publicacion);

    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(2); });
