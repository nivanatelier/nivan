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
const listaPendientes = document.getElementById("listaPendientes"), listaLiberar = document.getElementById("listaLiberar"), listaPremium = document.getElementById("listaPremium");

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
function fecha(ms, pais) {
    return new Date(ms).toLocaleDateString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric" });
}
// Convierte lo que escribe la persona ("12.500", "12500,50", "$ 12,500") en número. Devuelve null si no hay un monto.
function montoDeTexto(t) {
    let s = String(t || "").replace(/[^\d.,]/g, "");
    if (!/\d/.test(s)) return null;
    const c = s.lastIndexOf(","), d = s.lastIndexOf(".");
    if (c >= 0 && d >= 0) {
        const dec = Math.max(c, d);
        s = s.slice(0, dec).replace(/[.,]/g, "") + "." + s.slice(dec + 1);
    } else if (c >= 0 || d >= 0) {
        const sep = c >= 0 ? "," : ".", partes = s.split(sep);
        const miles = partes.length > 2 || partes[1].length === 3;
        s = miles ? partes.join("") : partes[0] + "." + partes[1];
    }
    const n = Number(s);
    return isFinite(n) ? n : null;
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
    listaPendientes.textContent = ""; listaLiberar.textContent = ""; listaPremium.textContent = "";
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
    const pr = await api("/api/admin/premium/lista");
    if (pr.ok) {
        if (!pr.pendientes.length) listaPremium.appendChild(el("p", "aviso", "No hay pagos de planes pendientes."));
        pr.pendientes.forEach(function (p) { listaPremium.appendChild(tarjetaPremium(p)); });
    }
}

