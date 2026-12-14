// DEVOLUCIONES: plazo para que el vendedor resuelva y paso a NIVAN cuando no lo hace.
//
// Cómo funciona:
//   1. El comprador pide la devolución (o el reembolso) de un pedido entregado y la app lo manda directo al chat con el vendedor.
//      El servidor anota hasta cuándo tiene el vendedor para resolverlo: 48 horas por defecto (DEVOLUCION_HORAS).
//   2. Si el vendedor la acepta, el reclamo queda "aprobado" y NIVAN se suma para coordinar: los dos reciben el aviso y un
//      botón para hablar con NIVAN. Si la rechaza, o pasan las 48 horas sin respuesta, el reclamo pasa a "escalado".
//   3. Lo escalado lo resuelve NIVAN desde admin-reclamos.html: puede aprobar la devolución o cancelarla si ve que es injusta
//      para el vendedor. NIVAN puede cancelar un reclamo en cualquier momento mientras siga abierto.
//   4. El comprador puede cancelar su propia devolución mientras siga abierta.
//
// Estados de pedido.reclamo.estado: solicitado, aprobado, escalado, rechazado (ya no se usa: el rechazo escala), cancelado, completado.
// Los campos que escribe solo el servidor son CLAVES_SERVIDOR: la app no los puede cambiar.
'use strict';

const crypto = require('crypto');

const HORAS_RESPUESTA = Math.max(1, Math.min(168, Math.floor(Number(process.env.DEVOLUCION_HORAS)) || 48));
const CADA_BARRIDO = 10 * 60 * 1000;
const ABIERTOS = ['solicitado', 'aprobado', 'escalado'];
const CLAVES_SERVIDOR = ['creadoEn', 'venceEl', 'escaladoEn', 'motivoEscalado', 'soporteId', 'resueltoPor', 'resolucion', 'canceladoPor'];

let ctx = null;

