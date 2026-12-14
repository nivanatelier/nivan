// Prueba del flujo de devoluciones en el servidor. Levantá el servidor así:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-devoluciones.js
// El paso del tiempo (48 horas sin respuesta) se prueba aparte, sin servidor: node prueba-devoluciones-tiempo.js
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
// Publicar exige haber aceptado la condición de venta (la del cuadro del vendedor): acá se acepta sola.
const post = async function (ruta, cuerpo, cookie) {
    let r = await pedir('POST', ruta, cuerpo || {}, cookie);
    if (ruta === '/api/publicaciones/guardar' && r.e === 403 && r.j && r.j.clausulaEnvio) {
        await pedir('POST', '/api/vendedor/clausula-envio', { acepto: true }, cookie);
        r = await pedir('POST', ruta, cuerpo || {}, cookie);
    }
    return r;
};
const get = function (ruta, cookie) { return pedir('GET', ruta, undefined, cookie); };
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+59899123456', direccion: 'Calle 123', ciudad: 'Montevideo', codigoPostal: '11000', envio: 'Retiro', pago: 'Efectivo' };
const H = 3600000;

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: 'UY' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = { c: r.c, id: r.j.usuario && r.j.usuario.id };
    const vend = await reg('Vende Dora', 'vende' + t + '@gmail.com');
    const comp = await reg('Compra Dor', 'compra' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin.c);
    const conCodigo = async function (b, cookie) { const c = await post('/api/verificacion/codigo', {}, cookie); return Object.assign({}, b, { codigo: { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma } }); };
    const aprobar = async function (u) { await post('/api/verificacion', await conCodigo({ fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }, u.c), u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin.c); };
    await aprobar(vend); await aprobar(comp);
    r = await post('/api/publicaciones/guardar', { publicacion: { id: 'dev' + t, nombre: 'Campera real', precio: 1000, pais: 'UY', medios: [] } }, vend.c);
    chequear('(preparación) la vendedora publicó', r.e === 200, r.t);

    // Crea un pedido nuevo y lo lleva hasta "entregado".
    const entregado = async function () {
        const c = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: 'dev' + t, cantidad: 1, vendedorId: vend.id, nombre: 'Campera real', precioUnitario: 1000 }] }, comp.c);
        const id = c.j.pedidos[0].id;
        const paso = async function (quien, f) {
            const g = await get('/api/pedidos', quien.c);
            const actual = g.j.pedidos.find(function (p) { return p.id === id; });
            f(actual);
            const x = await post('/api/pedidos/actualizar', { pedido: actual }, quien.c);
            if (x.e !== 200) throw new Error('No se pudo preparar el pedido: ' + x.t);
        };
        await paso(vend, function (p) { p.aceptado = Date.now(); p.historial.push({ estado: 'pendiente', fecha: Date.now(), aceptado: true }); });
        await paso(vend, function (p) { p.estado = 'preparando'; p.historial.push({ estado: 'preparando', fecha: Date.now() }); });
        await paso(vend, function (p) { p.estado = 'listo'; p.historial.push({ estado: 'listo', fecha: Date.now() }); });
        await paso(vend, function (p) { p.seguimiento = { empresa: 'DAC', codigo: 'X1' }; p.estado = 'enviado'; p.historial.push({ estado: 'enviado', fecha: Date.now() }); });
        await paso(comp, function (p) { p.estado = 'entregado'; p.historial.push({ estado: 'entregado', fecha: Date.now() }); });
        return id;
    };
    const actual = async function (id, quien) { const g = await get('/api/pedidos', quien.c); return g.j.pedidos.find(function (p) { return p.id === id; }); };
    const cambiar = async function (id, quien, f) { const p = await actual(id, quien); f(p); return post('/api/pedidos/actualizar', { pedido: p }, quien.c); };
    const pedirDevolucion = function (id, extra) {
        return cambiar(id, comp, function (p) { p.reclamo = Object.assign({ tipo: 'devolucion', motivo: 'Llegó dañada o con fallas', comentario: '', fecha: Date.now(), estado: 'solicitado', respuesta: '', historial: [{ estado: 'solicitado', fecha: Date.now() }] }, extra || {}); });
    };

    console.log('Pedir la devolución: el servidor pone el plazo');
    const idA = await entregado();
    const antes = Date.now();
    r = await pedirDevolucion(idA, { venceEl: 1, soporteId: comp.id, escaladoEn: 5 });
    chequear('El comprador la pide → 200', r.e === 200, r.t);
    let rec = (await actual(idA, comp)).reclamo;
    chequear('El plazo es de 48 horas y lo pone el servidor, no la app', rec.venceEl >= antes + 48 * H - 5000 && rec.venceEl <= Date.now() + 48 * H + 5000, rec);
    chequear('La app no puede ponerse datos de NIVAN ni de escalado', !rec.soporteId && !rec.escaladoEn && rec.estado === 'solicitado', rec);
    chequear('El vendedor la ve con el mismo plazo', (await actual(idA, vend)).reclamo.venceEl === rec.venceEl);

    console.log('El vendedor no puede tocar lo que es del servidor ni escalar por su cuenta');
    r = await cambiar(idA, vend, function (p) { p.reclamo.estado = 'escalado'; p.reclamo.historial.push({ estado: 'escalado', fecha: Date.now() }); });
    chequear('El vendedor no puede pasarlo a NIVAN a mano → 403', r.e === 403, r.t);
    r = await cambiar(idA, vend, function (p) { p.reclamo.estado = 'aprobado'; p.reclamo.historial.push({ estado: 'aprobado', fecha: Date.now() }); p.reclamo.venceEl = 9; p.reclamo.soporteId = vend.id; p.reclamo.resueltoPor = 'nivan'; });
    chequear('El vendedor acepta la devolución → 200', r.e === 200, r.t);
    rec = (await actual(idA, comp)).reclamo;
    chequear('Queda aprobada y NIVAN se suma (soporteId es la cuenta de NIVAN)', rec.estado === 'aprobado' && rec.soporteId === admin.id, rec);
    chequear('Lo que el vendedor quiso cambiar de más no se guardó', rec.venceEl > 1e12 && !rec.resueltoPor, rec);

    console.log('El comprador cancela su devolución');
    r = await cambiar(idA, comp, function (p) { p.reclamo.estado = 'cancelado'; p.reclamo.historial.push({ estado: 'cancelado', fecha: Date.now() }); });
    chequear('El comprador la cancela → 200', r.e === 200, r.t);
    rec = (await actual(idA, vend)).reclamo;
    chequear('Queda cancelada por el comprador', rec.estado === 'cancelado' && rec.canceladoPor === 'comprador', rec);
    r = await cambiar(idA, comp, function (p) { p.reclamo.estado = 'solicitado'; p.reclamo.historial.push({ estado: 'solicitado', fecha: Date.now() }); });
    chequear('Una vez cancelada, el comprador no la puede reabrir → 403', r.e === 403, r.t);
    r = await cambiar(idA, vend, function (p) { p.reclamo.estado = 'completado'; p.reclamo.historial.push({ estado: 'completado', fecha: Date.now() }); });
    chequear('El vendedor no puede marcar reembolsada una devolución cancelada → 403', r.e === 403, r.t);

    console.log('Si el vendedor la rechaza, pasa a NIVAN');
    const idB = await entregado();
    await pedirDevolucion(idB);
    r = await cambiar(idB, vend, function (p) { p.reclamo.estado = 'rechazado'; p.reclamo.respuesta = 'Ya la usó'; p.reclamo.historial.push({ estado: 'rechazado', fecha: Date.now() }); });
    chequear('El vendedor la rechaza → 200', r.e === 200, r.t);
    rec = (await actual(idB, comp)).reclamo;
    chequear('Queda "escalado" (para NIVAN), con el motivo y la cuenta de NIVAN', rec.estado === 'escalado' && rec.motivoEscalado === 'rechazo' && rec.soporteId === admin.id && rec.escaladoEn > 0, rec);
    chequear('Se conserva lo que respondió el vendedor', rec.respuesta === 'Ya la usó', rec);
    r = await cambiar(idB, vend, function (p) { p.reclamo.estado = 'aprobado'; p.reclamo.historial.push({ estado: 'aprobado', fecha: Date.now() }); });
    chequear('Ya escalada, el vendedor no la puede resolver → 403', r.e === 403 && /NIVAN/.test(r.j.error || ''), r.t);

    console.log('Panel de NIVAN');
    r = await post('/api/admin/reclamos/lista', {}, comp.c);
    chequear('Quien no es administradora no ve el panel → 403', r.e === 403 || r.e === 401, r.e);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idB, accion: 'aprobar' }, comp.c);
    chequear('Ni puede resolver → 403', r.e === 403 || r.e === 401, r.e);
    r = await post('/api/admin/reclamos/lista', {}, admin.c);
    const caso = r.e === 200 && r.j.casos.find(function (c) { return c.pedidoId === idB; });
    chequear('La devolución escalada aparece en el panel', !!caso && caso.estado === 'escalado' && caso.motivo === 'Llegó dañada o con fallas' && caso.comprador.nombre, r.t);
    chequear('Las escaladas van primero', r.j.casos.length && r.j.casos[0].estado === 'escalado', r.j.casos.map(function (c) { return c.estado; }));
    chequear('El panel informa el plazo del vendedor', r.j.horasRespuesta === 48, r.j.horasRespuesta);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idB, accion: 'cancelar', mensaje: '' }, admin.c);
    chequear('Cancelar sin explicar el motivo → 400', r.e === 400, r.t);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idB, accion: 'cancelar', mensaje: 'La prenda llegó como se publicó' }, admin.c);
    chequear('NIVAN cancela la devolución injusta → 200', r.e === 200 && r.j.estado === 'cancelado', r.t);
    rec = (await actual(idB, vend)).reclamo;
    chequear('Queda cancelada por NIVAN con su mensaje, y los dos lo ven', rec.estado === 'cancelado' && rec.canceladoPor === 'nivan' && rec.resueltoPor === 'nivan' && /llegó como se publicó/.test(rec.resolucion) && (await actual(idB, comp)).reclamo.resolucion === rec.resolucion, rec);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idB, accion: 'aprobar' }, admin.c);
    chequear('Un reclamo ya cerrado no se vuelve a resolver → 404', r.e === 404, r.t);

    const idC = await entregado();
    await pedirDevolucion(idC);
    await cambiar(idC, vend, function (p) { p.reclamo.estado = 'rechazado'; p.reclamo.historial.push({ estado: 'rechazado', fecha: Date.now() }); });
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idC, accion: 'aprobar', mensaje: 'Corresponde la devolución' }, admin.c);
    chequear('NIVAN aprueba la devolución → 200', r.e === 200 && r.j.estado === 'aprobado', r.t);
    rec = (await actual(idC, comp)).reclamo;
    chequear('Queda aprobada por NIVAN, con su mensaje', rec.estado === 'aprobado' && rec.resueltoPor === 'nivan' && rec.resolucion === 'Corresponde la devolución' && rec.soporteId === admin.id, rec);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idC, accion: 'aprobar' }, admin.c);
    chequear('Aprobarla dos veces → 409', r.e === 409, r.t);
    r = await cambiar(idC, vend, function (p) { p.reclamo.estado = 'completado'; p.reclamo.historial.push({ estado: 'completado', fecha: Date.now() }); });
    chequear('Después el vendedor marca el reembolso → 200', r.e === 200, r.t);

    console.log('NIVAN también puede cancelar una devolución que todavía está con el vendedor');
    const idD = await entregado();
    await pedirDevolucion(idD);
    r = await post('/api/admin/reclamos/resolver', { pedidoId: idD, accion: 'cancelar', mensaje: 'No corresponde por el tipo de prenda' }, admin.c);
    chequear('Se cancela aunque no esté escalada → 200', r.e === 200, r.t);
    r = await cambiar(idD, comp, function (p) { p.reclamo.estado = 'solicitado'; p.reclamo.historial.push({ estado: 'solicitado', fecha: Date.now() }); });
    chequear('Y el comprador no la puede reabrir → 403', r.e === 403, r.t);

    console.log(fallos ? '\n' + fallos + ' fallo(s)' : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
