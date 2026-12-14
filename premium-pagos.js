// ==============================
// NIVAN · COBRO DE PLANES PREMIUM (el servidor es quien cobra y quien activa el plan)
// ==============================
// Antes el celular activaba el plan solo ("cobrarPremiumNivan" devolvía siempre true). Ahora:
//   1. El vendedor elige plan → el servidor calcula el monto (nunca confía en el que diga el celular) y crea un pago "esperando".
//   2. Transfiere a la cuenta de NIVAN de su país (la misma de pagos-temporal.js), toca "Ya pagué" y sube el comprobante → "verificando".
//   3. Una persona de NIVAN lo confirma o rechaza en /admin-pagos.html (sección "Planes premium"). Al confirmar el monto que llegó,
//      el servidor activa el plan. El celular lo recibe al sincronizar (GET /api/premium/estado).
//   4. Sin comprobante en HORAS_VENCIMIENTO horas, el pago se marca "vencido" y no activa nada.
// Sin alias configurado para el país (PAGO_TEMP_ALIAS / PAGO_TEMP_ALIAS_UY) NO se puede contratar: nunca se regala un plan.
//
// Tipos de pago: "contratar" (no hay plan vigente), "renovar" (suma tiempo al vigente) y "mejorar" (paga solo la diferencia).
// Los precios están acá y en js/19-herramientas-premium.js (PLANES_PREMIUM_NIVAN): si cambian, cambiarlos en los dos lados.
//
// Datos (tabla "conjuntos", en archivo o en Postgres):
//   premiumPago / clave "<usuarioId>|<pagoId>" → valor = JSON del pago   (se borra solo al eliminar la cuenta)
//   premiumSub  / clave "<usuarioId>"          → valor = JSON de la suscripción {plan, periodo, inicio, vence, pais, pagado}
// Esta parte (cobro por transferencia) es la TEMPORAL: al conectar una pasarela real se reemplaza solicitar/comprobante/resolver
// y se deja igual la suscripción (activarSuscripcion). Buscar "PAGOS-TEMPORAL" en server.js para ver los ganchos.
const crypto = require('crypto');

const COL_PAGO = 'premiumPago';
const COL_SUB = 'premiumSub';
const COL_COMP = 'pagoTempComp';                 // los comprobantes son privados: misma colección que los de pagos-temporal.js
const DESCUENTO_ANUAL = 0.2;
const PLANES = {
    vidriera:   { nivel: 1, precio: { AR: 9900,  UY: 290 } },
    vidriera3d: { nivel: 2, precio: { AR: 19900, UY: 580 } },
    destacada:  { nivel: 3, precio: { AR: 34900, UY: 990 } }
};
const REGEX_FOTO = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+\/=]+)$/;
const REGEX_ID = /^[a-f0-9]{16}$/;
const MAX_FOTO = 5 * 1024 * 1024;

let ctx = null, pagosTemp = null;

