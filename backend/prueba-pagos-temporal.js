// Prueba del flujo de PAGOS TEMPORAL (transferencia manual). Levantá el servidor así:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 PAGO_TEMP_ALIAS=nivan.pagos PAGO_TEMP_CVU=0000003100012345678901 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-pagos-temporal.js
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
    const otro = await reg('Tercero Pers', 'otro' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    const aprobar = async function (u) { await post('/api/verificacion', { fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }, u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada' }, admin); };
    await aprobar(vend); await aprobar(comp); await aprobar(otro);
    const idPub = 'pt' + t;
    r = await post('/api/publicaciones/guardar', { publicacion: { id: idPub, nombre: 'Campera real', precio: 1000, pais: 'UY', medios: [] } }, vend.c);
    chequear('(preparación) la vendedora publicó', r.e === 200, r.t);

    console.log('\nDatos de la cuenta de pago');
    r = await get('/api/pagos-temporal/datos', comp.c);
    chequear('devuelve el alias y está activo', r.e === 200 && r.j.activo === true && r.j.alias === 'nivan.pagos' && r.j.diasLiberacion === 30, r.t);
    r = await get('/api/pagos-temporal/datos');
    chequear('sin sesión no responde', r.e === 401, r.t);

    console.log('\nLa compra nace "esperando pago"');
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 2, vendedorId: vend.id }] }, comp.c);
    chequear('compra creada', r.e === 200 && r.j.pedidos.length === 1, r.t);
    const ped = r.j.pedidos[0], numero = r.j.numeroPedido;
    chequear('estado esperando, total 2000, pago forzado a Transferencia', ped.pagoTemporal && ped.pagoTemporal.estado === 'esperando' && ped.pagoTemporal.totalGrupo === 2000 && ped.pago === 'Transferencia', ped);
    r = await get('/api/pedidos', vend.c);
    chequear('la vendedora todavía NO ve el pedido', r.e === 200 && r.j.pedidos.length === 0, r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador sí lo ve', r.j.pedidos.length === 1, r.t);

    console.log('\nComprobante ("Ya pagué")');
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, otro.c);
    chequear('un tercero no puede subir comprobante de otro', r.e === 404, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: 'data:text/html;base64,PGI+' }, comp.c);
    chequear('rechaza archivos que no son imagen', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero }, comp.c);
    chequear('rechaza si falta la foto', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('sube el comprobante → verificando', r.e === 200 && r.j.pedidos[0].pagoTemporal.estado === 'verificando', r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('no se puede subir dos veces mientras se verifica', r.e === 409, r.t);

    console.log('\nPanel de administración');
    r = await post('/api/admin/pagos-temporal/lista', {}, comp.c);
    chequear('un usuario común no entra al panel', r.e === 403, r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pend = r.j.pendientes && r.j.pendientes.find(function (x) { return x.numeroPedido === numero; });
    chequear('el pago aparece en pendientes con total y comprobante', r.e === 200 && pend && pend.total === 2000 && /^\/api\/medio\/[a-f0-9]{24}$/.test(pend.comprobante) && pend.comprador.email === 'cliente@gmail.com', r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, comp.c);
    chequear('el comprador no puede confirmar su propio pago', r.e === 403, r.t);

    console.log('\nRechazo y reintento');
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'rechazar', motivo: 'El monto no coincide.' }, admin);
    chequear('rechazado', r.e === 200, r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador ve "rechazado" con el motivo', r.j.pedidos[0].pagoTemporal.estado === 'rechazado' && r.j.pedidos[0].pagoTemporal.motivo === 'El monto no coincide.', r.t);
    r = await get('/api/notificaciones', comp.c);
    chequear('y le llegó un aviso', r.j.notificaciones && r.j.notificaciones.some(function (n) { return n.titulo.indexOf('No pudimos verificar') === 0; }), r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('puede volver a subir el comprobante', r.e === 200 && r.j.pedidos[0].pagoTemporal.estado === 'verificando', r.t);

    console.log('\nConfirmación');
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
    const antes = Date.now();
    chequear('confirmado, con fecha de liberación a ~30 días', r.e === 200 && Math.abs(r.j.liberarEl - (antes + 30 * 86400000)) < 60000, r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
    chequear('no se puede confirmar dos veces', r.e === 409, r.t);
    r = await get('/api/pedidos', vend.c);
    const pv = r.j.pedidos[0];
    chequear('ahora la vendedora ve el pedido, sin el comprobante', r.j.pedidos.length === 1 && pv.pagoTemporal.estado === 'confirmado' && pv.pagoTemporal.comprobante === undefined, r.t);
    r = await get('/api/notificaciones', vend.c);
    const av = r.j.notificaciones && r.j.notificaciones.find(function (n) { return n.tipo === 'venta'; });
    chequear('la vendedora recibe el aviso automático pidiendo CVU/alias con la fecha', av && /CVU o alias/.test(av.texto) && /\d\d\/\d\d\/\d{4}/.test(av.texto) && av.pedidoId === numero, r.t);

    console.log('\nCVU / alias de la vendedora');
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'abc' }, vend.c);
    chequear('rechaza un alias inválido', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '1234' }, vend.c);
    chequear('rechaza un CVU incompleto', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'dora.vende.ropa' }, comp.c);
    chequear('el comprador no puede cargar el cobro', r.e === 404, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'dora.vende.ropa' }, vend.c);
    chequear('la vendedora carga su alias', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === 'dora.vende.ropa', r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '0000003100012345678901' }, vend.c);
    chequear('puede cambiarlo por un CVU de 22 números', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador NO ve la cuenta de la vendedora', r.j.pedidos[0].pagoTemporal.cobro === undefined, r.t);

    console.log('\nEl celular no puede tocar el pago');
    const mio = (await get('/api/pedidos', vend.c)).j.pedidos[0];
    const falso = JSON.parse(JSON.stringify(mio)); falso.pagoTemporal = { estado: 'confirmado', liberarEl: 1, cobro: { cuenta: 'ladron.cuenta' } };
    r = await post('/api/pedidos/actualizar', { pedido: falso }, vend.c);
    chequear('mandar un pagoTemporal inventado no cambia nada', r.e === 200 && r.j.pedido.pagoTemporal.liberarEl > 1000 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    const fc = (await get('/api/pedidos', comp.c)).j.pedidos[0];
    const falso2 = JSON.parse(JSON.stringify(fc)); falso2.pagoTemporal.estado = 'confirmado'; falso2.pagoTemporal.liberarEl = 5;
    r = await post('/api/pedidos/actualizar', { pedido: falso2 }, comp.c);
    chequear('el comprador tampoco puede cambiar el estado del pago', r.e === 200 && r.j.pedido.pagoTemporal.liberarEl !== 5, r.t);

    console.log('\nLa vendedora ya puede trabajar el pedido');
    const ahoraPed = (await get('/api/pedidos', vend.c)).j.pedidos[0];
    const aceptado = JSON.parse(JSON.stringify(ahoraPed)); aceptado.aceptado = Date.now();
    r = await post('/api/pedidos/actualizar', { pedido: aceptado }, vend.c);
    chequear('acepta el pedido', r.e === 200 && r.j.pedido.aceptado > 0, r.t);
    const prep = JSON.parse(JSON.stringify(r.j.pedido)); prep.estado = 'preparando'; prep.historial.push({ estado: 'preparando', fecha: Date.now() });
    r = await post('/api/pedidos/actualizar', { pedido: prep }, vend.c);
    chequear('y pasa a preparando', r.e === 200 && r.j.pedido.estado === 'preparando', r.t);

    console.log('\nLiberación');
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pl = r.j.porLiberar.find(function (x) { return x.pedidoId === numero; });
    chequear('aparece en "por liberar" con la cuenta, total y fecha', pl && pl.cuenta === '0000003100012345678901' && pl.total === 2000 && pl.liberarEl > Date.now(), r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, vend.c);
    chequear('la vendedora no puede marcarse como pagada', r.e === 403, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, admin);
    chequear('admin lo marca como liberado', r.e === 200, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, admin);
    chequear('no se puede cerrar dos veces', r.e === 409, r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    chequear('sale de la lista', !r.j.porLiberar.some(function (x) { return x.pedidoId === numero; }), r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'otro.alias.nuevo' }, vend.c);
    chequear('ya no se puede cambiar la cuenta', r.e === 409, r.t);

    console.log('\nCompra con dos vendedores (un solo pago)');
    const vend2 = await reg('Vende Dos', 'vende2' + t + '@gmail.com'); await aprobar(vend2);
    await post('/api/publicaciones/guardar', { publicacion: { id: 'b' + t, nombre: 'Pollera', precio: 500, pais: 'UY', medios: [] } }, vend2.c);
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }, { id: 'b' + t, cantidad: 1, vendedorId: vend2.id }] }, comp.c);
    chequear('se crean 2 pedidos con el mismo total de pago (1500)', r.e === 200 && r.j.pedidos.length === 2 && r.j.pedidos.every(function (p) { return p.pagoTemporal.totalGrupo === 1500; }), r.t);
    const num2 = r.j.numeroPedido;
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: num2, foto: PNG }, comp.c);
    chequear('un solo comprobante cubre los dos', r.e === 200 && r.j.pedidos.length === 2 && r.j.pedidos.every(function (p) { return p.pagoTemporal.estado === 'verificando'; }), r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: num2, decision: 'confirmar' }, admin);
    chequear('se confirman los dos juntos', r.e === 200, r.t);
    r = await get('/api/pedidos', vend2.c);
    chequear('cada vendedora ve solo su pedido', r.j.pedidos.length === 1 && r.j.pedidos[0].vendedorNombre !== undefined, r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    chequear('quedan 2 por liberar', r.j.porLiberar.filter(function (x) { return x.numeroPedido === num2; }).length === 2, r.t);
    const idDev = r.j.porLiberar.find(function (x) { return x.numeroPedido === num2; }).pedidoId;
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idDev, accion: 'devuelto' }, admin);
    chequear('admin puede marcar una devolución al comprador', r.e === 200, r.t);

    console.log('\nLos comprobantes no se borran al editar publicaciones');
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }] }, vend2.c);
    const num3 = r.j.numeroPedido;
    await post('/api/pagos-temporal/comprobante', { numeroPedido: num3, foto: PNG }, vend2.c);
    const urlComp = (await post('/api/admin/pagos-temporal/lista', {}, admin)).j.pendientes.find(function (x) { return x.numeroPedido === num3; }).comprobante;
    await post('/api/publicaciones/guardar', { publicacion: { id: 'c' + t, nombre: 'Otra', precio: 10, pais: 'UY', medios: [] } }, vend2.c);
    r = await pedir('GET', urlComp);
    chequear('el comprobante sigue disponible después de guardar otra publicación', r.e === 200, r.e);

    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
