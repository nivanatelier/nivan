// Prueba del vencimiento de pedidos sin pago (corre sola, sin servidor):  node prueba-vencimiento.js
const fs = require('fs'), os = require('os'), path = require('path');
process.env.NIVAN_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'nivan-venc-'));
process.env.PAGO_TEMP_ALIAS = 'nivan.pagos';
process.env.PAGO_TEMP_HORAS = '48';
const db = require('./db');
const pt = require('./pagos-temporal');
const H = 3600000;
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }

function fila(id, numero, ahora, extra) {
    const datos = { id: id, numeroPedido: numero, compradorId: 'comp1', vendedorId: 'vend1', pais: 'AR', total: 1000, estado: 'pendiente', historial: [{ estado: 'pendiente', fecha: ahora }], items: [] };
    const f = { id: id, compradorId: 'comp1', vendedorId: 'vend1', pais: 'AR', datos: datos, creado: ahora, actualizado: ahora };
    pt.preparar([f]);
    f.datos.pagoTemporal.creado = ahora; f.datos.pagoTemporal.venceEl = ahora + 48 * H;     // preparar usa el reloj real: acá se lo pisa para poder mover el tiempo
    if (extra) Object.assign(f.datos.pagoTemporal, extra);
    return f;
}

(async function () {
    await db.listo;
    const avisos = [];
    const RUTAS = {};
    pt.iniciar({
        RUTAS: RUTAS, db: db, error: function (res, e, m) { res.e = e; res.m = m; return res; }, responder: function (res, e, j) { res.e = e; res.j = j; return res; },
        seg: { limitar: function () { return 0; } }, usuarioDeSesion: async function () { return { id: 'comp1', email: 'c@x.com', pais: 'AR' }; },
        leerJSON: async function (req) { return req.cuerpo; }, avisarPush: function () {}, marcaAviso: function () { return Date.now(); }, almacenLleno: async function () { return false; },
        soloAdmin: async function () { return true; }, cabeceras: {}, adminEmails: ['admin@x.com']
    });
    const T0 = Date.now() - 100 * H;      // arrancamos "hace 100 horas" para poder mover el reloj sin tocar el sistema

    console.log('\nAntes del plazo no pasa nada');
    await db.crearPedidos([fila('NV-2026-111111', 'NV-2026-111111', T0)]);
    let n = await pt.vencerImpagos(T0 + 47 * H);
    chequear('a las 47 horas no se cancela nada', n === 0 && (await db.pedidoPorId('NV-2026-111111')).datos.estado === 'pendiente', n);

    console.log('\nPasado el plazo se cancela solo');
    n = await pt.vencerImpagos(T0 + 49 * H);
    let p = await db.pedidoPorId('NV-2026-111111');
    chequear('a las 49 horas se cancela 1 pedido', n === 1, n);
    chequear('el pedido queda cancelado con motivo automático', p.datos.estado === 'cancelado' && p.datos.cancelacion.automatica === true && /comprobante/.test(p.datos.cancelacion.motivo), p.datos);
    chequear('el pago queda "vencido" y el historial registra la cancelación', p.datos.pagoTemporal.estado === 'vencido' && p.datos.historial[p.datos.historial.length - 1].estado === 'cancelado', p.datos);
    chequear('el vendedor no lo ve', pt.vista(p, 'vend1') === null);
    chequear('el comprador sí lo ve, cancelado', pt.vista(p, 'comp1').estado === 'cancelado');
    chequear('un segundo barrido no lo toca de nuevo', (await pt.vencerImpagos(T0 + 60 * H)) === 0);
    const avs = await db.notificacionesDe('comp1', 0, 50).catch(function () { return null; });
    if (avs) chequear('el comprador recibió un aviso', JSON.stringify(avs).indexOf('Cancelamos tu pedido') >= 0, avs);

    console.log('\nCompra con varios vendedores: se cancelan todos juntos');
    const a = fila('NV-2026-222222-1', 'NV-2026-222222', T0), b = fila('NV-2026-222222-2', 'NV-2026-222222', T0);
    b.vendedorId = 'vend2'; b.datos.vendedorId = 'vend2';
    await db.crearPedidos([a, b]);
    n = await pt.vencerImpagos(T0 + 49 * H);
    chequear('se cancelan los 2 pedidos del grupo', n === 2 && (await db.pedidoPorId('NV-2026-222222-1')).datos.estado === 'cancelado' && (await db.pedidoPorId('NV-2026-222222-2')).datos.estado === 'cancelado', n);

    console.log('\nLos que ya mandaron comprobante o ya se confirmaron no vencen');
    await db.crearPedidos([fila('NV-2026-333333', 'NV-2026-333333', T0, { estado: 'verificando' })]);
    await db.crearPedidos([fila('NV-2026-444444', 'NV-2026-444444', T0, { estado: 'confirmado' })]);
    n = await pt.vencerImpagos(T0 + 500 * H);
    chequear('verificando y confirmado quedan como estaban', n === 0 && (await db.pedidoPorId('NV-2026-333333')).datos.estado === 'pendiente' && (await db.pedidoPorId('NV-2026-444444')).datos.estado === 'pendiente', n);

    console.log('\nComprobante rechazado: el plazo vuelve a empezar');
    await db.crearPedidos([fila('NV-2026-555555', 'NV-2026-555555', T0, { estado: 'rechazado', resueltoEn: T0 + 40 * H, venceEl: T0 + 88 * H })]);
    chequear('a las 60 horas (20 desde el rechazo) sigue vivo', (await pt.vencerImpagos(T0 + 60 * H)) === 0 && (await db.pedidoPorId('NV-2026-555555')).datos.estado === 'pendiente');
    chequear('a las 90 horas (50 desde el rechazo) se cancela', (await pt.vencerImpagos(T0 + 90 * H)) === 1 && (await db.pedidoPorId('NV-2026-555555')).datos.estado === 'cancelado');

    console.log('\nPedidos viejos sin "venceEl" también vencen');
    const vieja = fila('NV-2026-666666', 'NV-2026-666666', T0); delete vieja.datos.pagoTemporal.venceEl;
    await db.crearPedidos([vieja]);
    chequear('se calcula desde que se creó', (await pt.vencerImpagos(T0 + 49 * H)) === 1);

    console.log('\nSubir comprobante a un pedido vencido');
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    let res = {}; await RUTAS['POST /api/pagos-temporal/comprobante']({ cuerpo: { numeroPedido: 'NV-2026-111111', foto: PNG } }, res);
    chequear('responde 409 y no deja subirlo', res.e === 409 && /cancel/.test(res.m), res);

    console.log('\nSubir comprobante pasado el plazo, antes de que corra el barrido');
    const tarde = fila('NV-2026-777777', 'NV-2026-777777', Date.now() - 49 * H);
    await db.crearPedidos([tarde]);
    res = {}; await RUTAS['POST /api/pagos-temporal/comprobante']({ cuerpo: { numeroPedido: 'NV-2026-777777', foto: PNG } }, res);
    p = await db.pedidoPorId('NV-2026-777777');
    chequear('lo rechaza con 409 y cancela el pedido', res.e === 409 && p.datos.estado === 'cancelado' && p.datos.pagoTemporal.estado === 'vencido', res);

    console.log('\nSubir comprobante a tiempo sigue funcionando');
    await db.crearPedidos([fila('NV-2026-888888', 'NV-2026-888888', Date.now() - 2 * H)]);
    res = {}; await RUTAS['POST /api/pagos-temporal/comprobante']({ cuerpo: { numeroPedido: 'NV-2026-888888', foto: PNG } }, res);
    p = await db.pedidoPorId('NV-2026-888888');
    chequear('queda "verificando" y el pedido sigue pendiente', res.e === 200 && p.datos.pagoTemporal.estado === 'verificando' && p.datos.estado === 'pendiente', res);
    chequear('un barrido posterior ya no lo vence', (await pt.vencerImpagos(Date.now() + 500 * H)) === 0 || (await db.pedidoPorId('NV-2026-888888')).datos.estado === 'pendiente');


    console.log('\nAviso a administración: pagos listos para liberar');
    await db.crearUsuario({ id: 'adm1', email: 'admin@x.com', nombre: 'Admin', creado: Date.now() }, 'admin');
    const L0 = Date.now();
    const lista = function (id, extra) { const f = fila(id, id, L0 - 40 * 24 * H, Object.assign({ estado: 'confirmado', liberarEl: L0 - H }, extra)); f.datos.estado = 'preparando'; return f; };
    await db.crearPedidos([lista('NV-2026-901001'), lista('NV-2026-901002', { cobro: { cuenta: 'mi.alias.uy', cargado: L0 } }), lista('NV-2026-901003', { liberarEl: L0 + 5 * H })]);
    for (const id of ['NV-2026-901001', 'NV-2026-901002', 'NV-2026-901003']) await db.conjuntoAgregar('pagoTemp', 'porLiberar', id);
    n = await pt.avisarPagosListos(L0);
    chequear('avisa de 2 pagos listos (el tercero todavía no llegó a su fecha)', n === 2, n);
    let avsAdm = JSON.stringify(await db.notificacionesDe('adm1', 0, 50));
    chequear('el administrador recibe el resumen y se avisa que a uno le falta la cuenta', avsAdm.indexOf('Pagos listos para liberar') >= 0 && /2 pagos listos/.test(avsAdm) && /A 1 todav/.test(avsAdm), avsAdm);
    chequear('un segundo barrido enseguida no repite el aviso', (await pt.avisarPagosListos(L0 + 2 * H)) === 0);
    chequear('pasado un día, si siguen pendientes, se recuerda', (await pt.avisarPagosListos(L0 + 25 * H)) === 3);
    await db.guardarPedido(Object.assign(await db.pedidoPorId('NV-2026-901001'), { datos: Object.assign({}, (await db.pedidoPorId('NV-2026-901001')).datos, { pagoTemporal: Object.assign({}, (await db.pedidoPorId('NV-2026-901001')).datos.pagoTemporal, { liberado: true }) }), actualizado: Date.now() }));
    chequear('un pago ya liberado no se vuelve a avisar', (await pt.avisarPagosListos(L0 + 60 * H)) === 2);
    await db.crearPedidos([(function () { const f = lista('NV-2026-902001'); f.datos.estado = 'cancelado'; return f; })()]);
    await db.conjuntoAgregar('pagoTemp', 'porLiberar', 'NV-2026-902001');
    chequear('un pedido cancelado (para devolver) no cuenta como listo para liberar', (await pt.avisarPagosListos(L0 + 120 * H)) === 2);


    console.log('\nComisión del 15% al liberar al vendedor');
    const ar = lista('NV-2026-903001', { cobro: { cuenta: 'vendedor.ar', cargado: L0 } }); ar.datos.total = 10000; ar.datos.pais = 'AR'; ar.pais = 'AR';
    const uy = lista('NV-2026-903002', { cobro: { cuenta: 'vendedor.uy', cargado: L0 } }); uy.datos.total = 1234.5; uy.datos.pais = 'UY'; uy.pais = 'UY';
    await db.crearPedidos([ar, uy]);
    for (const id of ['NV-2026-903001', 'NV-2026-903002']) await db.conjuntoAgregar('pagoTemp', 'porLiberar', id);
    let rl = {}; await RUTAS['POST /api/admin/pagos-temporal/lista']({ cuerpo: {} }, rl);
    const fa = rl.j.porLiberar.find(function (x) { return x.pedidoId === 'NV-2026-903001'; }), fu = rl.j.porLiberar.find(function (x) { return x.pedidoId === 'NV-2026-903002'; });
    chequear('Argentina: $10.000 → comisión $1.500 y se transfieren $8.500', fa && fa.comision === 1500 && fa.neto === 8500 && fa.comisionPorcentaje === 15, fa);
    chequear('Uruguay: $U 1.234,50 → comisión 185,18 y se transfieren 1.049,32', fu && fu.comision === 185.18 && fu.neto === 1049.32 && fu.comisionPorcentaje === 15, fu);
    let rc = {}; await RUTAS['POST /api/admin/pagos-temporal/cerrar']({ cuerpo: { pedidoId: 'NV-2026-903001', accion: 'liberado' } }, rc);
    const cerrado = await db.pedidoPorId('NV-2026-903001');
    chequear('al liberar queda anotado cuánto se transfirió y cuánta fue la comisión', rc.e !== 409 && cerrado.datos.pagoTemporal.liberadoMonto === 8500 && cerrado.datos.pagoTemporal.comisionMonto === 1500, cerrado.datos.pagoTemporal);
    const avsVend = JSON.stringify(await db.notificacionesDe('vend1', 0, 80));
    chequear('el vendedor recibe el aviso con el monto neto y la comisión', avsVend.indexOf('Te transferimos $ 8.500') >= 0 && avsVend.indexOf('15%') >= 0, avsVend.slice(0, 400));


    console.log('\nQué ve cada uno del pago liberado');
    const cb = JSON.stringify(pt.vista(cerrado, 'comp1')), vd = JSON.stringify(pt.vista(cerrado, 'vend1'));
    chequear('el comprador no recibe la comisión ni el monto transferido', !/comisionMonto|liberadoMonto|comision/i.test(cb) && cb.indexOf('liberado') >= 0, cb.slice(0, 300));
    chequear('el comprador tampoco recibe la cuenta del vendedor ni el control interno de avisos', !/cobro|avisadoAdmin/.test(cb), cb.slice(0, 300));
    chequear('el vendedor sí ve cuánto se le transfirió y la comisión', /"liberadoMonto":8500/.test(vd) && /"comisionMonto":1500/.test(vd) && !/avisadoAdmin/.test(vd), vd.slice(0, 300));
    chequear('el vendedor ve también el porcentaje y el neto', /"comisionPorcentaje":15/.test(vd) && /"netoMonto":8500/.test(vd), vd.slice(0, 400));
    chequear('el comprador no recibe porcentaje ni neto', !/comisionPorcentaje|netoMonto/.test(cb), cb.slice(0, 300));
    const sinLiberar = await db.pedidoPorId('NV-2026-903002');
    const vSin = pt.vista(sinLiberar, 'vend1').pagoTemporal, cSin = JSON.stringify(pt.vista(sinLiberar, 'comp1'));
    chequear('antes de liberar, el vendedor ya ve cuánto va a recibir y la comisión (Uruguay)', vSin.comisionMonto === 185.18 && vSin.netoMonto === 1049.32 && vSin.comisionPorcentaje === 15, vSin);
    chequear('antes de liberar, el comprador no ve nada de eso', !/comision|netoMonto/i.test(cSin), cSin.slice(0, 300));
    chequear('el aviso al vendedor explica el motivo de la comisión', avsVend.indexOf('que es lo que NIVAN cobra por cada venta') >= 0, avsVend.slice(0, 500));

    console.log('\nSi el pedido vence sin pago, el stock vuelve a la publicación');
    const stockMod = require('./stock');
    await db.guardarPublicacion({ id: 'pubStock1', vendedorId: 'vend1', pais: 'AR', activo: true, datos: { id: 'pubStock1', nombre: 'Prenda', stock: 5 }, creada: T0, actualizada: T0 });
    const itemsStock = [{ id: 'pubStock1', cantidad: 2 }];
    chequear('se descuentan 2 al comprar (quedan 3)', (await stockMod.reservar(db, itemsStock)).ok && (await db.publicacionPorId('pubStock1')).datos.stock === 3);
    const fs1 = fila('NV-2026-919191', 'NV-2026-919191', T0); fs1.datos.items = itemsStock;
    await db.crearPedidos([fs1]);
    chequear('antes del plazo el stock sigue descontado', (await pt.vencerImpagos(T0 + 10 * H)) === 0 && (await db.publicacionPorId('pubStock1')).datos.stock === 3);
    chequear('al vencer vuelve a 5', (await pt.vencerImpagos(T0 + 49 * H)) === 1 && (await db.publicacionPorId('pubStock1')).datos.stock === 5);
    chequear('un segundo barrido no lo devuelve dos veces', (await pt.vencerImpagos(T0 + 80 * H)) === 0 && (await db.publicacionPorId('pubStock1')).datos.stock === 5);

    console.log(fallos ? '\n✘ ' + fallos + ' fallo(s)' : '\n✔ Todo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
