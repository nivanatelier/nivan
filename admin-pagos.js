// PAGOS-TEMPORAL: panel para que las personas de Nivan verifiquen comprobantes y liberen pagos a vendedores.
// Hay que haber iniciado sesión en la app con un email que esté en ADMIN_EMAILS y además ingresar la clave del panel (ADMIN_CLAVE).
// Todo lo que viene del servidor se escribe con textContent (nunca innerHTML): lo cargan los usuarios.
async function api(ruta, cuerpo) {
    try {
        const r = await fetch(ruta, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo || {}) });
        const d = await r.json().catch(function () { return {}; });
        d.estado = r.status;
        return d;
    } catch (e) { return { ok: false, error: "No hay conexión con el servidor." }; }
}
const estado = document.getElementById("estado");
const formClave = document.getElementById("formClave"), barra = document.getElementById("barra"), contenido = document.getElementById("contenido");
const listaPendientes = document.getElementById("listaPendientes"), listaLiberar = document.getElementById("listaLiberar");

function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
}
function detalle(texto) { return el("div", "detalle", texto); }
function plata(pais, n) { return (pais === "UY" ? "$U " : "$ ") + Number(n || 0).toLocaleString(pais === "UY" ? "es-UY" : "es-AR"); }
function fechaHora(ms, pais) {
    return new Date(ms).toLocaleString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires" });
}
function fecha(ms, pais) {
    return new Date(ms).toLocaleDateString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric" });
}
function etiquetaPais(pais) { return el("span", "etiqueta " + (pais === "UY" ? "uy" : "ar"), pais === "UY" ? "Uruguay" : "Argentina"); }
// El comprobante solo se muestra si es una ruta nuestra de medios (nunca una URL cualquiera).
function srcSeguro(u) { return /^\/api\/medio\/[a-f0-9]{24}$/.test(String(u || "")) ? u : ""; }

formClave.addEventListener("submit", async function (e) {
    e.preventDefault();
    const campo = document.getElementById("clave");
    const r = await api("/api/admin/entrar", { clave: campo.value });
    campo.value = "";
    if (!r.ok) { estado.textContent = r.error || "No se pudo entrar."; return; }
    cargar();
});
document.getElementById("botonActualizar").onclick = function () { cargar(); };
document.getElementById("botonSalir").onclick = async function () { await api("/api/admin/salir"); cargar(); };

async function cargar() {
    listaPendientes.textContent = ""; listaLiberar.textContent = "";
    formClave.hidden = true; barra.hidden = true; contenido.hidden = true;
    const r = await api("/api/admin/pagos-temporal/lista");
    if (r.estado === 423) { estado.textContent = "Panel bloqueado."; formClave.hidden = false; document.getElementById("clave").focus(); return; }
    if (r.estado === 401) { estado.textContent = "Primero iniciá sesión en la app de Nivan con tu cuenta de administradora y volvé a esta página."; return; }
    if (r.estado === 403) { estado.textContent = "Esta cuenta no tiene permiso para ver los pagos."; return; }
    if (!r.ok) { estado.textContent = r.error || "Error."; return; }
    barra.hidden = false; contenido.hidden = false;
    if (!r.activo) {
        estado.textContent = "El pago por transferencia está APAGADO: falta configurar PAGO_TEMP_ALIAS (Argentina) y/o PAGO_TEMP_ALIAS_UY (Uruguay) en Render.";
    } else {
        const apagados = ["AR", "UY"].filter(function (p) { return !(r.paises && r.paises[p] && r.paises[p].activo); });
        estado.textContent = r.pendientes.length + " comprobante(s) por verificar · " + r.porLiberar.length + " pago(s) por liberar" +
            (r.porLiberar.some(function (x) { return x.cancelado; }) ? " · ⚠️ " + r.porLiberar.filter(function (x) { return x.cancelado; }).length + " para DEVOLVER al comprador" : "") +
            (apagados.length ? " · Sin alias configurado: " + apagados.map(function (p) { return p === "UY" ? "Uruguay" : "Argentina"; }).join(", ") + " (ahí se compra como antes)" : "");
    }
    if (!r.pendientes.length) listaPendientes.appendChild(el("p", "aviso", "No hay comprobantes pendientes."));
    r.pendientes.forEach(function (p) { listaPendientes.appendChild(tarjetaPendiente(p)); });
    if (!r.porLiberar.length) listaLiberar.appendChild(el("p", "aviso", "No hay pagos esperando liberación."));
    r.porLiberar.forEach(function (p) { listaLiberar.appendChild(tarjetaLiberar(p, r.ahora)); });
}

