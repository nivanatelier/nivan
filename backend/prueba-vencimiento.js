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
        soloAdmin: async function () { return true; }, cabeceras: {}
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

    console.log(fallos ? '\n✘ ' + fallos + ' fallo(s)' : '\n✔ Todo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
