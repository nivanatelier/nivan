// ==============================
// NIVAN · PAGOS TEMPORAL (transferencia manual a un alias/CVU de NIVAN, uno por país)
// ==============================
// TEMPORAL: mientras no haya Mercado Pago u otra pasarela. Para sacarlo:
//   1. borrar este archivo y prueba-pagos-temporal.js,
//   2. borrar las líneas marcadas con "PAGOS-TEMPORAL" en server.js,
//   3. borrar js/42-pagos-temporal.js, admin-pagos.html, admin-pagos.js, css/pagos-temporal.css y sus <script>/<link> en index.html.
// Los pedidos viejos conservan un campo "pagoTemporal" que ya nadie lee: no rompe nada.
//
// Flujo:
//   1. El comprador compra → el pedido nace con pagoTemporal.estado = "esperando" y ve el alias/CVU de NIVAN.
//   2. Toca "Ya pagué" y sube la foto del comprobante → estado "verificando".
//   3. Una persona de NIVAN lo confirma o lo rechaza desde /admin-pagos.html.
//   4. Al confirmar: el vendedor recién ahí ve el pedido, recibe un aviso para que cargue su CVU/alias,
//      y se calcula la fecha de liberación (30 días).
//   5. Pasada la fecha, NIVAN le transfiere y lo marca como "liberado" en el mismo panel.
//   6. Si el comprador no sube el comprobante a tiempo (48 horas por defecto, PAGO_TEMP_HORAS), el pedido se cancela solo:
//      estado "vencido", el pedido queda "cancelado" y el comprador recibe un aviso. El vendedor nunca llegó a verlo.
//      Lo mismo pasa si NIVAN rechazó el comprobante y el comprador no lo vuelve a subir dentro de ese plazo.
//
// Cada país tiene su propia cuenta de NIVAN (Argentina y Uruguay no comparten alias):
//   Argentina: PAGO_TEMP_ALIAS (obligatoria para activarlo), PAGO_TEMP_CVU, PAGO_TEMP_TITULAR, PAGO_TEMP_BANCO
//   Uruguay:   PAGO_TEMP_ALIAS_UY (obligatoria para activarlo), PAGO_TEMP_CUENTA_UY, PAGO_TEMP_TITULAR_UY, PAGO_TEMP_BANCO_UY
// Si un país no tiene su alias, ese país sigue comprando como antes (sin pago por transferencia a NIVAN).
const crypto = require('crypto');

function env(n) { return String(process.env[n] || '').trim(); }
const CUENTAS = {
    AR: { alias: env('PAGO_TEMP_ALIAS'), cvu: env('PAGO_TEMP_CVU'), titular: env('PAGO_TEMP_TITULAR'), banco: env('PAGO_TEMP_BANCO'), rotuloCuenta: 'CVU' },
    UY: { alias: env('PAGO_TEMP_ALIAS_UY'), cvu: env('PAGO_TEMP_CUENTA_UY'), titular: env('PAGO_TEMP_TITULAR_UY'), banco: env('PAGO_TEMP_BANCO_UY'), rotuloCuenta: 'Cuenta' }
};
const ZONA = { AR: 'America/Argentina/Buenos_Aires', UY: 'America/Montevideo' };
const DIAS_LIBERACION = Math.max(1, Math.min(120, Math.floor(Number(process.env.PAGO_TEMP_DIAS)) || 30));
const HORAS_VENCIMIENTO = Math.max(1, Math.min(720, Math.floor(Number(process.env.PAGO_TEMP_HORAS)) || 48));
const CADA_BARRIDO = 10 * 60 * 1000;          // cada cuánto se buscan pedidos vencidos
const COL = 'pagoTemp';                       // colección en la tabla "conjuntos": claves "cola" (por verificar) y "porLiberar"
const COL_COMP = 'pagoTempComp';              // comprobantes privados: clave "privados" (valor = id de la imagen) y "de:<id>" (valor = quién la subió)
const CAMPO = 'pagoTemporal';                 // campo dentro de pedido.datos
const REGEX_NUMERO = /^NV-\d{4}-\d{6}$/;
const REGEX_FOTO = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+\/=]+)$/;
const MAX_FOTO = 5 * 1024 * 1024;
const REGEX_CVU = /^\d{22}$/;
const REGEX_ALIAS = /^[A-Za-z0-9._\-]{6,40}$/;
const REGEX_CUENTA_UY = /^[A-Za-z0-9._\- ]{5,60}$/;      // Uruguay: alias o número de cuenta (se acepta con el banco, ej: "BROU 001234567-00001")

