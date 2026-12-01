// DEVOLUCIONES: panel para que las personas de Nivan resuelvan devoluciones que el vendedor no resolvió.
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
const listaEscalados = document.getElementById("listaEscalados"), listaEnCurso = document.getElementById("listaEnCurso");

function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
}
function detalle(texto) { return el("div", "detalle", texto); }
function plata(pais, n) { return (pais === "UY" ? "$U " : "$ ") + Number(n || 0).toLocaleString(pais === "UY" ? "es-UY" : "es-AR", { maximumFractionDigits: 2 }); }
function fechaHora(ms, pais) {
    return new Date(ms).toLocaleString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires" });
}
function etiquetaPais(pais) { return el("span", "etiqueta " + (pais === "UY" ? "uy" : "ar"), pais === "UY" ? "Uruguay" : "Argentina"); }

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
    listaEscalados.textContent = ""; listaEnCurso.textContent = "";
    formClave.hidden = true; barra.hidden = true; contenido.hidden = true;
    const r = await api("/api/admin/reclamos/lista");
    if (r.estado === 423) { estado.textContent = "Panel bloqueado."; formClave.hidden = false; document.getElementById("clave").focus(); return; }
    if (r.estado === 401) { estado.textContent = "Primero iniciá sesión en la app de Nivan con tu cuenta de administradora y volvé a esta página."; return; }
    if (r.estado === 403) { estado.textContent = "Esta cuenta no tiene permiso para ver las devoluciones."; return; }
    if (!r.ok) { estado.textContent = r.error || "Error."; return; }
    barra.hidden = false; contenido.hidden = false;
    const escalados = r.casos.filter(function (c) { return c.estado === "escalado"; });
    const enCurso = r.casos.filter(function (c) { return c.estado !== "escalado"; });
    estado.textContent = escalados.length + " devolución(es) para resolver por NIVAN · " + enCurso.length + " todavía con el vendedor · el vendedor tiene " + r.horasRespuesta + " horas para responder";
    if (!escalados.length) listaEscalados.appendChild(el("p", "aviso", "No hay devoluciones esperando a NIVAN."));
    escalados.forEach(function (c) { listaEscalados.appendChild(tarjeta(c)); });
    if (!enCurso.length) listaEnCurso.appendChild(el("p", "aviso", "No hay devoluciones en curso."));
    enCurso.forEach(function (c) { listaEnCurso.appendChild(tarjeta(c)); });
}

const TEXTO_ESTADO = { solicitado: "Esperando al vendedor", aprobado: "Aceptada por el vendedor", escalado: "Para resolver por NIVAN" };
const TEXTO_MOTIVO_ESCALADO = { sin_respuesta: "El vendedor no respondió a tiempo.", rechazo: "El vendedor no aceptó la devolución." };

function tarjeta(c) {
    const div = el("div", "tarjeta " + c.estado);
    const cab = el("div", "detalle");
    cab.appendChild(etiquetaPais(c.pais));
    cab.appendChild(el("span", "etiqueta " + (c.estado === "escalado" ? "alerta" : c.estado === "aprobado" ? "ok" : ""), TEXTO_ESTADO[c.estado] || c.estado));
    cab.appendChild(document.createTextNode((c.tipo === "reembolso" ? "Reembolso" : "Devolución") + " · pedido " + c.numeroPedido));
    div.appendChild(cab);
    div.appendChild(el("strong", "", plata(c.pais, c.total) + " · " + (c.items.join(", ") || "Pedido")));
    div.appendChild(el("div", "motivo", "Motivo del comprador: " + c.motivo + (c.comentario ? " — " + c.comentario : "")));
    if (c.respuestaVendedor) div.appendChild(el("div", "motivo", "Respuesta del vendedor: " + c.respuestaVendedor));
    if (c.estado === "escalado") div.appendChild(detalle("Pasó a NIVAN el " + fechaHora(c.escaladoEn, c.pais) + ". " + (TEXTO_MOTIVO_ESCALADO[c.motivoEscalado] || "")));
    else if (c.estado === "solicitado") div.appendChild(detalle("El vendedor tiene tiempo hasta el " + fechaHora(c.venceEl, c.pais) + "."));
    div.appendChild(detalle("Pedida el " + fechaHora(c.creadoEn, c.pais)));
    div.appendChild(detalle("Comprador: " + (c.comprador.nombre || "-") + " · " + (c.comprador.email || "-") + (c.comprador.telefono ? " · " + c.comprador.telefono : "")));
    div.appendChild(detalle("Vendedor: " + (c.vendedor.nombre || "-") + " · Estado del pedido: " + (c.estadoPedido || "-")));
    if (c.pago && c.pago.estado === "confirmado" && !c.pago.liberado && !c.pago.devuelto) div.appendChild(detalle("💰 El dinero de este pedido todavía lo tiene NIVAN: no se libera al vendedor mientras la devolución siga abierta."));
    const hist = el("div", "detalle");
    const verHist = el("button", "gris", "Ver historial del comprador");
    verHist.onclick = async function () {
        verHist.disabled = true;
        const h = await api("/api/admin/historial-devoluciones", { usuarioId: c.comprador.id });
        verHist.disabled = false;
        if (!h.ok) { hist.textContent = h.error || "No se pudo cargar el historial."; return; }
        const r = h.resumen;
        hist.textContent = "Compras: " + r.compras + " · Reclamos: " + r.reclamos + " (" + r.porcentaje + "% de sus compras) · Aprobados: " + r.aprobados + " · Rechazados: " + r.rechazados +
            " · Cancelados: " + (r.cancelados || 0) + " · Pendientes: " + r.pendientes + (r.alerta ? " · ⚠️ Tiene varios reclamos o una proporción alta sobre sus compras: es una señal para mirar con atención, no una prueba." : "");
    };
    const acciones = el("div", "acciones");
    acciones.appendChild(verHist);
    if (c.estado !== "aprobado") {
        const aprobar = el("button", "si", "Aprobar devolución");
        aprobar.onclick = async function () {
            const msg = prompt("Mensaje para el comprador y el vendedor (opcional):", "");
            if (msg === null) return;
            aprobar.disabled = true;
            const r = await api("/api/admin/reclamos/resolver", { pedidoId: c.pedidoId, accion: "aprobar", mensaje: msg });
            if (!r.ok) { alert(r.error || "No se pudo aprobar."); aprobar.disabled = false; return; }
            cargar();
        };
        acciones.appendChild(aprobar);
    }
    const cancelar = el("button", "no", "Cancelar devolución");
    cancelar.onclick = async function () {
        const msg = prompt("¿Por qué la cancelás? Se lo mostramos al comprador y al vendedor:", "");
        if (msg === null) return;
        if (msg.trim().length < 5) { alert("Escribí el motivo."); return; }
        cancelar.disabled = true;
        const r = await api("/api/admin/reclamos/resolver", { pedidoId: c.pedidoId, accion: "cancelar", mensaje: msg });
        if (!r.ok) { alert(r.error || "No se pudo cancelar."); cancelar.disabled = false; return; }
        cargar();
    };
    acciones.appendChild(cancelar);
    div.appendChild(acciones);
    div.appendChild(hist);
    return div;
}

cargar();