function txt(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function abierto(r) { return !!r && typeof r === 'object' && ABIERTOS.indexOf(r.estado) >= 0; }
function venceEl(r) { return Number(r.venceEl) > 0 ? Number(r.venceEl) : (Number(r.fecha) || 0) + HORAS_RESPUESTA * 3600000; }
function numeroDe(d) { return d.numeroPedido || d.id; }

// La cuenta de NIVAN con la que hablan comprador y vendedor: la primera cuenta de ADMIN_EMAILS que existe en la base.
async function idsAdmins() {
    const ids = [];
    for (const email of (ctx.adminEmails || [])) {
        const u = await ctx.db.usuarioPorEmail(email);
        if (u && ids.indexOf(u.id) < 0) ids.push(u.id);
    }
    return ids;
}
async function soporteId() { return (await idsAdmins())[0] || null; }

async function avisar(para, de, datos) {
    const id = 'dv' + crypto.randomBytes(8).toString('hex');
    const base = { icono: '↩️', texto: '', productoId: null, pedidoId: null, chatId: null, usuarioId: null, cuponCodigo: null, ambito: null, cuenta: null, pais: null, fecha: Date.now() };
    await ctx.db.guardarNotificacion({ para: para, id: id, de: de, dedupe: null, datos: Object.assign(base, datos), recibida: ctx.marcaAviso() });
    ctx.avisarPush(para, datos.titulo, datos.texto, (datos.tipo || 'reclamo') + ':' + (datos.pedidoId || ''));
}
async function avisarAdmins(datos) {
    for (const a of await idsAdmins()) await avisar(a, a, Object.assign({ tipo: 'reclamoAdmin', ambito: 'personal' }, datos));
}
// A comprador y vendedor, cada uno con su texto.
async function avisarPartes(f, paraComprador, paraVendedor) {
    if (f.compradorId && paraComprador) await avisar(f.compradorId, f.vendedorId || f.compradorId, Object.assign({ tipo: 'reclamo', ambito: 'personal', pedidoId: f.id }, paraComprador));
    if (f.vendedorId && paraVendedor) await avisar(f.vendedorId, f.compradorId || f.vendedorId, Object.assign({ tipo: 'reclamo', ambito: 'tienda', pedidoId: f.id }, paraVendedor));
}

async function guardar(f) { f.actualizado = Date.now(); await ctx.db.guardarPedido(f); }

// ---- Pasar el reclamo a NIVAN ----

async function escalar(f, motivo, ahora) {
    const r = f.datos.reclamo;
    r.estado = 'escalado';
    r.escaladoEn = ahora;
    r.motivoEscalado = motivo;                       // 'sin_respuesta' | 'rechazo'
    r.soporteId = r.soporteId || await soporteId();
    r.historial = (Array.isArray(r.historial) ? r.historial : []).concat([{ estado: 'escalado', fecha: ahora }]);
}
async function avisarEscalado(f, motivo) {
    const n = numeroDe(f.datos), sinRespuesta = motivo === 'sin_respuesta';
    await avisarPartes(f,
        { icono: '↩️', titulo: 'Tu devolución pasó a NIVAN', texto: 'Pedido ' + n + ': ' + (sinRespuesta ? 'el vendedor no respondió en ' + HORAS_RESPUESTA + ' horas' : 'el vendedor no aceptó la devolución') + '. Lo revisamos nosotros y te escribimos por el chat.' },
        { icono: '↩️', titulo: 'Un reclamo pasó a NIVAN', texto: 'Pedido ' + n + ': ' + (sinRespuesta ? 'no respondiste dentro de las ' + HORAS_RESPUESTA + ' horas' : 'no aceptaste la devolución') + '. Lo revisamos nosotros y te escribimos por el chat.' });
    await avisarAdmins({ icono: '⚖️', titulo: 'Devolución para resolver', texto: 'Pedido ' + n + ': ' + (sinRespuesta ? 'el vendedor no respondió a tiempo' : 'el vendedor no aceptó la devolución') + '. Revisalo en el panel de devoluciones.', pedidoId: f.id });
}

// Si el vendedor se pasó del plazo, el reclamo se escala ahora mismo (sin esperar al barrido). Devuelve true si lo escaló.
async function escalarSiVencido(f, ahora) {
    ahora = ahora || Date.now();
    const r = f && f.datos && f.datos.reclamo;
    if (!r || r.estado !== 'solicitado' || venceEl(r) > ahora) return false;
    await escalar(f, 'sin_respuesta', ahora);
    await guardar(f);
    await avisarEscalado(f, 'sin_respuesta');
    console.log('[devoluciones] escalado por falta de respuesta: ' + numeroDe(f.datos));
    return true;
}

let barriendo = false;
async function vencerSinRespuesta(ahora) {
    if (barriendo) return 0;
    barriendo = true;
    try {
        ahora = ahora || Date.now();
        let total = 0;
        for (const f0 of await ctx.db.pedidosConReclamo(['solicitado'])) {
            const f = await ctx.db.pedidoPorId(f0.id);      // se vuelve a leer: si el vendedor respondió en el medio, ya no vence
            if (await escalarSiVencido(f, ahora)) total++;
        }
        return total;
    } finally { barriendo = false; }
}

// ---- Cambios que manda la app ----

// Se llama cuando el servidor ya comprobó que el cambio está permitido. Deja el reclamo como corresponde:
// pone las fechas y los datos que solo escribe el servidor y pasa a NIVAN lo que el vendedor rechaza.
// Devuelve los hechos para avisar después de guardar.
async function normalizar(prevDatos, nuevoDatos, ahora) {
    const r0 = prevDatos.reclamo, r1 = nuevoDatos.reclamo;
    const hechos = [];
    if (!r1 || typeof r1 !== 'object') return hechos;
    if (!r0) {                                      // el comprador acaba de pedir la devolución
        CLAVES_SERVIDOR.forEach(function (k) { delete r1[k]; });
        r1.creadoEn = ahora;
        r1.venceEl = ahora + HORAS_RESPUESTA * 3600000;
        r1.estado = 'solicitado';
        r1.historial = [{ estado: 'solicitado', fecha: ahora }];
        hechos.push('creado');
        return hechos;
    }
    CLAVES_SERVIDOR.forEach(function (k) { if (r0[k] === undefined) delete r1[k]; else r1[k] = r0[k]; });
    if (r0.estado === 'solicitado' && r1.estado === 'rechazado') {            // sin solución: pasa a NIVAN
        await escalar({ datos: nuevoDatos }, 'rechazo', ahora);
        hechos.push('escalado');
    } else if (r0.estado === 'solicitado' && r1.estado === 'aprobado') {      // el vendedor acepta: NIVAN se suma
        r1.soporteId = await soporteId();
        hechos.push('aprobado');
    } else if (r0.estado !== 'cancelado' && r1.estado === 'cancelado') {      // la cancela el comprador
        r1.canceladoPor = 'comprador';
        hechos.push('cancelado');
    }
    return hechos;
}

async function despuesDeGuardar(f, hechos) {
    const n = numeroDe(f.datos);
    if (hechos.indexOf('escalado') >= 0) await avisarEscalado(f, 'rechazo');
    if (hechos.indexOf('aprobado') >= 0) {
        await avisarPartes(f,
            { icono: '🤝', titulo: 'NIVAN se suma a tu devolución', texto: 'Pedido ' + n + ': el vendedor aceptó la devolución. NIVAN participa para coordinar el envío de la prenda y el reembolso: escribinos desde el pedido.' },
            { icono: '🤝', titulo: 'NIVAN se suma a la devolución', texto: 'Pedido ' + n + ': aceptaste la devolución. NIVAN participa para coordinar el envío de la prenda y el reembolso: escribinos desde el pedido.' });
        await avisarAdmins({ icono: '🤝', titulo: 'Devolución acordada', texto: 'Pedido ' + n + ': el vendedor aceptó la devolución. Coordiná con las dos partes por el chat.', pedidoId: f.id });
    }
}

// ---- Panel de NIVAN ----

function resumenItems(d) {
    return (Array.isArray(d.items) ? d.items : []).slice(0, 10).map(function (it) { return (Number(it.cantidad) > 1 ? it.cantidad + ' × ' : '') + txt(it.nombre, 80); });
}

async function casoParaPanel(f) {
    const d = f.datos, r = d.reclamo, pt = d.pagoTemporal || null;
    const comprador = f.compradorId ? await ctx.db.usuarioPorId(f.compradorId) : null;
    return {
        pedidoId: f.id, numeroPedido: numeroDe(d), pais: d.pais, total: d.total, items: resumenItems(d), estadoPedido: d.estado,
        tipo: txt(r.tipo, 20), estado: txt(r.estado, 20), motivo: txt(r.motivo, 80), comentario: txt(r.comentario, 400), respuestaVendedor: txt(r.respuesta, 200),
        creadoEn: Number(r.creadoEn || r.fecha) || 0, venceEl: venceEl(r), escaladoEn: Number(r.escaladoEn) || 0, motivoEscalado: txt(r.motivoEscalado, 20),
        comprador: { id: f.compradorId, nombre: txt(d.compradorNombre, 80), email: txt((comprador && comprador.email) || d.compradorEmail, 120), telefono: txt(d.compradorTelefono, 40) },
        vendedor: { id: f.vendedorId, nombre: txt(d.vendedorNombre, 80) },
        pago: pt ? { estado: txt(pt.estado, 20), liberado: !!pt.liberado, devuelto: !!pt.devuelto } : null
    };
}

function iniciar(contexto) {
    ctx = contexto;
    const RUTAS = ctx.RUTAS, db = ctx.db, error = ctx.error, responder = ctx.responder;

    // Cada tanto se pasan a NIVAN los reclamos que el vendedor no resolvió. Un error acá no tiene que tirar el servidor.
    const barrer = function () { vencerSinRespuesta().catch(function (e) { console.error('[devoluciones] error al escalar reclamos:', e && e.message); }); };
    setTimeout(barrer, 45 * 1000).unref();
    setInterval(barrer, CADA_BARRIDO).unref();

    RUTAS['POST /api/admin/reclamos/lista'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const casos = [];
        for (const f of await db.pedidosConReclamo(ABIERTOS)) casos.push(await casoParaPanel(f));
        // Primero lo que espera a NIVAN (el más antiguo arriba) y después lo que todavía está con el vendedor.
        casos.sort(function (a, b) {
            if ((a.estado === 'escalado') !== (b.estado === 'escalado')) return a.estado === 'escalado' ? -1 : 1;
            return (a.escaladoEn || a.creadoEn) - (b.escaladoEn || b.creadoEn);
        });
        responder(res, 200, { ok: true, horasRespuesta: HORAS_RESPUESTA, casos: casos });
    };

    RUTAS['POST /api/admin/reclamos/resolver'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const b = await ctx.leerJSON(req, 10 * 1024);
        const accion = b.accion === 'aprobar' ? 'aprobar' : b.accion === 'cancelar' ? 'cancelar' : '';
        const mensaje = txt(b.mensaje, 300);
        const f = await db.pedidoPorId(txt(b.pedidoId, 60));
        const r = f && f.datos.reclamo;
        if (!accion) return error(res, 400, 'Acción inválida.');
        if (!abierto(r)) return error(res, 404, 'Ese reclamo no existe o ya está cerrado.');
        if (accion === 'cancelar' && mensaje.length < 5) return error(res, 400, 'Escribí el motivo: se lo mostramos al comprador y al vendedor.');
        if (accion === 'aprobar' && r.estado === 'aprobado') return error(res, 409, 'Esa devolución ya está aprobada.');
        const ahora = Date.now(), n = numeroDe(f.datos);
        r.estado = accion === 'aprobar' ? 'aprobado' : 'cancelado';
        r.resueltoPor = 'nivan';
        r.resolucion = mensaje;
        if (accion === 'cancelar') r.canceladoPor = 'nivan';
        else r.soporteId = r.soporteId || await soporteId();
        r.historial = (Array.isArray(r.historial) ? r.historial : []).concat([{ estado: r.estado, fecha: ahora }]);
        await guardar(f);
        const extra = mensaje ? ' ' + mensaje : '';
        if (accion === 'aprobar') {
            await avisarPartes(f,
                { icono: '✅', titulo: 'NIVAN aprobó tu devolución', texto: 'Pedido ' + n + ': revisamos el caso y aprobamos la devolución. Te escribimos por el chat para coordinar el envío de la prenda y el reembolso.' + extra },
                { icono: '↩️', titulo: 'NIVAN aprobó una devolución', texto: 'Pedido ' + n + ': revisamos el caso y aprobamos la devolución. Te escribimos por el chat para coordinar.' + extra });
        } else {
            await avisarPartes(f,
                { icono: '🚫', titulo: 'NIVAN canceló tu devolución', texto: 'Pedido ' + n + ': revisamos el caso y la devolución no corresponde.' + extra },
                { icono: '✅', titulo: 'NIVAN canceló la devolución', texto: 'Pedido ' + n + ': revisamos el caso y cancelamos la devolución.' + extra });
        }
        responder(res, 200, { ok: true, estado: r.estado });
    };
}

module.exports = {
    iniciar: iniciar, normalizar: normalizar, despuesDeGuardar: despuesDeGuardar, escalarSiVencido: escalarSiVencido, vencerSinRespuesta: vencerSinRespuesta,
    abierto: abierto, venceEl: venceEl, HORAS_RESPUESTA: HORAS_RESPUESTA, ABIERTOS: ABIERTOS, CLAVES_SERVIDOR: CLAVES_SERVIDOR
};