function paisDe(v) { return v === 'UY' ? 'UY' : 'AR'; }
// El país con el que se muestra y se cobra el plan es el que la persona eligió en la app; si no lo manda, el de su cuenta.
function paisPedido(u, valor) { const v = String(valor || '').toUpperCase(); return v === 'UY' || v === 'AR' ? v : paisDe(u.pais); }
// Las cuentas de NIVAN (ADMIN_EMAILS) son las dueñas: tienen el plan más completo gratis, en Uruguay y en Argentina, sin vencimiento y sin pagar nunca.
function esDueno(u) { return !!u && !!ctx && (ctx.adminEmails || []).indexOf(String(u.email || '').toLowerCase()) >= 0; }
function subDueno(pais) {
    return { plan: 'destacada', periodo: 'anual', inicio: Date.UTC(2026, 0, 1), vence: Date.UTC(2099, 11, 31), pais: paisDe(pais), pagado: 0, dueno: true };
}
function txt(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function montoTxt(pais, n) { return (paisDe(pais) === 'UY' ? '$U ' : '$ ') + Number(n || 0).toLocaleString(paisDe(pais) === 'UY' ? 'es-UY' : 'es-AR'); }

// ---- Precios (siempre calculados acá) ----
function precioPeriodo(planId, periodo, pais) {
    const p = PLANES[planId];
    if (!p) return null;
    const mensual = p.precio[paisDe(pais)];
    return periodo === 'anual' ? Math.round(mensual * 12 * (1 - DESCUENTO_ANUAL) / 10) * 10 : mensual;
}
function meses(periodo) { return periodo === 'anual' ? 12 : 1; }
// Suma meses de calendario conservando día y hora (si el mes no tiene ese día, usa el último).
function sumarMeses(ts, n) {
    const f = new Date(ts), dia = f.getUTCDate();
    f.setUTCDate(1);
    f.setUTCMonth(f.getUTCMonth() + n);
    const ultimo = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
    f.setUTCDate(Math.min(dia, ultimo));
    return f.getTime();
}

// ---- Almacén ----
function leerJSON(valor) { try { const o = JSON.parse(valor); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }
async function pagosDe(usuarioId) {
    const filas = await ctx.db.conjuntoLeer(COL_PAGO);
    const out = [];
    filas.forEach(function (f) {
        if (f.clave.indexOf(usuarioId + '|') !== 0) return;
        const o = leerJSON(f.valor);
        if (o) out.push({ pago: o, valor: f.valor, clave: f.clave });
    });
    return out;
}
async function todosLosPagos() {
    const out = [];
    (await ctx.db.conjuntoLeer(COL_PAGO)).forEach(function (f) { const o = leerJSON(f.valor); if (o) out.push({ pago: o, valor: f.valor, clave: f.clave }); });
    return out;
}
async function guardarPago(pago, valorViejo) {
    const clave = pago.usuarioId + '|' + pago.id;
    if (valorViejo) await ctx.db.conjuntoQuitar(COL_PAGO, clave, valorViejo);
    await ctx.db.conjuntoAgregar(COL_PAGO, clave, JSON.stringify(pago));
}
async function buscarPago(pagoId) {
    return (await todosLosPagos()).find(function (x) { return x.pago.id === pagoId; }) || null;
}
async function leerSub(usuarioId) {
    const f = (await ctx.db.conjuntoLeer(COL_SUB)).find(function (x) { return x.clave === usuarioId; });
    const o = f ? leerJSON(f.valor) : null;
    return o ? { sub: o, valor: f.valor } : null;
}
// Suscripción vigente (o null si no tiene o ya venció).
async function subVigente(usuarioId) {
    const r = await leerSub(usuarioId);
    return r && Number(r.sub.vence) > Date.now() && PLANES[r.sub.plan] ? r.sub : null;
}
async function guardarSub(usuarioId, sub) {
    const vieja = await leerSub(usuarioId);
    if (vieja) await ctx.db.conjuntoQuitar(COL_SUB, usuarioId, vieja.valor);
    if (sub) await ctx.db.conjuntoAgregar(COL_SUB, usuarioId, JSON.stringify(sub));
}

// ---- Reglas de cada tipo de pago ----
// Devuelve { monto } o { error }. Se usa al pedir el pago y otra vez al confirmarlo (por si cambió algo en el medio).
function evaluar(tipo, planId, periodo, sub, pais) {
    if (!PLANES[planId]) return { error: 'Plan inválido.' };
    if (tipo === 'contratar') {
        if (sub) return { error: 'Ya tenés un plan vigente. Podés renovarlo o mejorarlo.' };
        return { monto: precioPeriodo(planId, periodo, pais) };
    }
    if (!sub) return { error: 'No tenés un plan vigente.' };
    if (tipo === 'renovar') return { monto: precioPeriodo(sub.plan, periodo, pais), planId: sub.plan };
    if (tipo === 'mejorar') {
        if (PLANES[planId].nivel <= PLANES[sub.plan].nivel) return { error: 'Ese plan no es mejor que el tuyo.' };
        const per = sub.periodo === 'anual' ? 'anual' : 'mensual';
        return { monto: precioPeriodo(planId, per, pais) - precioPeriodo(sub.plan, per, pais), periodo: per };
    }
    return { error: 'Tipo de pago inválido.' };
}

// Aplica un pago confirmado a la suscripción del usuario.
async function activarSuscripcion(pago, ahora) {
    const sub = await subVigente(pago.usuarioId);
    const ev = evaluar(pago.tipo, pago.plan, pago.periodo, sub, pago.pais);
    if (ev.error) return ev;
    let nueva;
    if (pago.tipo === 'contratar') {
        nueva = { plan: pago.plan, periodo: pago.periodo, inicio: ahora, vence: sumarMeses(ahora, meses(pago.periodo)), pais: paisDe(pago.pais), pagado: pago.monto };
    } else if (pago.tipo === 'renovar') {
        nueva = Object.assign({}, sub, { vence: sumarMeses(sub.vence, meses(pago.periodo)), pagado: (Number(sub.pagado) || 0) + pago.monto });
        if (pago.periodo === 'anual') nueva.periodo = 'anual';
    } else {
        nueva = Object.assign({}, sub, { plan: pago.plan, pagado: (Number(sub.pagado) || 0) + pago.monto });
    }
    await guardarSub(pago.usuarioId, nueva);
    return { sub: nueva };
}

// ---- Vencimiento de pagos sin comprobante ----
function sinPagar(p) { return p.estado === 'esperando' || p.estado === 'rechazado'; }
async function vencer(ahora) {
    ahora = ahora || Date.now();
    let n = 0;
    for (const x of await todosLosPagos()) {
        if (sinPagar(x.pago) && Number(x.pago.venceEl) <= ahora) {
            await guardarPago(Object.assign({}, x.pago, { estado: 'vencido', vencidoEn: ahora }), x.valor);
            n++;
        }
    }
    return n;
}

// ---- Lo que ve el celular ----
function vistaPago(p) {
    return { id: p.id, tipo: p.tipo, plan: p.plan, periodo: p.periodo, monto: p.monto, pais: p.pais, estado: p.estado, creado: p.creado, venceEl: p.venceEl, comprobanteEn: p.comprobanteEn || null, motivo: p.motivo || '' };
}
function vistaSub(s) { return s ? { plan: s.plan, periodo: s.periodo, inicio: s.inicio, vence: s.vence, pais: s.pais, pagado: s.pagado, dueno: s.dueno === true } : null; }

// ids de los comprobantes de un usuario (para que la limpieza de fotos de server.js no los borre)
async function mediosDe(usuarioId) {
    const ids = [];
    (await pagosDe(usuarioId)).forEach(function (x) { const m = /^\/api\/medio\/([a-f0-9]+)$/.exec(x.pago.comprobante || ''); if (m) ids.push(m[1]); });
    return ids;
}

async function avisar(para, titulo, texto, icono) {
    const id = 'pp' + crypto.randomBytes(8).toString('hex');
    const datos = { icono: icono || '🔔', texto: texto, productoId: null, pedidoId: null, chatId: null, usuarioId: null, cuponCodigo: null, ambito: 'tienda', cuenta: null, pais: null, fecha: Date.now(), tipo: 'premiumPago', titulo: titulo };
    await ctx.db.guardarNotificacion({ para: para, id: id, de: para, dedupe: null, datos: datos, recibida: ctx.marcaAviso() });
    ctx.avisarPush(para, titulo, texto, 'premiumPago:' + id);
}

// ---- Rutas ----
function iniciar(contexto, pagos) {
    ctx = contexto; pagosTemp = pagos;
    const RUTAS = ctx.RUTAS, db = ctx.db, error = ctx.error, responder = ctx.responder;

    setInterval(function () { vencer().catch(function (e) { console.error('[premium-pagos] error al vencer pagos:', e && e.message); }); }, 10 * 60 * 1000).unref();

    async function estadoDe(u, paisElegido) {
        const pagos = (await pagosDe(u.id)).map(function (x) { return x.pago; }).sort(function (a, b) { return b.creado - a.creado; });
        const pendiente = pagos.find(function (p) { return p.estado === 'esperando' || p.estado === 'verificando' || p.estado === 'rechazado'; }) || null;
        const ultimo = pendiente || pagos[0] || null;
        const pais = paisPedido(u, paisElegido);
        return { ok: true, suscripcion: vistaSub(esDueno(u) ? subDueno(pais) : await subVigente(u.id)), pago: ultimo ? vistaPago(ultimo) : null, cuenta: pagosTemp.datosPais(pais), cobroActivo: pagosTemp.activoPais(pais), horasVencimiento: pagosTemp.HORAS_VENCIMIENTO };
    }

    // El celular pregunta cuál es su plan (la verdad está acá) y cómo va su pago.
    RUTAS['GET /api/premium/estado'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        await vencer();
        responder(res, 200, await estadoDe(u, new URL(req.url, 'http://x').searchParams.get('pais')));
    };

    // Pide un pago: el servidor fija el monto.
    RUTAS['POST /api/premium/solicitar'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        const espera = ctx.seg.limitar('ppsol:' + u.id, 20, 3600 * 1000);
        if (espera) return error(res, 429, 'Demasiados intentos. Probá de nuevo en ' + Math.ceil(espera / 60) + ' min.');
        const b = await ctx.leerJSON(req, 4 * 1024);
        if (esDueno(u)) return error(res, 409, 'Tu cuenta es de NIVAN: ya tenés todos los planes premium gratis, no hace falta pagar.');
        const pais = paisPedido(u, b.pais);
        if (!pagosTemp.activoPais(pais)) return error(res, 503, 'El cobro de planes premium todavía no está disponible en tu país.');
        const tipo = ['contratar', 'renovar', 'mejorar'].indexOf(b.tipo) >= 0 ? b.tipo : '';
        const periodo = b.periodo === 'anual' ? 'anual' : 'mensual';
        if (!tipo) return error(res, 400, 'Datos inválidos.');
        await vencer();
        const existentes = (await pagosDe(u.id)).map(function (x) { return x.pago; });
        if (existentes.some(function (p) { return p.estado === 'verificando'; })) return error(res, 409, 'Ya enviaste un comprobante: lo estamos verificando.');
        const abierto = existentes.find(function (p) { return p.estado === 'esperando' || p.estado === 'rechazado'; });
        if (abierto) return error(res, 409, 'Ya tenés un pago pendiente. Pagalo o cancelalo para pedir otro.');

        const sub = await subVigente(u.id);
        const ev = evaluar(tipo, txt(b.plan, 20), periodo, sub, pais);
        if (ev.error) return error(res, 409, ev.error);
        const planId = ev.planId || txt(b.plan, 20);
        const per = ev.periodo || periodo;
        if (!(ev.monto > 0)) return error(res, 400, 'Datos inválidos.');
        const ahora = Date.now();
        const pago = { id: crypto.randomBytes(8).toString('hex'), usuarioId: u.id, tipo: tipo, plan: planId, periodo: per, monto: ev.monto, pais: pais, estado: 'esperando', creado: ahora, venceEl: ahora + pagosTemp.HORAS_VENCIMIENTO * 3600000 };
        await guardarPago(pago, null);
        console.log('[premium-pagos] pedido ' + tipo + ' ' + planId + ' ' + per + ' ' + pago.monto + ' de ' + u.email);
        responder(res, 200, await estadoDe(u));
    };

    // El vendedor se arrepiente antes de subir el comprobante.
    RUTAS['POST /api/premium/cancelar-pago'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        const b = await ctx.leerJSON(req, 2 * 1024);
        const x = REGEX_ID.test(String(b.pagoId)) ? (await pagosDe(u.id)).find(function (y) { return y.pago.id === b.pagoId; }) : null;
        if (!x || !sinPagar(x.pago)) return error(res, 404, 'No hay un pago para cancelar.');
        await guardarPago(Object.assign({}, x.pago, { estado: 'cancelado', canceladoEn: Date.now() }), x.valor);
        responder(res, 200, await estadoDe(u));
    };

    // "Ya pagué": sube el comprobante.
    RUTAS['POST /api/premium/comprobante'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        const espera = ctx.seg.limitar('ppcomp:' + u.id, 12, 3600 * 1000);
        if (espera) return error(res, 429, 'Enviaste muchos comprobantes. Probá de nuevo en ' + Math.ceil(espera / 60) + ' min.');
        const b = await ctx.leerJSON(req, 8 * 1024 * 1024);
        const m = typeof b.foto === 'string' ? REGEX_FOTO.exec(b.foto) : null;
        if (!m) return error(res, 400, 'La foto del comprobante tiene que ser una imagen (JPG, PNG o WebP).');
        const bytes = Buffer.from(m[2], 'base64');
        if (!bytes.length || bytes.length > MAX_FOTO) return error(res, 400, 'La foto es demasiado grande (máximo 5 MB).');
        const x = REGEX_ID.test(String(b.pagoId)) ? (await pagosDe(u.id)).find(function (y) { return y.pago.id === b.pagoId; }) : null;
        if (!x) return error(res, 404, 'No encontramos ese pago.');
        const p = x.pago;
        if (p.estado === 'vencido' || (sinPagar(p) && Number(p.venceEl) <= Date.now())) return error(res, 409, 'Pasó el plazo para pagar. Pedí el plan de nuevo.');
        if (p.estado === 'verificando') return error(res, 409, 'Ya enviaste el comprobante. Lo estamos verificando.');
        if (!sinPagar(p)) return error(res, 409, 'Este pago ya no está pendiente.');
        if (await ctx.almacenLleno()) return error(res, 507, 'Por ahora no se pueden subir más fotos. Probá de nuevo más tarde.');

        const id = crypto.randomBytes(12).toString('hex');
        await db.conjuntoAgregar(COL_COMP, 'privados', id);          // primero se marca privado y recién después se guarda la imagen
        await db.conjuntoAgregar(COL_COMP, 'de:' + id, u.id);
        await db.guardarMedio({ id: id, usuarioId: u.id, tipo: m[1], b64: m[2], creado: Date.now() });
        await guardarPago(Object.assign({}, p, { estado: 'verificando', comprobante: '/api/medio/' + id, comprobanteEn: Date.now(), motivo: '' }), x.valor);
        console.log('[premium-pagos] comprobante de ' + u.email + ' (' + p.tipo + ' ' + p.plan + ')');
        responder(res, 200, await estadoDe(u));
    };

    // El vendedor cancela su plan. (El reembolso de un plan sin usar todavía lo resuelve una persona de NIVAN a mano.)
    RUTAS['POST /api/premium/cancelar-plan'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        const b = await ctx.leerJSON(req, 2 * 1024);
        if (esDueno(u)) return error(res, 409, 'Tu cuenta es de NIVAN: el plan premium es gratis y no se cancela.');
        const sub = await subVigente(u.id);
        await guardarSub(u.id, null);
        if (sub && b.sinUso === true && Number(sub.pagado) > 0) {          // pide reembolso: lo revisa una persona de NIVAN (no se devuelve solo)
            const admins = [];
            for (const email of (ctx.adminEmails || [])) { const a = await db.usuarioPorEmail(email); if (a && admins.indexOf(a.id) < 0) admins.push(a.id); }
            for (const a of admins) await avisar(a, 'Reembolso de plan premium por revisar', u.email + ' canceló su plan ' + sub.plan + ' y dice que no lo usó. Pagó ' + montoTxt(sub.pais, sub.pagado) + '. Revisalo y, si corresponde, devolvele el dinero.', '↩️');
            console.log('[premium-pagos] reembolso a revisar: ' + u.email + ' ' + sub.pagado);
        }
        responder(res, 200, await estadoDe(u));
    };

    // ---- Panel de administración ----
    RUTAS['POST /api/admin/premium/lista'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const out = [];
        for (const x of await todosLosPagos()) {
            if (x.pago.estado !== 'verificando') continue;
            const u = await db.usuarioPorId(x.pago.usuarioId);
            out.push({ pagoId: x.pago.id, tipo: x.pago.tipo, plan: x.pago.plan, periodo: x.pago.periodo, monto: x.pago.monto, pais: x.pago.pais, comprobante: x.pago.comprobante, comprobanteEn: x.pago.comprobanteEn, cuentaNivan: pagosTemp.datosPais(x.pago.pais), usuario: { nombre: u ? u.nombre : '', email: u ? u.email : '' } });
        }
        out.sort(function (a, b) { return a.comprobanteEn - b.comprobanteEn; });
        responder(res, 200, { ok: true, pendientes: out });
    };

    RUTAS['POST /api/admin/premium/resolver'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const b = await ctx.leerJSON(req, 10 * 1024);
        const decision = b.decision === 'confirmar' ? 'confirmar' : b.decision === 'rechazar' ? 'rechazar' : '';
        if (!REGEX_ID.test(String(b.pagoId)) || !decision) return error(res, 400, 'Datos inválidos.');
        const x = await buscarPago(b.pagoId);
        if (!x || x.pago.estado !== 'verificando') return error(res, 409, 'Ese pago ya no está pendiente de verificación.');
        const p = x.pago, ahora = Date.now();

        if (decision === 'rechazar') {
            const motivo = txt(b.motivo, 150) || 'No pudimos verificar el pago.';
            await guardarPago(Object.assign({}, p, { estado: 'rechazado', motivo: motivo, resueltoEn: ahora, venceEl: ahora + pagosTemp.HORAS_VENCIMIENTO * 3600000 }), x.valor);
            await avisar(p.usuarioId, 'No pudimos verificar tu pago', motivo + ' Subí de nuevo el comprobante en las próximas ' + pagosTemp.HORAS_VENCIMIENTO + ' horas.', '⚠️');
            return responder(res, 200, { ok: true });
        }
        const r = await activarSuscripcion(p, ahora);
        if (r.error) return error(res, 409, r.error + ' Rechazá este pago y devolvé el dinero.');
        await guardarPago(Object.assign({}, p, { estado: 'confirmado', resueltoEn: ahora }), x.valor);
        await avisar(p.usuarioId, '¡Tu plan premium está activo!', 'Confirmamos tu pago de ' + montoTxt(p.pais, p.monto) + '. Ya podés usar tus herramientas premium.', '⭐');
        console.log('[premium-pagos] confirmado ' + p.tipo + ' ' + p.plan + ' de ' + p.usuarioId);
        responder(res, 200, { ok: true });
    };
}

module.exports = { iniciar: iniciar, mediosDe: mediosDe, vencer: vencer, precioPeriodo: precioPeriodo, PLANES: PLANES };