function tarjetaPendiente(p) {
    const div = el("div", "tarjeta");
    const titulo = el("strong", null, p.numeroPedido);
    div.appendChild(titulo);
    const fila = el("div", "detalle");
    fila.appendChild(etiquetaPais(p.pais));
    fila.appendChild(document.createTextNode("Comprobante enviado el " + fechaHora(p.comprobanteEn, p.pais)));
    div.appendChild(fila);
    div.appendChild(el("div", "monto", plata(p.pais, p.total)));
    const cn = p.cuentaNivan || {};
    div.appendChild(el("div", "cuentaNivan", "Tiene que haber llegado a la cuenta de NIVAN de " + (p.pais === "UY" ? "Uruguay" : "Argentina") + ": " +
        (cn.alias || "(sin alias)") + (cn.cvu ? " · " + cn.cvu : "") + (cn.titular ? " · " + cn.titular : "")));
    const c = p.comprador || {};
    div.appendChild(detalle("Comprador: " + (c.nombre || "-") + " · " + (c.email || "-") + (c.telefono ? " · " + c.telefono : "")));
    div.appendChild(detalle("Vendedor(es): " + (p.vendedores || []).join(", ")));
    div.appendChild(detalle("Productos: " + (p.items || []).join(" · ")));
    const src = srcSeguro(p.comprobante);
    if (src) {
        const a = el("a", "comprobante"); a.href = src; a.target = "_blank"; a.rel = "noopener noreferrer";
        const img = document.createElement("img"); img.src = src; img.alt = "Comprobante de pago"; img.loading = "lazy";
        a.appendChild(img); div.appendChild(a);
    } else { div.appendChild(detalle("(sin imagen de comprobante)")); }

    const acciones = el("div", "acciones");
    const si = el("button", "si", "✅ Confirmar pago");
    const no = el("button", "no", "❌ Rechazar");
    si.onclick = async function () {
        if (!confirm("¿Confirmás que recibiste " + plata(p.pais, p.total) + " por el pedido " + p.numeroPedido + "?\nEl vendedor va a ver el pedido y se le pide su cuenta.")) return;
        si.disabled = no.disabled = true;
        const r = await api("/api/admin/pagos-temporal/resolver", { numeroPedido: p.numeroPedido, decision: "confirmar" });
        if (!r.ok) { alert(r.error || "No se pudo confirmar."); si.disabled = no.disabled = false; if (r.estado === 409) cargar(); return; }
        cargar();
    };
    no.onclick = async function () {
        const motivo = prompt("Motivo del rechazo (se lo mostramos al comprador):", "No encontramos la transferencia o el monto no coincide.");
        if (motivo === null) return;
        si.disabled = no.disabled = true;
        const r = await api("/api/admin/pagos-temporal/resolver", { numeroPedido: p.numeroPedido, decision: "rechazar", motivo: motivo });
        if (!r.ok) { alert(r.error || "No se pudo rechazar."); si.disabled = no.disabled = false; if (r.estado === 409) cargar(); return; }
        cargar();
    };
    acciones.appendChild(si); acciones.appendChild(no);
    div.appendChild(acciones);
    return div;
}