let ctx = null;

function paisDe(v) { return v === 'UY' ? 'UY' : 'AR'; }
function activoPais(pais) { return !!CUENTAS[paisDe(pais)].alias; }
function activo() { return activoPais('AR') || activoPais('UY'); }       // ¿hay al menos un país con pago por transferencia?
function nombreCuenta(pais) { return paisDe(pais) === 'UY' ? 'alias o cuenta bancaria' : 'CVU o alias'; }
function datosPais(pais) {
    const c = CUENTAS[paisDe(pais)];
    return { activo: !!c.alias, alias: c.alias, cvu: c.cvu, titular: c.titular, banco: c.banco, rotuloCuenta: c.rotuloCuenta };
}
function txt(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function clonar(o) { return JSON.parse(JSON.stringify(o)); }
function fechaCorta(ms, pais) {
    const p = paisDe(pais);
    try { return new Date(ms).toLocaleDateString(p === 'UY' ? 'es-UY' : 'es-AR', { timeZone: ZONA[p], day: '2-digit', month: '2-digit', year: 'numeric' }); }
    catch (e) { return new Date(ms).toISOString().slice(0, 10); }
}

// Cuenta del vendedor para que le transfiramos. Argentina: CVU/CBU de 22 números o alias. Uruguay: alias o cuenta (con el banco).
// Devuelve la cuenta limpia o '' si no sirve. Ojo: los guiones de un alias son parte del alias, solo se sacan los de un CBU con guiones.
function limpiarCuenta(valor, pais) {
    const crudo = txt(valor, 60);
    if (paisDe(pais) === 'UY') {
        const t = crudo.replace(/\s+/g, ' ');
        return REGEX_CUENTA_UY.test(t) && /[A-Za-z0-9]/.test(t) ? t : '';
    }
    if (/^[\d\s-]+$/.test(crudo)) {                                  // solo números (con espacios o guiones): un CVU/CBU escrito "a mano"
        const numeros = crudo.replace(/[\s-]/g, '');
        return REGEX_CVU.test(numeros) ? numeros : '';
    }
    return REGEX_ALIAS.test(crudo) ? crudo : '';                      // un alias no lleva espacios: no se le juntan las palabras
}

// ---- Vencimiento de pedidos sin pago ----

// Hasta cuándo puede pagar. Los pedidos viejos (sin "venceEl") se calculan desde que nacieron o desde que se rechazó el comprobante.
function limitePago(pt) {
    if (Number(pt.venceEl) > 0) return Number(pt.venceEl);
    const desde = pt.estado === 'rechazado' ? (pt.resueltoEn || pt.creado) : pt.creado;
    return (Number(desde) || 0) + HORAS_VENCIMIENTO * 3600000;
}
function sinPagar(pt) { return !!pt && (pt.estado === 'esperando' || pt.estado === 'rechazado'); }
function estaVencido(pt, ahora) { return sinPagar(pt) && limitePago(pt) <= ahora; }
const MOTIVO_VENCIDO = 'No recibimos el comprobante de pago a tiempo.';

// Cancela todos los pedidos sin pagar de una compra. Devuelve cuántos canceló.
async function cancelarSinPago(grupo, ahora) {
    const afectados = grupo.filter(function (f) { return sinPagar(f.datos[CAMPO]) && f.datos.estado === 'pendiente'; });
    if (!afectados.length) return 0;
    for (const f of afectados) {
        f.datos[CAMPO] = Object.assign({}, f.datos[CAMPO], { estado: 'vencido', vencidoEn: ahora, horasLimite: HORAS_VENCIMIENTO });
        f.datos.estado = 'cancelado';
        f.datos.cancelacion = { motivo: MOTIVO_VENCIDO, comentario: '', automatica: true, fecha: ahora };
        f.datos.historial = (Array.isArray(f.datos.historial) ? f.datos.historial : []).concat([{ estado: 'cancelado', fecha: ahora }]);
    }
    await guardarTodos(afectados);
    const quien = afectados[0].compradorId, numero = afectados[0].datos.numeroPedido || afectados[0].id;
    await avisar(quien, quien, {
        tipo: 'pedidoEstado', icono: '⌛', ambito: 'personal', titulo: 'Cancelamos tu pedido sin pagar',
        texto: 'Pedido ' + numero + ': no recibimos el comprobante de pago en ' + HORAS_VENCIMIENTO + ' horas. Si todavía lo querés, hacé una nueva compra.',
        pedidoId: afectados[0].id
    });
    console.log('[pagos-temporal] vencido sin pago ' + numero);
    return afectados.length;
}

// Busca los pedidos que siguen sin pagar pasado el plazo y los cancela. Se puede llamar con una hora de prueba.
let barriendo = false;
async function vencerImpagos(ahora) {
    if (barriendo) return 0;
    barriendo = true;
    try {
        ahora = ahora || Date.now();
        const numeros = [];
        (await ctx.db.pedidosPorEstadoPago(['esperando', 'rechazado'])).forEach(function (f) {
            const n = f.datos && f.datos.numeroPedido;
            if (n && estaVencido(f.datos[CAMPO], ahora) && numeros.indexOf(n) < 0) numeros.push(n);
        });
        let total = 0;
        for (const n of numeros) {
            const grupo = await grupoDe(n);                                  // se vuelve a leer: si en el medio subió el comprobante, ya no vence
            if (grupo.some(function (f) { const pt = f.datos[CAMPO]; return pt && (pt.estado === 'verificando' || pt.estado === 'confirmado'); })) continue;
            if (!grupo.length || !estaVencido(grupo[0].datos[CAMPO], ahora)) continue;
            total += await cancelarSinPago(grupo, ahora);
        }
        return total;
    } finally { barriendo = false; }
}

// ---- Ganchos que usa server.js ----

// Antes de guardar los pedidos nuevos: los deja "esperando pago".
function preparar(filas) {
    if (!filas.length || !activoPais(filas[0].pais)) return;       // todas las filas de una compra son del mismo país
    const totalGrupo = filas.reduce(function (a, f) { return a + (Number(f.datos.total) || 0); }, 0);
    filas.forEach(function (f) {
        f.datos.pago = 'Transferencia';
        const ahora = Date.now();
        f.datos[CAMPO] = { estado: 'esperando', totalGrupo: totalGrupo, creado: ahora, venceEl: ahora + HORAS_VENCIMIENTO * 3600000 };
    });
}

// Lo que ve cada persona de un pedido. Devuelve null si ese pedido todavía no tiene que verlo.
function vista(fila, usuarioId) {
    const d = fila.datos || fila;
    const pt = d && d[CAMPO];
    if (!pt) return d;
    const soyComprador = d.compradorId === usuarioId;
    if (!soyComprador && pt.estado !== 'confirmado') return null;          // el vendedor ve el pedido recién cuando el pago está confirmado
    const copia = Object.assign({}, d);
    const p = Object.assign({}, pt);
    if (soyComprador) delete p.cobro;                                      // el CVU del vendedor no es asunto del comprador
    else { delete p.comprobante; delete p.motivo; }                        // y el comprobante del comprador no es asunto del vendedor
    copia[CAMPO] = p;
    return copia;
}

// En validarCambioPedido: ¿puede el vendedor tocar el pedido todavía? Devuelve texto de error o ''.
function bloqueoVendedor(prev, nuevo, soyVendedor, iguales) {
    const pt = prev[CAMPO];
    if (!pt || !soyVendedor || pt.estado === 'confirmado') return '';
    if (prev.estado !== nuevo.estado || !iguales(prev.aceptado, nuevo.aceptado) || !iguales(prev.seguimiento, nuevo.seguimiento)) {
        return 'El pago de este pedido todavía no está confirmado.';
    }
    return '';
}

// En actualizar: el campo del pago lo maneja solo este módulo. Lo que mande el celular se ignora.
function conservar(previoDatos, nuevoDatos) {
    if (previoDatos[CAMPO] !== undefined) nuevoDatos[CAMPO] = previoDatos[CAMPO];
    else delete nuevoDatos[CAMPO];
    return nuevoDatos;
}

// Para limpiarMedios: el comprobante vive en el pedido, así que ya queda protegido porque limpiarMedios mira los pedidos.
const CAMPO_PAGO = CAMPO;

// Los comprobantes son un dato financiero: a diferencia del resto de las fotos, NO son públicos.
// server.js le pasa acá cada pedido de /api/medio/<id>; devuelve true si lo atendió (era un comprobante).
// Lo ve quien lo subió y las administradoras (con la clave del panel). Nadie más, ni con el link.
async function manejarMedio(req, res, id) {
    if (!(await ctx.db.conjuntoTiene(COL_COMP, 'privados', id))) return false;
    const u = await ctx.usuarioDeSesion(req);
    if (!u) { ctx.error(res, 401, 'No iniciaste sesión.'); return true; }
    const esDueno = await ctx.db.conjuntoTiene(COL_COMP, 'de:' + id, u.id);
    if (!esDueno && !(await ctx.soloAdmin(req, res))) return true;          // soloAdmin ya respondió el error
    const m = await ctx.db.medioPorId(id);
    if (!m || !m.bytes || !m.bytes.length) { ctx.error(res, 404, 'No encontrado.'); return true; }
    res.writeHead(200, Object.assign({ 'Content-Type': m.tipo, 'Content-Length': m.bytes.length }, ctx.cabeceras, { 'Cache-Control': 'private, no-store' }));
    res.end(req.method === 'HEAD' ? undefined : m.bytes);
    return true;
}

// ---- Utilidades internas ----

// Los pedidos de una misma compra: NV-2026-123456 (un vendedor) o NV-2026-123456-1, -2... (varios vendedores).
async function grupoDe(numero) {
    const db = ctx.db;
    const unico = await db.pedidoPorId(numero);
    if (unico) return [unico];
    const lista = [];
    for (let i = 1; i <= 50; i++) {
        const p = await db.pedidoPorId(numero + '-' + i);
        if (!p) break;
        lista.push(p);
    }
    return lista;
}
async function guardarTodos(filas) {
    const ahora = Date.now();
    for (const f of filas) { f.actualizado = ahora; await ctx.db.guardarPedido(f); }
}
async function avisar(para, de, datos) {
    const id = 'pt' + crypto.randomBytes(8).toString('hex');
    const base = { icono: '🔔', texto: '', productoId: null, pedidoId: null, chatId: null, usuarioId: null, cuponCodigo: null, ambito: null, cuenta: null, pais: null, fecha: Date.now() };
    await ctx.db.guardarNotificacion({ para: para, id: id, de: de, dedupe: null, datos: Object.assign(base, datos), recibida: ctx.marcaAviso() });
    ctx.avisarPush(para, datos.titulo, datos.texto, (datos.tipo || 'pago') + ':' + (datos.pedidoId || ''));
}
async function leerLista(clave) {
    const filas = await ctx.db.conjuntoLeer(COL);
    return filas.filter(function (f) { return f.clave === clave; }).map(function (f) { return f.valor; });
}
function resumenItems(filas) {
    const out = [];
    filas.forEach(function (f) { (f.datos.items || []).forEach(function (it) { out.push((Number(it.cantidad) > 1 ? it.cantidad + ' × ' : '') + it.nombre); }); });
    return out.slice(0, 20);
}

// ---- Rutas ----
function iniciar(contexto) {
    ctx = contexto;
    const RUTAS = ctx.RUTAS, db = ctx.db, error = ctx.error, responder = ctx.responder;

    // Cada tanto se cancelan los pedidos que nunca se pagaron. Un error acá no tiene que tirar el servidor.
    const barrer = function () { if (activo()) vencerImpagos().catch(function (e) { console.error('[pagos-temporal] error al vencer pedidos:', e && e.message); }); };
    setTimeout(barrer, 30 * 1000).unref();
    setInterval(barrer, CADA_BARRIDO).unref();

    // Datos de la cuenta de NIVAN donde se paga (los ve cualquiera con sesión).
    RUTAS['GET /api/pagos-temporal/datos'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        // Se devuelve la cuenta de cada país; el celular usa la del país del pedido (o la de su cuenta para el checkout).
        // Arriba de todo queda la del país de la cuenta de la persona (lo mismo que antes, para no romper nada).
        const paisCuenta = paisDe(u.pais);
        const paises = { AR: datosPais('AR'), UY: datosPais('UY') };
        responder(res, 200, Object.assign({ ok: true, pais: paisCuenta, paises: paises, diasLiberacion: DIAS_LIBERACION, horasVencimiento: HORAS_VENCIMIENTO }, paises[paisCuenta]));
    };

    // El comprador sube la foto del comprobante ("Ya pagué").
    RUTAS['POST /api/pagos-temporal/comprobante'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        if (!activo()) return error(res, 503, 'El pago por transferencia no está disponible.');
        const espera = ctx.seg.limitar('ptcomp:' + u.id, 12, 3600 * 1000);
        if (espera) return error(res, 429, 'Enviaste muchos comprobantes. Probá de nuevo en ' + Math.ceil(espera / 60) + ' min.');
        const b = await ctx.leerJSON(req, 8 * 1024 * 1024);
        const numero = txt(b.numeroPedido, 40);
        if (!REGEX_NUMERO.test(numero)) return error(res, 400, 'Número de pedido inválido.');
        const m = typeof b.foto === 'string' ? REGEX_FOTO.exec(b.foto) : null;
        if (!m) return error(res, 400, 'La foto del comprobante tiene que ser una imagen (JPG, PNG o WebP).');
        const bytes = Buffer.from(m[2], 'base64');
        if (!bytes.length || bytes.length > MAX_FOTO) return error(res, 400, 'La foto es demasiado grande (máximo 5 MB).');

        const grupo = (await grupoDe(numero)).filter(function (f) { return f.compradorId === u.id && f.datos[CAMPO]; });
        if (!grupo.length) return error(res, 404, 'No encontramos ese pedido.');
        const estado = grupo[0].datos[CAMPO].estado;
        if (estado === 'vencido') return error(res, 409, 'Este pedido se canceló porque no recibimos el pago a tiempo. Hacé una nueva compra.');
        if (estaVencido(grupo[0].datos[CAMPO], Date.now())) {          // venció hace un rato y el barrido todavía no pasó
            await cancelarSinPago(await grupoDe(numero), Date.now());
            return error(res, 409, 'Pasó el plazo para pagar y el pedido se canceló. Hacé una nueva compra.');
        }
        if (estado === 'verificando') return error(res, 409, 'Ya enviaste el comprobante. Lo estamos verificando.');
        if (estado === 'confirmado') return error(res, 409, 'El pago de este pedido ya está confirmado.');

        if (await ctx.almacenLleno()) return error(res, 507, 'Por ahora no se pueden subir más fotos. Probá de nuevo más tarde.');
        const id = crypto.randomBytes(12).toString('hex');
        await db.conjuntoAgregar(COL_COMP, 'privados', id);          // primero se marca privado y recién después se guarda la imagen
        await db.conjuntoAgregar(COL_COMP, 'de:' + id, u.id);
        await db.guardarMedio({ id: id, usuarioId: u.id, tipo: m[1], b64: m[2], creado: Date.now() });   // siempre en la base (no en la nube): es un dato financiero
        const url = '/api/medio/' + id;
        const ahora = Date.now();
        grupo.forEach(function (f) {
            f.datos[CAMPO] = Object.assign({}, f.datos[CAMPO], { estado: 'verificando', comprobante: url, comprobanteEn: ahora, motivo: '' });
        });
        await guardarTodos(grupo);
        await db.conjuntoAgregar(COL, 'cola', numero);
        console.log('[pagos-temporal] comprobante de ' + u.email + ' para ' + numero);
        responder(res, 200, { ok: true, pedidos: grupo.map(function (f) { return vista(f, u.id); }) });
    };

    // El vendedor carga su CVU o alias para cobrar.
    RUTAS['POST /api/pagos-temporal/cobro'] = async function (req, res) {
        const u = await ctx.usuarioDeSesion(req);
        if (!u) return error(res, 401, 'No iniciaste sesión.');
        const espera = ctx.seg.limitar('ptcobro:' + u.id, 30, 3600 * 1000);
        if (espera) return error(res, 429, 'Demasiados intentos. Probá de nuevo más tarde.');
        const b = await ctx.leerJSON(req, 10 * 1024);
        const f = await db.pedidoPorId(txt(b.pedidoId, 60));
        if (!f || !f.vendedorId || f.vendedorId !== u.id || !f.datos[CAMPO]) return error(res, 404, 'No encontramos esa venta.');
        const pt = f.datos[CAMPO];
        if (pt.estado !== 'confirmado') return error(res, 409, 'Todavía no confirmamos el pago de esta venta.');
        if (pt.liberado || pt.devuelto) return error(res, 409, 'Esta venta ya está cerrada.');
        const cuenta = limpiarCuenta(b.cuenta, f.pais);
        if (!cuenta) return error(res, 400, paisDe(f.pais) === 'UY'
            ? 'Ingresá tu alias o tu número de cuenta (podés agregar el banco). Usá solo letras, números, puntos y guiones.'
            : 'Ingresá un CVU/CBU de 22 números o un alias válido (6 a 40 letras, números, puntos o guiones).');
        f.datos[CAMPO] = Object.assign({}, pt, { cobro: { cuenta: cuenta, cargado: Date.now() } });
        await guardarTodos([f]);
        responder(res, 200, { ok: true, pedido: vista(f, u.id) });
    };

    // ---- Panel de administración ----
    RUTAS['POST /api/admin/pagos-temporal/lista'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const pendientes = [];
        for (const numero of await leerLista('cola')) {
            const grupo = await grupoDe(numero);
            const verif = grupo.filter(function (f) { return f.datos[CAMPO] && f.datos[CAMPO].estado === 'verificando'; });
            if (!verif.length) { await db.conjuntoQuitar(COL, 'cola', numero); continue; }
            const d = verif[0].datos;
            pendientes.push({
                numeroPedido: numero, pais: d.pais, cuentaNivan: datosPais(d.pais), total: d[CAMPO].totalGrupo, comprobante: d[CAMPO].comprobante, comprobanteEn: d[CAMPO].comprobanteEn,
                comprador: { nombre: d.compradorNombre, email: d.compradorEmail, telefono: d.compradorTelefono },
                vendedores: verif.map(function (f) { return f.datos.vendedorNombre; }), items: resumenItems(verif)
            });
        }
        pendientes.sort(function (a, b) { return a.comprobanteEn - b.comprobanteEn; });
        const porLiberar = [];
        for (const id of await leerLista('porLiberar')) {
            const f = await db.pedidoPorId(id);
            const pt = f && f.datos[CAMPO];
            if (!pt || pt.estado !== 'confirmado' || pt.liberado || pt.devuelto) { await db.conjuntoQuitar(COL, 'porLiberar', id); continue; }
            const cancelado = f.datos.estado === 'cancelado';
            const rec = f.datos.reclamo && typeof f.datos.reclamo === 'object' ? { tipo: txt(f.datos.reclamo.tipo, 20), estado: txt(f.datos.reclamo.estado, 20) } : null;
            porLiberar.push({
                cancelado: cancelado, motivoCancelacion: cancelado && f.datos.cancelacion ? txt(f.datos.cancelacion.motivo, 200) : '', reclamo: rec,
                pedidoId: f.id, numeroPedido: f.datos.numeroPedido, pais: f.datos.pais, rotuloCuenta: datosPais(f.datos.pais).rotuloCuenta, total: f.datos.total, estadoPedido: f.datos.estado,
                vendedorNombre: f.datos.vendedorNombre, compradorNombre: f.datos.compradorNombre, liberarEl: pt.liberarEl,
                cuenta: pt.cobro ? pt.cobro.cuenta : ''
            });
        }
        porLiberar.sort(function (a, b) { return (b.cancelado ? 1 : 0) - (a.cancelado ? 1 : 0) || a.liberarEl - b.liberarEl; });   // primero los cancelados (hay que devolver)
        responder(res, 200, { ok: true, activo: activo(), paises: { AR: datosPais('AR'), UY: datosPais('UY') }, pendientes: pendientes, porLiberar: porLiberar, ahora: Date.now() });
    };

    RUTAS['POST /api/admin/pagos-temporal/resolver'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const b = await ctx.leerJSON(req, 10 * 1024);
        const numero = txt(b.numeroPedido, 40);
        const decision = b.decision === 'confirmar' ? 'confirmar' : b.decision === 'rechazar' ? 'rechazar' : '';
        if (!REGEX_NUMERO.test(numero) || !decision) return error(res, 400, 'Datos inválidos.');
        const grupo = (await grupoDe(numero)).filter(function (f) { return f.datos[CAMPO] && f.datos[CAMPO].estado === 'verificando'; });
        if (!grupo.length) return error(res, 409, 'Ese pago ya no está pendiente de verificación.');
        const ahora = Date.now();
        const quien = grupo[0].compradorId;

        if (decision === 'rechazar') {
            const motivo = txt(b.motivo, 150) || 'No pudimos verificar el pago.';
            grupo.forEach(function (f) { f.datos[CAMPO] = Object.assign({}, f.datos[CAMPO], { estado: 'rechazado', motivo: motivo, resueltoEn: ahora, venceEl: ahora + HORAS_VENCIMIENTO * 3600000 }); });
            await guardarTodos(grupo);
            await db.conjuntoQuitar(COL, 'cola', numero);
            await avisar(quien, quien, { tipo: 'pedidoEstado', icono: '⚠️', ambito: 'personal', titulo: 'No pudimos verificar tu pago', texto: 'Pedido ' + numero + ': ' + motivo + ' Subí de nuevo el comprobante en las próximas ' + HORAS_VENCIMIENTO + ' horas o el pedido se cancela.', pedidoId: grupo[0].id });
            console.log('[pagos-temporal] rechazado ' + numero);
            return responder(res, 200, { ok: true });
        }

        const liberarEl = ahora + DIAS_LIBERACION * 86400000;
        for (const f of grupo) {
            f.datos[CAMPO] = Object.assign({}, f.datos[CAMPO], { estado: 'confirmado', confirmadoEn: ahora, liberarEl: liberarEl, motivo: '' });
            f.datos.pago = 'Transferencia';
        }
        await guardarTodos(grupo);
        await db.conjuntoQuitar(COL, 'cola', numero);
        for (const f of grupo) if (f.vendedorId) await db.conjuntoAgregar(COL, 'porLiberar', f.id);
        // Al comprador: pago confirmado. A cada vendedor: venta confirmada + que pase su CVU/alias.
        await avisar(quien, quien, { tipo: 'pedidoEstado', icono: '✅', ambito: 'personal', titulo: 'Pago confirmado', texto: 'Confirmamos el pago de tu pedido ' + numero + '. El vendedor ya puede prepararlo.', pedidoId: grupo[0].id });
        for (const f of grupo) {
            if (!f.vendedorId) continue;
            await avisar(f.vendedorId, quien, {
                tipo: 'venta', icono: '💰', ambito: 'tienda', titulo: '¡Venta confirmada! Pasanos tu ' + nombreCuenta(f.pais),
                texto: 'Ya cobramos el pedido ' + f.id + '. Entrá a Mis ventas y cargá tu ' + nombreCuenta(f.pais) + ': por seguridad el dinero se te libera el ' + fechaCorta(liberarEl, f.pais) + ' y te lo transferimos a esa cuenta.',
                pedidoId: f.id
            });
        }
        console.log('[pagos-temporal] confirmado ' + numero + ', liberación ' + fechaCorta(liberarEl, grupo[0].pais));
        responder(res, 200, { ok: true, liberarEl: liberarEl });
    };

    // "liberado" = ya le transferimos al vendedor. "devuelto" = le devolvimos el dinero al comprador (por ejemplo si se canceló).
    RUTAS['POST /api/admin/pagos-temporal/cerrar'] = async function (req, res) {
        if (!(await ctx.soloAdmin(req, res))) return;
        const b = await ctx.leerJSON(req, 10 * 1024);
        const accion = b.accion === 'liberado' ? 'liberado' : b.accion === 'devuelto' ? 'devuelto' : '';
        const f = await db.pedidoPorId(txt(b.pedidoId, 60));
        const pt = f && f.datos[CAMPO];
        if (!accion || !pt || pt.estado !== 'confirmado') return error(res, 404, 'No encontramos ese pago.');
        if (pt.liberado || pt.devuelto) return error(res, 409, 'Ese pago ya está cerrado.');
        if (accion === 'liberado') {
            if (f.datos.estado === 'cancelado') return error(res, 409, 'Ese pedido fue cancelado: hay que devolverle el dinero al comprador, no liberarlo al vendedor.');
            const rec = f.datos.reclamo;
            if (rec && typeof rec === 'object' && rec.estado !== 'rechazado' && b.forzar !== true) return error(res, 409, 'El comprador tiene un reclamo (' + txt(rec.estado, 20) + ') sobre este pedido. Revisalo antes de liberar.');
        }
        const ahora = Date.now();
        f.datos[CAMPO] = Object.assign({}, pt, accion === 'liberado' ? { liberado: true, liberadoEn: ahora } : { devuelto: true, devueltoEn: ahora });
        await guardarTodos([f]);
        await db.conjuntoQuitar(COL, 'porLiberar', f.id);
        if (accion === 'liberado' && f.vendedorId) {
            await avisar(f.vendedorId, f.compradorId, { tipo: 'venta', icono: '💸', ambito: 'tienda', titulo: 'Te liberamos el dinero', texto: 'Te transferimos el pago del pedido ' + f.id + ' a tu cuenta.', pedidoId: f.id });
        } else if (accion === 'devuelto') {
            await avisar(f.compradorId, f.compradorId, { tipo: 'pedidoEstado', icono: '↩️', ambito: 'personal', titulo: 'Te devolvimos el dinero', texto: 'Te devolvimos el pago del pedido ' + f.id + '.', pedidoId: f.id });
        }
        console.log('[pagos-temporal] ' + accion + ' ' + f.id);
        responder(res, 200, { ok: true });
    };
}

module.exports = { vencerImpagos: vencerImpagos, HORAS_VENCIMIENTO: HORAS_VENCIMIENTO, iniciar: iniciar, manejarMedio: manejarMedio, activo: activo, preparar: preparar, vista: vista, bloqueoVendedor: bloqueoVendedor, conservar: conservar, CAMPO: CAMPO_PAGO };
