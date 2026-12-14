// Prueba del paso del tiempo en las devoluciones (corre sola, sin servidor):  node prueba-devoluciones-tiempo.js
// El flujo completo con el servidor está en prueba-devoluciones.js.
const fs = require('fs'), os = require('os'), path = require('path');
process.env.NIVAN_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'nivan-dev-'));
process.env.PAGO_TEMP_ALIAS = 'nivan.pagos';
const db = require('./db');
const dev = require('./devoluciones');
const pt = require('./pagos-temporal');
const H = 3600000;
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }

function pedido(id, ahora, reclamo, extra) {
    const datos = Object.assign({ id: id, numeroPedido: id, compradorId: 'comp1', vendedorId: 'vend1', pais: 'AR', total: 1000, estado: 'entregado', historial: [{ estado: 'entregado', fecha: ahora }], items: [] }, extra || {});
    if (reclamo) datos.reclamo = Object.assign({ tipo: 'devolucion', motivo: 'Llegó dañada o con fallas', comentario: '', fecha: ahora, estado: 'solicitado', respuesta: '', historial: [{ estado: 'solicitado', fecha: ahora }], creadoEn: ahora, venceEl: ahora + 48 * H }, reclamo);
    return { id: id, compradorId: 'comp1', vendedorId: 'vend1', pais: 'AR', datos: datos, creado: ahora, actualizado: ahora };
}
const avisosDe = async function (id) { return JSON.stringify(await db.notificacionesDe(id, 0, 100)); };

