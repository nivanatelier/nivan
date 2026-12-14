// Prueba de la COLECCIÓN NIVAN: solo las cuentas oficiales de NIVAN (la insignia) pueden publicar outfits ahí, y cualquiera los puede comprar.
// Levantá el servidor con una cuenta oficial de prueba:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 INSIGNIA_EMAILS=oficial.coleccion@gmail.com NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-coleccion.js
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const CLAVE = process.env.ADMIN_CLAVE || 'ClaveDelPanel123';
function pedir(metodo, ruta, cuerpo, cookie) {
    return new Promise(function (ok, mal) {
        const u = new URL(ruta, BASE), d = cuerpo === undefined ? null : JSON.stringify(cuerpo);
        const h = {}; if (d !== null) h['Content-Type'] = 'application/json'; if (cookie) h.Cookie = cookie;
        const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: metodo, headers: h }, function (res) {
            let t = ''; res.on('data', function (c) { t += c; });
            res.on('end', function () { let j = {}; try { j = JSON.parse(t); } catch (e) {} const sc = res.headers['set-cookie']; ok({ e: res.statusCode, j: j, t: t, c: sc ? [].concat(sc)[0].split(';')[0] : null }); });
        });
        r.on('error', mal); if (d !== null) r.write(d); r.end();
    });
}
const post = function (ruta, cuerpo, cookie) { return pedir('POST', ruta, cuerpo || {}, cookie); };
const get = function (ruta, cookie) { return pedir('GET', ruta, undefined, cookie); };
// La selfie de verificación lleva un código que emite el servidor: acá se pide solo.
async function conCodigo(b) { const c = await post('/api/verificacion/codigo', {}); return Object.assign({}, b, { codigo: { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma } }); }

let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+5491123456789', direccion: 'Calle 123', ciudad: 'Rosario', codigoPostal: '2000', envio: 'Domicilio', pago: 'Transferencia' };

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail, pais) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: pais || 'AR' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id, j: r.j }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'AR' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    let oficial = await reg('NIVAN Oficial', 'oficial.coleccion@gmail.com');
    if (!oficial.c) { const l = await post('/api/login', { email: 'oficial.coleccion@gmail.com', password: pw }); oficial = { c: l.c, id: l.j.usuario.id, j: l.j }; }
    const otro = await reg('Vende Otro', 'otro' + t + '@gmail.com'), comp = await reg('Compra Dor', 'comp' + t + '@gmail.com');
    const aprobar = async function (u) { await post('/api/verificacion', await conCodigo({ fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }), u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin); };
    await aprobar(oficial); await aprobar(otro); await aprobar(comp);
    await post('/api/vendedor/clausula-envio', { acepto: true }, oficial.c); await post('/api/vendedor/clausula-envio', { acepto: true }, otro.c);

    console.log('Quién es cuenta oficial');
    r = await get('/api/yo', oficial.c);
    chequear('la cuenta oficial llega al celular con insignia: true', r.e === 200 && r.j.usuario && r.j.usuario.insignia === true, r.t);
    r = await get('/api/yo', otro.c);
    chequear('una cuenta común no la tiene', r.e === 200 && r.j.usuario && r.j.usuario.insignia === false, r.t);

    console.log('Publicar en la Colección NIVAN');
    const pub = function (id, vend, extra, pais) { return post('/api/publicaciones/guardar', { publicacion: Object.assign({ id: id, nombre: 'Outfit ' + id, precio: 1000, pais: pais || 'AR', stock: 5, medios: [] }, extra || {}) }, vend.c); };
    const O1 = 'o1' + t, O2 = 'o2' + t, N1 = 'n1' + t, N2 = 'n2' + t, OU = 'ou' + t;
    r = await pub(O1, oficial, { coleccionNivan: true });
    chequear('la cuenta oficial publica un outfit y queda marcado', r.e === 200 && r.j.publicacion.coleccionNivan === true, r.t);
    r = await pub(OU, oficial, { coleccionNivan: true }, 'UY');
    chequear('también en Uruguay', r.e === 200 && r.j.publicacion.coleccionNivan === true && r.j.publicacion.pais === 'UY', r.t);
    r = await pub(O2, oficial, {});
    chequear('una publicación normal de la cuenta oficial NO queda en la colección', r.e === 200 && !r.j.publicacion.coleccionNivan, r.t);
    r = await pub(N1, otro, { coleccionNivan: true });
    chequear('otra cuenta que manda la marca: se publica normal, pero SIN la marca de la colección', r.e === 200 && !r.j.publicacion.coleccionNivan, r.t);
    r = await pub(N2, otro, {});
    chequear('publicación normal de otra cuenta: sin marca', r.e === 200 && !r.j.publicacion.coleccionNivan, r.t);
    r = await pub(O1, otro, { coleccionNivan: true });
    chequear('nadie más puede pisar un outfit de la cuenta oficial (403)', r.e === 403, r.t);

    console.log('Lo que ve la gente');
    r = await get('/api/publicaciones?pais=AR', comp.c);
    const lista = (r.j.publicaciones || r.j.lista || []);
    const dato = function (id) { const p = lista.find(function (x) { return String(x.id) === String(id); }); return p && (p.datos || p); };
    chequear('el listado de publicaciones trae el outfit con su marca', r.e === 200 && dato(O1) && dato(O1).coleccionNivan === true, r.t.slice(0, 300));
    chequear('y la publicación común de otra cuenta sin marca', dato(N1) && !dato(N1).coleccionNivan, r.t.slice(0, 300));

    console.log('Comprar un outfit');
    const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+5491123456789', direccion: 'Calle 123', ciudad: 'Rosario', codigoPostal: '2000', envio: 'Domicilio', pago: 'Transferencia' };
    r = await post('/api/pedidos/crear', { pais: 'AR', datos: DATOS, items: [{ id: O1, cantidad: 1, vendedorId: oficial.id, nombre: 'x', precioUnitario: 1 }] }, comp.c);
    const ped = r.j.pedidos && r.j.pedidos[0];
    chequear('cualquiera puede comprar un outfit: el precio lo pone el servidor (1.000 + 18.000 de envío a domicilio)', r.e === 200 && ped && ped.productosTotal === 1000 && ped.total === 19000, r.t.slice(0, 300));

    console.log(fallos ? fallos + ' fallo(s)' : 'Todo bien'); process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
