// Prueba del STOCK: se descuenta al comprar y vuelve si el pedido se cancela. Levantá el servidor así:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-stock.js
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
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+59899123456', direccion: 'Calle 123', ciudad: 'Montevideo', codigoPostal: '11000', envio: 'Retiro', pago: 'Efectivo' };

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: 'UY' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    const vend = await reg('Vende Dora', 'vende' + t + '@gmail.com');
    const comp = await reg('Compra Dor', 'compra' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    const aprobar = async function (u) { await post('/api/verificacion', await conCodigo({ fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }), u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin); };
    await aprobar(vend); await aprobar(comp);

    const A = 'stA' + t, B = 'stB' + t, C = 'stC' + t;
    const publicar = function (id, extra) { return post('/api/publicaciones/guardar', { publicacion: Object.assign({ id: id, nombre: 'Prenda ' + id, precio: 1000, pais: 'UY', medios: [] }, extra || {}) }, vend.c); };
    const stockDe = async function (id) { const x = await get('/api/publicaciones?pais=UY', comp.c); const p = (x.j.publicaciones || []).find(function (q) { return q.id === id; }); return p ? p.stock : 'no está'; };
    const item = function (id, cantidad, extra) { return Object.assign({ id: id, cantidad: cantidad, vendedorId: vend.id, nombre: 'x', precioUnitario: 1 }, extra || {}); };
    const comprar = function (items) { return post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: items }, comp.c); };

    console.log('Preparación');
    r = await publicar(A, { stock: 5 }); chequear('publica A con stock 5', r.e === 200, r.t);
    r = await publicar(B, { stock: 1 }); chequear('publica B con stock 1', r.e === 200, r.t);
    r = await publicar(C, {}); chequear('publica C sin stock definido', r.e === 200, r.t);
    chequear('A tiene 5 unidades', (await stockDe(A)) === 5, await stockDe(A));

    console.log('El stock baja al comprar');
    r = await comprar([item(A, 2)]);
    chequear('compra 2 de A → 200', r.e === 200, r.t);
    const pedidoA = r.j.pedidos && r.j.pedidos[0];
    const numeroA = r.j.numeroPedido;
    chequear('A queda con 3', (await stockDe(A)) === 3, await stockDe(A));

    console.log('No se puede comprar más de lo que hay');
    r = await comprar([item(A, 4)]);
    chequear('pedir 4 cuando hay 3 → 409 con el stock que queda', r.e === 409 && /quedan 3/.test(r.j.error || ''), r.t);
    chequear('A sigue con 3', (await stockDe(A)) === 3, await stockDe(A));
    r = await comprar([item(A, 2), item(A, 2, { talle: 'M' })]);
    chequear('la misma prenda en dos líneas (2 + 2) cuenta junta → 409', r.e === 409, r.t);
    chequear('A sigue con 3', (await stockDe(A)) === 3, await stockDe(A));
    r = await comprar([item(A, 1), item(B, 2)]);
    chequear('si una prenda no alcanza no se crea nada → 409', r.e === 409, r.t);
    chequear('y la otra prenda no pierde stock (A sigue con 3, B con 1)', (await stockDe(A)) === 3 && (await stockDe(B)) === 1, [await stockDe(A), await stockDe(B)]);
    r = await get('/api/pedidos', comp.c);
    chequear('solo existe el primer pedido', r.j.pedidos.length === 1, r.j.pedidos.length);

    console.log('Compra de varias prendas a la vez');
    r = await comprar([item(A, 1), item(B, 1)]);
    chequear('A y B juntas → 200', r.e === 200, r.t);
    chequear('A queda con 2 y B con 0', (await stockDe(A)) === 2 && (await stockDe(B)) === 0, [await stockDe(A), await stockDe(B)]);
    r = await comprar([item(B, 1)]);
    chequear('B agotada → 409 "Se agotó"', r.e === 409 && /agot/.test(r.j.error || ''), r.t);

    console.log('Dos personas piden la última unidad a la vez');
    await publicar(B, { stock: 1 });
    const carrera = await Promise.all([1, 2, 3, 4].map(function () { return comprar([item(B, 1)]); }));
    chequear('solo una compra sale bien', carrera.filter(function (x) { return x.e === 200; }).length === 1, carrera.map(function (x) { return x.e; }));
    chequear('B queda en 0 (nunca negativo)', (await stockDe(B)) === 0, await stockDe(B));

    console.log('Si el pedido se cancela, el stock vuelve');
    const cancelar = function (ped, cookie) {
        const n = JSON.parse(JSON.stringify(ped));
        n.estado = 'cancelado'; n.cancelacion = { motivo: 'Sin stock', comentario: '', fecha: Date.now() };
        n.historial = n.historial.concat([{ estado: 'cancelado', fecha: Date.now() }]);
        return post('/api/pedidos/actualizar', { pedido: n }, cookie);
    };
    // El pago se confirma en el panel: recién ahí la vendedora ve el pedido y puede actuar sobre él.
    const confirmarPago = async function (numero, comprador) {
        await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comprador.c);
        return post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
    };
    r = await confirmarPago(numeroA, comp);
    chequear('(preparación) se confirma el pago de A', r.e === 200, r.t);
    r = await get('/api/pedidos', vend.c);
    const pedidoAv = r.j.pedidos.find(function (x) { return x.id === pedidoA.id; });
    r = await cancelar(pedidoAv, vend.c);
    chequear('la vendedora cancela el pedido de 2 de A → 200', r.e === 200, r.t);
    chequear('A vuelve de 2 a 4', (await stockDe(A)) === 4, await stockDe(A));
    r = await get('/api/pedidos', vend.c);
    const guardado = r.j.pedidos.find(function (x) { return x.id === pedidoA.id; });
    r = await cancelar(guardado, vend.c);
    chequear('cancelarlo otra vez no se puede', r.e === 403, r.t);
    chequear('y el stock no se devuelve dos veces (A sigue con 4)', (await stockDe(A)) === 4, await stockDe(A));

    console.log('Publicaciones sin stock definido y datos raros');
    r = await comprar([item(C, 3)]);
    chequear('C (sin stock) se puede comprar como antes', r.e === 200, r.t);
    chequear('y no se le inventa un stock', (await stockDe(C)) === undefined, await stockDe(C));
    await publicar(A, { stock: -4 }); chequear('stock negativo se guarda como 0', (await stockDe(A)) === 0, await stockDe(A));
    await publicar(A, { stock: 7.9 }); chequear('stock con decimales se guarda como entero (7)', (await stockDe(A)) === 7, await stockDe(A));
    await publicar(A, { stock: 999999 }); chequear('stock enorme se limita a 10000', (await stockDe(A)) === 10000, await stockDe(A));

    console.log(fallos ? '\n' + fallos + ' fallo(s)' : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