function tarjetaLiberar(p, ahora) {
    const lista = p.liberarEl <= ahora;
    const div = el("div", "tarjeta" + (p.cancelado ? " cancelada" : (lista && p.cuenta ? " lista" : "")) + (!p.cuenta && !p.cancelado ? " sinCuenta" : ""));
    div.appendChild(el("strong", null, "Pedido " + p.pedidoId));
    if (p.cancelado) {
        const av = el("div", "avisoCancelado", "⚠️ El vendedor canceló este pedido. Hay que devolverle el dinero al comprador.");
        if (p.motivoCancelacion) av.appendChild(el("div", "detalle", "Motivo: " + p.motivoCancelacion));
        div.appendChild(av);
    }
    if (p.reclamo && p.reclamo.estado) {
        const nombres = { solicitado: "pendiente de respuesta", aprobado: "aprobado por el vendedor", rechazado: "rechazado", completado: "completado" };
        div.appendChild(el("div", "avisoReclamo", "📣 Reclamo del comprador (" + (p.reclamo.tipo === "reembolso" ? "reembolso" : "devolución") + "): " + (nombres[p.reclamo.estado] || p.reclamo.estado) + "."));
    }
    const fila = el("div", "detalle");
    fila.appendChild(etiquetaPais(p.pais));
    fila.appendChild(el("span", "etiqueta " + (lista ? "ok" : ""), lista ? "Ya se puede liberar" : "Se libera el " + fecha(p.liberarEl, p.pais)));
    if (!p.cuenta) fila.appendChild(el("span", "etiqueta alerta", "El vendedor todavía no cargó su cuenta"));
    div.appendChild(fila);
    div.appendChild(el("div", "monto", plata(p.pais, p.total)));
    div.appendChild(detalle("Vendedor: " + (p.vendedorNombre || "-") + " · Comprador: " + (p.compradorNombre || "-") + " · Estado del pedido: " + (p.estadoPedido || "-")));
    div.appendChild(el("div", "cuentaNivan", "Transferir a (" + (p.rotuloCuenta || "CVU") + " / alias): " + (p.cuenta || "— sin cargar —")));
    const acciones = el("div", "acciones");
    const liberar = el("button", "si", "💸 Ya transferí al vendedor");
    const devolver = el("button", "no", "↩️ Devolver al comprador");
    liberar.disabled = !p.cuenta || !!p.cancelado;
    if (p.cancelado) liberar.title = "Pedido cancelado: no se libera al vendedor";
    liberar.onclick = async function () {
        const reclamoAbierto = p.reclamo && p.reclamo.estado && p.reclamo.estado !== "rechazado";
        if (reclamoAbierto && !confirm("Este pedido tiene un reclamo del comprador. ¿Liberar igual el dinero al vendedor?")) return;
        if (!lista && !confirm("Todavía no pasaron los días de seguridad (se libera el " + fecha(p.liberarEl, p.pais) + "). ¿Marcarlo como liberado igual?")) return;
        if (!confirm("¿Ya le transferiste " + plata(p.pais, p.total) + " a " + p.cuenta + "? Se le avisa al vendedor y no se puede deshacer.")) return;
        liberar.disabled = devolver.disabled = true;
        const r = await api("/api/admin/pagos-temporal/cerrar", { pedidoId: p.pedidoId, accion: "liberado", forzar: !!reclamoAbierto });
        if (!r.ok) { alert(r.error || "No se pudo marcar."); liberar.disabled = devolver.disabled = false; return; }
        cargar();
    };
    devolver.onclick = async function () {
        if (!confirm("¿Ya le devolviste " + plata(p.pais, p.total) + " al comprador (" + (p.compradorNombre || "-") + ")? Se le avisa y no se puede deshacer.")) return;
        liberar.disabled = devolver.disabled = true;
        const r = await api("/api/admin/pagos-temporal/cerrar", { pedidoId: p.pedidoId, accion: "devuelto" });
        if (!r.ok) { alert(r.error || "No se pudo marcar."); liberar.disabled = devolver.disabled = false; return; }
        cargar();
    };
    acciones.appendChild(liberar); acciones.appendChild(devolver);
    div.appendChild(acciones);
    return div;
}

cargar();