(async function () {
    await db.listo;
    await db.crearUsuario({ id: 'adm1', email: 'admin@x.com', nombre: 'Admin', creado: Date.now() }, 'admin');
    const ctx = {
        RUTAS: {}, db: db, error: function (res, e, m) { res.e = e; res.m = m; return res; }, responder: function (res, e, j) { res.e = e; res.j = j; return res; },
        seg: { limitar: function () { return 0; } }, usuarioDeSesion: async function () { return { id: 'comp1', email: 'c@x.com', pais: 'AR' }; },
        leerJSON: async function (req) { return req.cuerpo; }, avisarPush: function () {}, marcaAviso: function () { return Date.now(); }, almacenLleno: async function () { return false; },
        soloAdmin: async function () { return true; }, cabeceras: {}, adminEmails: ['admin@x.com']
    };
    dev.iniciar(ctx);
    pt.iniciar(ctx);
    const T0 = Date.now() - 100 * H;      // se arranca "hace 100 horas" para mover el reloj sin tocar el del sistema

    console.log('\nAntes de las 48 horas no pasa nada');
    await db.crearPedidos([pedido('NV-2026-100001', T0, {})]);
    let n = await dev.vencerSinRespuesta(T0 + 47 * H);
    chequear('a las 47 horas el reclamo sigue con el vendedor', n === 0 && (await db.pedidoPorId('NV-2026-100001')).datos.reclamo.estado === 'solicitado', n);

    console.log('\nPasadas las 48 horas sin respuesta, pasa a NIVAN');
    n = await dev.vencerSinRespuesta(T0 + 49 * H);
    let f = await db.pedidoPorId('NV-2026-100001'), r = f.datos.reclamo;
    chequear('a las 49 horas se pasa 1 reclamo a NIVAN', n === 1, n);
    chequear('queda "escalado" por falta de respuesta, con la cuenta de NIVAN y la fecha', r.estado === 'escalado' && r.motivoEscalado === 'sin_respuesta' && r.soporteId === 'adm1' && r.escaladoEn === T0 + 49 * H, r);
    chequear('el historial anota el paso a NIVAN', r.historial[r.historial.length - 1].estado === 'escalado', r.historial);
    chequear('el comprador recibe el aviso', (await avisosDe('comp1')).indexOf('Tu devolución pasó a NIVAN') >= 0);
    chequear('el vendedor recibe el aviso', (await avisosDe('vend1')).indexOf('pasó a NIVAN') >= 0 && /no respondiste/.test(await avisosDe('vend1')));
    chequear('NIVAN recibe el aviso para resolverlo', (await avisosDe('adm1')).indexOf('Devolución para resolver') >= 0);
    chequear('un segundo barrido no lo repite', (await dev.vencerSinRespuesta(T0 + 60 * H)) === 0);
    chequear('el aviso del administrador no se duplica', ((await avisosDe('adm1')).match(/Devolución para resolver/g) || []).length === 1);

    console.log('\nLo que el vendedor ya aceptó no vence');
    await db.crearPedidos([pedido('NV-2026-100002', T0, { estado: 'aprobado', soporteId: 'adm1' })]);
    await db.crearPedidos([pedido('NV-2026-100003', T0, { estado: 'cancelado', canceladoPor: 'comprador' })]);
    chequear('aprobado y cancelado quedan como estaban', (await dev.vencerSinRespuesta(T0 + 500 * H)) === 0 && (await db.pedidoPorId('NV-2026-100002')).datos.reclamo.estado === 'aprobado' && (await db.pedidoPorId('NV-2026-100003')).datos.reclamo.estado === 'cancelado');

    console.log('\nReclamos viejos sin fecha de vencimiento');
    const vieja = pedido('NV-2026-100004', T0, {}); delete vieja.datos.reclamo.venceEl; delete vieja.datos.reclamo.creadoEn;
    await db.crearPedidos([vieja]);
    chequear('vencen a las 48 horas de la fecha del pedido', (await dev.vencerSinRespuesta(T0 + 47 * H)) === 0 && (await dev.vencerSinRespuesta(T0 + 49 * H)) === 1);

    console.log('\nCuando el vendedor intenta responder tarde, se pasa a NIVAN en el momento');
    await db.crearPedidos([pedido('NV-2026-100005', Date.now() - 49 * H, {})]);
    const tarde = await db.pedidoPorId('NV-2026-100005');
    chequear('un reclamo ya vencido se escala sin esperar al barrido', (await dev.escalarSiVencido(tarde, Date.now())) === true && tarde.datos.reclamo.estado === 'escalado');
    const aTiempo = pedido('NV-2026-100006', Date.now() - 2 * H, {});
    chequear('uno que está a tiempo no se toca', (await dev.escalarSiVencido(aTiempo, Date.now())) === false && aTiempo.datos.reclamo.estado === 'solicitado');
    chequear('sin reclamo no hace nada', (await dev.escalarSiVencido(pedido('NV-2026-100007', Date.now()), Date.now())) === false);

    console.log('\nCambios que manda la app (normalizar)');
    const previo = pedido('NV-2026-100008', T0, {}).datos;
    const nuevo = JSON.parse(JSON.stringify(previo)); nuevo.reclamo.estado = 'rechazado'; nuevo.reclamo.respuesta = 'No'; nuevo.reclamo.venceEl = 1; nuevo.reclamo.soporteId = 'x';
    let hechos = await dev.normalizar(previo, nuevo, T0 + 5 * H);
    chequear('el rechazo del vendedor se convierte en "escalado" y se conserva su respuesta', nuevo.reclamo.estado === 'escalado' && nuevo.reclamo.motivoEscalado === 'rechazo' && nuevo.reclamo.respuesta === 'No' && hechos.indexOf('escalado') >= 0, nuevo.reclamo);
    chequear('lo que es del servidor no se pisa desde la app', nuevo.reclamo.venceEl === previo.reclamo.venceEl && nuevo.reclamo.soporteId === 'adm1', nuevo.reclamo);
    const sinReclamo = pedido('NV-2026-100009', T0).datos, conNuevo = JSON.parse(JSON.stringify(sinReclamo));
    conNuevo.reclamo = { tipo: 'devolucion', motivo: 'x', comentario: '', fecha: 1, estado: 'solicitado', respuesta: '', historial: [], venceEl: 5, soporteId: 'z', escaladoEn: 3 };
    hechos = await dev.normalizar(sinReclamo, conNuevo, T0 + 7 * H);
    chequear('al crearla, el servidor pone el plazo de 48 horas y borra lo que mande la app', conNuevo.reclamo.venceEl === T0 + 7 * H + 48 * H && !conNuevo.reclamo.soporteId && !conNuevo.reclamo.escaladoEn && hechos[0] === 'creado', conNuevo.reclamo);

    console.log('\nSin cuenta de NIVAN configurada igual pasa a revisión');
    ctx.adminEmails = [];
    await db.crearPedidos([pedido('NV-2026-100010', T0, {})]);
    chequear('se escala igual, sin cuenta de chat', (await dev.vencerSinRespuesta(T0 + 49 * H)) === 1 && (await db.pedidoPorId('NV-2026-100010')).datos.reclamo.soporteId === null);
    ctx.adminEmails = ['admin@x.com'];

    console.log('\nPagos: con un reclamo abierto no se avisa que hay que liberar');
    const L0 = Date.now();
    const pago = function (id, rec) {
        const f = pedido(id, L0 - 40 * 24 * H, rec, { estado: 'entregado', pagoTemporal: { estado: 'confirmado', totalGrupo: 1000, creado: L0 - 40 * 24 * H, liberarEl: L0 - H, cobro: { cuenta: 'vend.alias', cargado: L0 } } });
        return f;
    };
    await db.crearPedidos([pago('NV-2026-200001', { estado: 'escalado' }), pago('NV-2026-200002', { estado: 'cancelado' }), pago('NV-2026-200003', null)]);
    for (const id of ['NV-2026-200001', 'NV-2026-200002', 'NV-2026-200003']) await db.conjuntoAgregar('pagoTemp', 'porLiberar', id);
    chequear('solo avisa de los dos pagos sin reclamo abierto (cancelado y sin reclamo)', (await pt.avisarPagosListos(L0)) === 2);

    console.log(fallos ? '\n' + fallos + ' fallo(s)' : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