const NOMBRES_PLAN = { vidriera: "Vidriera", vidriera3d: "Vidriera 3D", destacada: "Tienda destacada" };
function tarjetaPremium(p) {
    const div = el("div", "tarjeta");
    const accion = p.tipo === "mejorar" ? "Mejorar a " : p.tipo === "renovar" ? "Renovar " : "Contratar ";
    div.appendChild(el("strong", null, accion + (NOMBRES_PLAN[p.plan] || p.plan) + " · " + (p.periodo === "anual" ? "anual" : "mensual")));
    const fila = el("div", "detalle");
    fila.appendChild(etiquetaPais(p.pais));
    fila.appendChild(document.createTextNode("Comprobante enviado el " + fechaHora(p.comprobanteEn, p.pais)));
    div.appendChild(fila);
    div.appendChild(el("div", "monto", plata(p.pais, p.monto)));
    const cn = p.cuentaNivan || {};
    div.appendChild(el("div", "cuentaNivan", "Tiene que haber llegado a la cuenta de NIVAN de " + (p.pais === "UY" ? "Uruguay" : "Argentina") + ": " + (cn.alias || "(sin alias)") + (cn.cvu ? " · " + cn.cvu : "")));
    const u = p.usuario || {};
    div.appendChild(detalle("Vendedor: " + (u.nombre || "-") + " · " + (u.email || "-")));
    const src = srcSeguro(p.comprobante);
    if (src) {
        const a = el("a", "comprobante"); a.href = src; a.target = "_blank"; a.rel = "noopener noreferrer";
        const img = document.createElement("img"); img.src = src; img.alt = "Comprobante de pago"; img.loading = "lazy";
        a.appendChild(img); div.appendChild(a);
    } else { div.appendChild(detalle("(sin imagen de comprobante)")); }
    const acciones = el("div", "acciones");
    const si = el("button", "si", "✅ Confirmar y activar plan");
    const no = el("button", "no", "❌ Rechazar");
    si.onclick = async function () {
        const visto = prompt("Abrí tu banco y fijate lo que llegó a la cuenta de NIVAN de " + (p.pais === "UY" ? "Uruguay" : "Argentina") + " de " + (u.email || "este vendedor") + ".\nEscribí el monto que ves:");
        if (visto === null) return;
        const montoVisto = montoDeTexto(visto);
        if (montoVisto === null || Math.abs(montoVisto - Number(p.monto)) > 0.009) {
            alert("No coincide. El plan es de " + plata(p.pais, p.monto) + " y escribiste \"" + visto + "\".\nSi llegó otro monto o no llegó nada, rechazá el comprobante.");
            return;
        }
        si.disabled = no.disabled = true;
        const r = await api("/api/admin/premium/resolver", { pagoId: p.pagoId, decision: "confirmar" });
        if (!r.ok) { alert(r.error || "No se pudo confirmar."); si.disabled = no.disabled = false; if (r.estado === 409) cargar(); return; }
        cargar();
    };
    no.onclick = async function () {
        const motivo = prompt("Motivo del rechazo (se lo mostramos al vendedor):", "No encontramos la transferencia o el monto no coincide.");
        if (motivo === null) return;
        si.disabled = no.disabled = true;
        const r = await api("/api/admin/premium/resolver", { pagoId: p.pagoId, decision: "rechazar", motivo: motivo });
        if (!r.ok) { alert(r.error || "No se pudo rechazar."); si.disabled = no.disabled = false; if (r.estado === 409) cargar(); return; }
        cargar();
    };
    acciones.appendChild(si); acciones.appendChild(no);
    div.appendChild(acciones);
    return div;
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
        // Para confirmar hay que mirar el banco y escribir el monto que llegó; si no coincide con el del pedido, no se confirma.
        const visto = prompt("Abrí tu banco y fijate lo que llegó a la cuenta de NIVAN de " + (p.pais === "UY" ? "Uruguay" : "Argentina") + " por el pedido " + p.numeroPedido + ".\nEscribí el monto que ves:");
        if (visto === null) return;
        const montoVisto = montoDeTexto(visto);
        if (montoVisto === null || Math.abs(montoVisto - Number(p.total)) > 0.009) {
            alert("No coincide. El pedido es de " + plata(p.pais, p.total) + " y escribiste \"" + visto + "\".\nSi en tu banco llegó otro monto o no llegó nada, rechazá el comprobante.");
            return;
        }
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

function leerArchivo(archivo) {
    return new Promise(function (ok, mal) {
        const l = new FileReader();
        l.onload = function () { ok(l.result); };
        l.onerror = function () { mal(new Error("No se pudo leer el archivo.")); };
        l.readAsDataURL(archivo);
    });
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
        const nombres = { solicitado: "pendiente de respuesta", aprobado: "aprobado por el vendedor", escalado: "lo está revisando NIVAN", rechazado: "rechazado", cancelado: "cancelado", completado: "completado" };
        div.appendChild(el("div", "avisoReclamo", "📣 Reclamo del comprador (" + (p.reclamo.tipo === "reembolso" ? "reembolso" : "devolución") + "): " + (nombres[p.reclamo.estado] || p.reclamo.estado) + "."));
        // HISTORIAL-DEVOLUCIONES: qué escribió en este reclamo y todos sus reclamos anteriores
        if (p.reclamo.motivo) div.appendChild(detalle("Motivo del reclamo: " + p.reclamo.motivo));
        div.appendChild(el("div", "histItem", p.reclamo.comentario ? "💬 Comentario del comprador: " + p.reclamo.comentario : "💬 No escribió comentario."));
        if (p.reclamo.respuesta) div.appendChild(el("div", "histItem", "↪️ Respuesta del vendedor: " + p.reclamo.respuesta));
        if (p.compradorId) {
            const caja = el("div", "histCajaAuto");
            div.appendChild(caja);
            cargarHistorial({ usuarioId: p.compradorId }, caja, p.pedidoId);
        }
    }
    const fila = el("div", "detalle");
    fila.appendChild(etiquetaPais(p.pais));
    fila.appendChild(el("span", "etiqueta " + (lista ? "ok" : ""), lista ? "Ya se puede liberar" : "Se libera el " + fecha(p.liberarEl, p.pais)));
    if (!p.cuenta) fila.appendChild(el("span", "etiqueta alerta", "El vendedor todavía no cargó su cuenta"));
    div.appendChild(fila);
    if (p.cancelado) {
        div.appendChild(el("div", "monto", plata(p.pais, p.total)));
    } else {
        div.appendChild(el("div", "monto", "Transferir " + plata(p.pais, p.neto)));
        if (p.envioReconocido > 0) {
            // ENVÍOS: la comisión es solo sobre los productos; además se le devuelve el envío que pagó el vendedor.
            div.appendChild(detalle("Total que pagó el comprador " + plata(p.pais, p.total) + " · productos " + plata(p.pais, p.productos) + " − comisión de NIVAN " + p.comisionPorcentaje + "% (" + plata(p.pais, p.comision) + ") + envío " + plata(p.pais, p.envioReconocido)));
            div.appendChild(detalle("📦 Envío " + (p.envioTipo === "correo" ? "por Correo Uruguayo" : (p.envioTipo === "sucursal" ? "a sucursal" : "a domicilio") + (p.pais === "UY" ? " (Correo Uruguayo)" : "")) + (p.envioGratis ? " — gratis para el comprador: lo cubre NIVAN" : " — lo pagó el comprador")));
        } else {
            div.appendChild(detalle("Total del pedido " + plata(p.pais, p.total) + " − comisión de NIVAN " + p.comisionPorcentaje + "% (" + plata(p.pais, p.comision) + ")"));
        }
    }
    div.appendChild(detalle("Vendedor: " + (p.vendedorNombre || "-") + " · Comprador: " + (p.compradorNombre || "-") + " · Estado del pedido: " + (p.estadoPedido || "-")));
    div.appendChild(el("div", "cuentaNivan", "Transferir a (" + (p.rotuloCuenta || "CVU") + " / alias): " + (p.cuenta || "— sin cargar —")));
    const campoComp = el("div", "detalle");
    campoComp.appendChild(el("span", null, "📎 Comprobante de la transferencia (PDF o imagen, opcional): "));
    const archivo = document.createElement("input");
    archivo.type = "file";
    archivo.accept = "application/pdf,image/png,image/jpeg,image/webp";
    campoComp.appendChild(archivo);
    div.appendChild(campoComp);
    const acciones = el("div", "acciones");
    const liberar = el("button", "si", "💸 Ya transferí al vendedor");
    const devolver = el("button", "no", "↩️ Devolver al comprador");
    liberar.disabled = !p.cuenta || !!p.cancelado;
    if (p.cancelado) liberar.title = "Pedido cancelado: no se libera al vendedor";
    liberar.onclick = async function () {
        const reclamoAbierto = p.reclamo && p.reclamo.estado && p.reclamo.estado !== "rechazado" && p.reclamo.estado !== "cancelado";
        if (reclamoAbierto && !confirm("Este pedido tiene un reclamo del comprador. ¿Liberar igual el dinero al vendedor?")) return;
        if (!lista && !confirm("Todavía no pasaron los días de seguridad (se libera el " + fecha(p.liberarEl, p.pais) + "). ¿Marcarlo como liberado igual?")) return;
        if (!confirm("¿Ya le transferiste " + plata(p.pais, p.neto) + " a " + p.cuenta + "?\n(" + (p.envioReconocido > 0 ? "Productos " + plata(p.pais, p.productos) + " menos la comisión del " + p.comisionPorcentaje + "%: " + plata(p.pais, p.comision) + ", más " + plata(p.pais, p.envioReconocido) + " del envío" : "Total " + plata(p.pais, p.total) + " menos la comisión del " + p.comisionPorcentaje + "%: " + plata(p.pais, p.comision)) + ")\nSe le avisa al vendedor y no se puede deshacer.")) return;
        let comprobante = "";
        const arch = archivo.files && archivo.files[0];
        if (arch) {
            if (arch.size > 5 * 1024 * 1024) { alert("El archivo pesa más de 5 MB."); return; }
            if (!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(arch.type)) { alert("Tiene que ser PDF, JPG, PNG o WebP."); return; }
            try { comprobante = await leerArchivo(arch); } catch (e) { alert(e.message); return; }
        }
        liberar.disabled = devolver.disabled = true;
        const r = await api("/api/admin/pagos-temporal/cerrar", { pedidoId: p.pedidoId, accion: "liberado", forzar: !!reclamoAbierto, comprobante: comprobante });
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

// ---- HISTORIAL-DEVOLUCIONES: todo lo que viene del servidor se escribe con textContent ----
const NOMBRES_ESTADO_RECLAMO = { solicitado: "pendiente de respuesta", aprobado: "aprobado", escalado: "lo revisa NIVAN", rechazado: "rechazado", cancelado: "cancelado", completado: "completado" };
function itemHistorial(x) {
    const d = el("div", "histItem");
    d.appendChild(el("strong", null, (x.tipo === "reembolso" ? "Reembolso" : "Devolución") + " · " + (NOMBRES_ESTADO_RECLAMO[x.estado] || x.estado || "-")));
    d.appendChild(detalle("Pedido " + (x.numeroPedido || x.pedidoId) + " · " + fecha(x.fechaReclamo || x.fechaPedido, x.pais) + " · " + plata(x.pais, x.total) + " · Vendedor: " + (x.vendedorNombre || "-")));
    if (x.productos && x.productos.length) d.appendChild(detalle("Productos: " + x.productos.join(", ")));
    d.appendChild(detalle("Motivo: " + (x.motivo || "-")));
    d.appendChild(el("div", "coment", x.comentario ? "💬 Comentario del comprador: " + x.comentario : "💬 No escribió comentario."));
    if (x.respuestaVendedor) d.appendChild(el("div", "resp", "↪️ Respuesta del vendedor: " + x.respuestaVendedor));
    return d;
}
// idPedidoActual: en la tarjeta de un pedido, ese reclamo se marca para no confundirlo con los anteriores.
function dibujarHistorial(h, contenedor, idPedidoActual) {
    contenedor.textContent = "";
    const r = h.resumen, caja = el("div", "histCaja" + (r.alerta ? " alerta" : ""));
    caja.appendChild(el("strong", null, "Historial de devoluciones de " + (h.cuenta.nombre || "-")));
    caja.appendChild(detalle((h.cuenta.email || "") + (h.cuenta.idPublico ? " · ID " + h.cuenta.idPublico : "")));
    const res = el("div", "histResumen");
    [["Compras", r.compras], ["Reclamos", r.reclamos + " (" + r.porcentaje + "% de sus compras)"], ["Aprobados", r.aprobados], ["Rechazados", r.rechazados], ["Cancelados", r.cancelados || 0], ["Pendientes", r.pendientes], ["Últimos 90 días", r.ultimos90dias]]
        .forEach(function (par) { res.appendChild(el("span", "num", par[0] + ": " + par[1])); });
    caja.appendChild(res);
    if (r.alerta) caja.appendChild(el("div", "histAlerta", "⚠️ Tiene varios reclamos o una proporción alta sobre sus compras. Mirá los comentarios de abajo antes de decidir (es una señal para revisar, no una prueba)."));
    const otros = h.reclamos.filter(function (x) { return x.pedidoId !== idPedidoActual; });
    if (!h.reclamos.length) caja.appendChild(detalle("Todavía no hizo ningún reclamo."));
    else if (idPedidoActual && !otros.length) caja.appendChild(detalle("Este es su único reclamo hasta ahora."));
    else caja.appendChild(el("strong", null, idPedidoActual ? "Sus otros reclamos" : "Todos sus reclamos"));
    (idPedidoActual ? otros : h.reclamos).forEach(function (x) { caja.appendChild(itemHistorial(x)); });
    contenedor.appendChild(caja);
}
async function cargarHistorial(cuerpo, contenedor, idPedidoActual) {
    contenedor.textContent = "Cargando historial…";
    const r = await api("/api/admin/historial-devoluciones", cuerpo);
    contenedor.textContent = "";
    if (!r.ok) { contenedor.appendChild(el("p", "aviso", r.error || "No se pudo cargar el historial.")); return; }
    if (r.coincidencias) {
        contenedor.appendChild(el("p", "aviso", "Encontramos varias personas. Elegí una:"));
        r.coincidencias.forEach(function (c) {
            const b = el("button", "botonCoincidencia", (c.nombre || "-") + " · " + (c.email || "") + (c.idPublico ? " · ID " + c.idPublico : ""));
            b.type = "button";
            b.onclick = function () { cargarHistorial({ usuarioId: c.id }, contenedor, idPedidoActual); };
            contenedor.appendChild(b);
        });
        return;
    }
    dibujarHistorial(r, contenedor, idPedidoActual);
}
document.getElementById("formHistorial").addEventListener("submit", function (e) {
    e.preventDefault();
    const t = document.getElementById("textoHistorial").value.trim();
    if (t.length >= 2) cargarHistorial({ texto: t }, document.getElementById("resultadoHistorial"), "");
});

cargar();
