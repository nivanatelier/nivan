// ==============================
// NIVAN · PAGOS TEMPORAL (pantallas)
// ==============================
// TEMPORAL: transferencia manual a un alias/CVU de NIVAN. Para sacarlo, ver el encabezado de backend/pagos-temporal.js
// (y buscar "PAGOS-TEMPORAL" en index.html, js/02-pedidos.js, js/05-seguidores-feed.js y js/25-gestion-pedidos.js).
//
// Qué hace en la app:
//   1. Checkout: si el servidor tiene el pago temporal activo, el único método es "Transferencia".
//   2. Después de comprar (y en Mis compras): muestra alias/CVU/monto y el botón "Ya pagué" (pide la foto del comprobante).
//   3. Mis ventas / Gestión: el vendedor ve "pago confirmado", la fecha de liberación y carga su CVU o alias.
//   4. Cuando NIVAN confirma el pago, la compra recién se escribe en el chat con el vendedor.
(function () {
    "use strict";

    let datos = null;                 // { pais, paises: { AR: {activo, alias, cvu, titular, banco, rotuloCuenta}, UY: {...} }, diasLiberacion }
    let cargando = false;
    const CLAVE_CHAT = "nivanPagoTempChat";

    function hayCuenta() { return typeof usuarioActual !== "undefined" && usuarioActual && usuarioActual.id; }
    function esc(t) { return typeof escaparHTMLNivan === "function" ? escaparHTMLNivan(t) : String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function aviso(t) { if (typeof mostrarToastNivan === "function") mostrarToastNivan(t, 5000); else alert(t); }
    function paisPedido(p) { return p && p.pais === "UY" ? "UY" : "AR"; }
    function fecha(ms, pais) { return new Date(ms).toLocaleDateString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric" }); }
    function limiteTexto(ms, pais) { return new Date(ms).toLocaleString(pais === "UY" ? "es-UY" : "es-AR", { timeZone: pais === "UY" ? "America/Montevideo" : "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " h"; }
    // Cuenta de NIVAN del país indicado (Argentina y Uruguay tienen alias distintos).
    function cuentaDe(pais) { return datos && datos.paises ? datos.paises[pais === "UY" ? "UY" : "AR"] : null; }
    // El país del checkout es el mismo con el que se crea el pedido (05-seguidores-feed.js: paisNivan() || "AR").
    function paisDeLaCuenta() { return (typeof paisNivan === "function" && paisNivan() === "UY") ? "UY" : "AR"; }
    function plata(p, n) { return simboloMonedaNivan(p.pais) + formatearDineroNivan(n); }
    function idSeguro(t) { return String(t).replace(/[^A-Za-z0-9_-]/g, ""); }

    window.pagoTemporalActivoNivan = function (pais) { const c = cuentaDe(pais || paisDeLaCuenta()); return !!(c && c.activo); };

    // ---- Datos de la cuenta de NIVAN ----
    let promesaDatos = null;
    function cargarDatos() {
        if (datos) return Promise.resolve(datos);
        if (!hayCuenta()) return Promise.resolve(null);
        // Si ya hay una carga en curso, todos esperan a la misma y se redibuja al terminar (antes quedaba en "Cargando…").
        if (promesaDatos) return promesaDatos;
        cargando = true;
        promesaDatos = (async function () {
            try {
                const r = await apiNivan("/api/pagos-temporal/datos?pais=" + paisDeLaCuenta());
                if (r.ok) { datos = r; aplicarCheckout(); refrescarVistas(); }
            } catch (e) {
            } finally { cargando = false; promesaDatos = null; }
            return datos;
        })();
        return promesaDatos;
    }

    // ---- 1) Checkout: solo transferencia ----
    // Aviso de compra protegida: se muestra siempre en el checkout, en Argentina y en Uruguay.
    function asegurarAvisoProtegida() {
        const selPago = document.getElementById("pagoCompra");
        if (!selPago || document.getElementById("avisoProtegidaPagoNivan")) return;
        const aviso = document.createElement("div");
        aviso.id = "avisoProtegidaPagoNivan";
        aviso.className = "avisoProtegidaPagoNivan";
        aviso.innerHTML = "<span aria-hidden=\"true\">🛡️</span><p>Tu compra está protegida por nosotros: podés solicitar una devolución o reembolso por algún problema con el producto.</p>";
        selPago.parentNode.appendChild(aviso);
    }

    function aplicarCheckout() {
        asegurarAvisoProtegida();
        const sel = document.getElementById("pagoCompra");
        const cuenta = cuentaDe(paisDeLaCuenta());
        if (!sel || !cuenta || !cuenta.activo) return;
        const envioSel = document.getElementById("envioCompra");
        if (envioSel && document.activeElement === envioSel) return;   // el desplegable de envío está abierto
        Array.prototype.forEach.call(sel.options, function (o) {
            if (o.value === "Transferencia") { if (o.textContent !== "Transferencia bancaria (alias de NIVAN)") o.textContent = "Transferencia bancaria (alias de NIVAN)"; }
            else if (o.value !== "") { if (!o.disabled) o.disabled = true; if (!o.hidden) o.hidden = true; }
        });
        if (sel.value !== "Transferencia") sel.value = "Transferencia";
        if (!sel.disabled) sel.disabled = true;
        if (!document.getElementById("notaPagoTempNivan")) {
            const nota = document.createElement("small");
            nota.id = "notaPagoTempNivan";
            nota.className = "notaPagoTempNivan";
            nota.textContent = "Pagás por transferencia a la cuenta de NIVAN. Cuando confirmes la compra te mostramos el alias. Tu pedido se confirma al verificar el pago.";
            // La nota va antes del aviso de compra protegida.
            sel.parentNode.insertBefore(nota, document.getElementById("avisoProtegidaPagoNivan"));
        }

    }

    // ---- 2) Bloque de pago dentro de cada pedido ----
    function filaCopiable(rotulo, valor) {
        if (!valor) return "";
        return `<div class="filaPagoTempNivan"><span>${esc(rotulo)}</span><b>${esc(valor)}</b>` +
            `<button type="button" onclick="copiarPagoTemporalNivan('${esc(String(valor).replace(/'/g, ""))}')">Copiar</button></div>`;
    }

    function bloqueComprador(p, pt) {
        const total = plata(p, pt.totalGrupo != null ? pt.totalGrupo : p.total);
        const num = idSeguro(p.numeroPedido || p.id);
        const pais = paisPedido(p), cuenta = cuentaDe(pais);
        if (pt.estado === "verificando") {
            return `<div class="pagoTempNivan verificando"><strong>⏳ Estamos verificando tu pago</strong><p>Recibimos tu comprobante. En pocos minutos lo confirmamos y tu pedido queda confirmado.</p></div>`;
        }
        if (pt.estado === "confirmado") {
            const extra = pt.liberado || pt.devuelto || !(Number(pt.liberarEl) > 0) ? ""
                : `<p>NIVAN retiene tu dinero hasta el <b>${fecha(pt.liberarEl, pais)}</b>. Hasta esa fecha podés pedir una devolución o un reembolso desde Mis compras. Después, el dinero se le libera al vendedor y ya no podés reclamar.</p>`;
            return `<div class="pagoTempNivan confirmado"><strong>✅ Pago confirmado</strong>${extra}</div>`;
        }
        if (pt.estado === "vencido") {
            return `<div class="pagoTempNivan"><strong>⌛ Pedido cancelado por falta de pago</strong><p>No recibimos tu comprobante dentro de las ${esc(pt.horasLimite || 24)} horas. Si todavía lo querés, hacé una nueva compra.</p></div>`;
        }
        const rechazo = pt.estado === "rechazado"
            ? `<p class="rechazoPagoTempNivan">⚠️ No pudimos verificar tu pago${pt.motivo ? ": " + esc(pt.motivo) : "."}</p>` : "";
        if (!datos || !cuentaDe(paisPedido(p))) { cargarDatos().then(function () { if (datos) refrescarVistas(); }); return `<div class="pagoTempNivan"><strong>💳 Pago por transferencia</strong><p>Cargando los datos de pago…</p></div>`; }
        const varios = pt.totalGrupo != null && Number(pt.totalGrupo) !== Number(p.total)
            ? `<p class="notaPagoTempNivan">Este pago cubre toda tu compra ${esc(num)} (varios vendedores).</p>` : "";
        return `<div class="pagoTempNivan">
            <strong>💳 ${pt.estado === "rechazado" ? "Volvé a subir tu comprobante" : "Pagá por transferencia"}</strong>
            ${rechazo}
            <p>Transferí <b>${total}</b> a esta cuenta de NIVAN:</p>
            ${filaCopiable("Alias", cuenta.alias)}
            ${filaCopiable(cuenta.rotuloCuenta || "CVU", cuenta.cvu)}
            ${cuenta.titular ? `<p class="notaPagoTempNivan">Titular: ${esc(cuenta.titular)}${cuenta.banco ? " · " + esc(cuenta.banco) : ""}</p>` : ""}
            ${varios}
            <p class="notaPagoTempNivan">Cuando transfieras, tocá “Ya pagué” y subí la foto o captura del comprobante.</p>
            ${pt.venceEl ? `<p class="notaPagoTempNivan">⏰ Tenés tiempo hasta el ${esc(limiteTexto(pt.venceEl, pais))}. Si no pagás, el pedido se cancela solo.</p>` : ""}
            <button type="button" class="accionPedidoNivan botonYaPagueNivan" onclick="subirComprobanteTemporalNivan('${num}', this)">✅ Ya pagué</button>
        </div>`;
    }

    // Explica de dónde sale el monto que cobra el vendedor: total del pedido menos la comisión de NIVAN.
    function detalleComisionNivan(p, pt) {
        if (pt.comisionMonto == null || pt.netoMonto == null) return "";
        // ENVÍOS: la comisión es solo sobre los productos; el envío que pagó el vendedor se le devuelve aparte.
        if (pt.envioReconocido > 0) {
            return `<p class="notaPagoTempNivan">Productos ${plata(p, pt.productosMonto)} − comisión de NIVAN ${esc(pt.comisionPorcentaje || "")}% (${plata(p, pt.comisionMonto)}) + envío que pagaste ${plata(p, pt.envioReconocido)} = ${plata(p, pt.netoMonto)}.</p>
            <p class="notaPagoTempNivan">La comisión es lo que NIVAN cobra por cada venta hecha en la app, como figura en los términos y condiciones.</p>`;
        }
        return `<p class="notaPagoTempNivan">Total del pedido ${plata(p, p.total)} − comisión de NIVAN ${esc(pt.comisionPorcentaje || "")}% (${plata(p, pt.comisionMonto)}) = ${plata(p, pt.netoMonto)}.</p>
            <p class="notaPagoTempNivan">La comisión es lo que NIVAN cobra por cada venta hecha en la app, como figura en los términos y condiciones.${p.envioTipo && p.envioGratis ? " Este pedido tuvo envío gratis y corrió por tu cuenta." : ""}</p>`;
    }

    // Lo que escribió el vendedor en el campo de cobro y si dejó el cartel abierto o cerrado, por pedido.
    const CLAVE_BORRADOR_COBRO = "nivanCobroBorrador", CLAVE_ABIERTO_COBRO = "nivanCobroAbierto";
    function leerMapaCobro(c) { try { const v = JSON.parse(localStorage.getItem(c) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
    function ponerMapaCobro(c, id, valor) {
        try {
            const m = leerMapaCobro(c);
            if (valor == null) delete m[id]; else m[id] = valor;
            const claves = Object.keys(m);
            if (claves.length > 100) delete m[claves[0]];
            localStorage.setItem(c, JSON.stringify(m));
        } catch (e) {}
    }

    function bloqueVendedor(p, pt) {
        if (pt.estado !== "confirmado") return "";
        const pais = paisPedido(p), uy = pais === "UY";
        if (pt.liberado) return `<div class="pagoTempNivan confirmado"><strong>💸 Dinero liberado</strong><p>Te transferimos ${pt.netoMonto != null ? "<b>" + plata(p, pt.netoMonto) + "</b>" : "el pago"}${pt.liberadoEn ? " el " + fecha(pt.liberadoEn, pais) : ""}.</p>${detalleComisionNivan(p, pt)}${pt.comprobanteLiberacion ? `<p><a href="${esc(pt.comprobanteLiberacion)}" target="_blank" rel="noopener">📄 Ver comprobante de la transferencia</a></p>` : ""}</div>`;
        if (pt.devuelto) return `<div class="pagoTempNivan"><strong>↩️ Pago devuelto al comprador</strong></div>`;
        const id = idSeguro(p.id);
        const cuenta = (pt.cobro && pt.cobro.cuenta) || "";
        const borrador = leerMapaCobro(CLAVE_BORRADOR_COBRO)[id];                       // lo que escribió y todavía no se guardó (no se pierde si la pantalla se redibuja)
        const valor = borrador != null ? borrador : cuenta;
        const sinGuardar = borrador != null && borrador.trim() !== cuenta;
        const marcaAbierto = leerMapaCobro(CLAVE_ABIERTO_COBRO)[id];
        const abierto = marcaAbierto != null ? !!marcaAbierto : !cuenta;                // sin cuenta cargada se abre solo; con cuenta queda cerrado (se puede abrir y cerrar)
        const estado = sinGuardar
            ? `<p class="notaPagoTempNivan estadoCobroNivan">Se guarda sola cuando terminás de escribir, o tocá el botón.</p>`
            : cuenta
                ? `<p class="notaPagoTempNivan estadoCobroNivan">✔ Cuenta guardada. Podés cambiarla o borrarla hasta que te liberemos el dinero.</p>`
                : `<p class="rechazoPagoTempNivan estadoCobroNivan">Falta que cargues tu ${uy ? "alias o cuenta bancaria" : "CVU o alias"} para poder pagarte.</p>`;
        return `<details class="pagoTempNivan confirmado desplegablePagoNivan" data-pedido="${id}"${abierto ? " open" : ""}>
            <summary><strong>💰 Pago confirmado por NIVAN</strong>${cuenta ? "" : `<span class="faltaCuentaNivan">falta tu ${uy ? "cuenta" : "CVU o alias"}</span>`}</summary>
            <p>Por seguridad, el dinero se te libera el <b>${fecha(pt.liberarEl, pais)}</b>. Lo transferimos ${uy ? "al alias o la cuenta" : "al CVU o alias"} que cargues acá.</p>
            <p class="notaPagoTempNivan">Durante ese mes el comprador puede pedir devoluciones y reembolsos. Pasada la fecha, el comprador ya no puede reclamar.</p>
            ${pt.netoMonto != null ? `<p class="notaPagoTempNivan">Vas a recibir <b>${plata(p, pt.netoMonto)}</b>.</p>` : ""}${detalleComisionNivan(p, pt)}
            ${estado}
            <input type="text" class="campoCobroTempNivan" value="${esc(valor)}" placeholder="${uy ? "Alias o cuenta (podés poner el banco)" : "CVU (22 números) o alias"}" autocomplete="off" autocapitalize="off" maxlength="60">
            <button type="button" class="accionPedidoNivan" onclick="guardarCobroTemporalNivan('${id}', this)">${cuenta ? "Actualizar cuenta" : "Guardar cuenta"}</button>
        </details>`;
    }

    window.bloquePagoTemporalNivan = function (p, modo) {
        try {
            const pt = p && p.pagoTemporal;
            if (!pt) return "";
            return modo === "venta" ? bloqueVendedor(p, pt) : bloqueComprador(p, pt);
        } catch (e) { return ""; }
    };

    function refrescarVistas() {
        try { if (typeof refrescarTrasGestionNivan === "function") refrescarTrasGestionNivan(); } catch (e) {}
        const caja = document.getElementById("pagoTempCheckoutNivan");
        if (caja && caja.dataset.numero) {
            const p = (typeof obtenerPedidosNivan === "function" ? obtenerPedidosNivan() : []).find(function (x) { return String(x.numeroPedido || x.id) === caja.dataset.numero || x.id === caja.dataset.numero; });
            if (p) caja.innerHTML = window.bloquePagoTemporalNivan(p, "compra");
        }
    }

    // ---- Pagos pendientes siempre a la vista en Mis compras ----
    // Si saliste de la pantalla de compra, acá queda el aviso con el pedido que falta pagar.
    function avisoPendientes() {
        const lista = (typeof obtenerPedidosDelPaisNivan === "function" ? obtenerPedidosDelPaisNivan() : []).filter(function (p) {
            return p.pagoTemporal && (p.pagoTemporal.estado === "esperando" || p.pagoTemporal.estado === "rechazado")
                && (typeof esCompradorDelPedidoNivan === "function" ? esCompradorDelPedidoNivan(p) : true);
        });
        if (!lista.length) return "";
        const grupos = {};
        lista.forEach(function (p) { grupos[String(p.numeroPedido || p.id)] = 1; });
        const n = Object.keys(grupos).length;
        return `<div class="pagoTempNivan avisoPendientesNivan"><strong>💳 Tenés ${n} ${n === 1 ? "compra" : "compras"} para pagar</strong><p>Bajá hasta el pedido y tocá “Ya pagué” para subir tu comprobante.</p></div>`;
    }
    const renderMisComprasOriginal = window.renderizarMisCompras;
    if (typeof renderMisComprasOriginal === "function") {
        window.renderizarMisCompras = function () {
            renderMisComprasOriginal.apply(this, arguments);
            try {
                const cont = document.getElementById("listaMisCompras");
                const aviso = avisoPendientes();
                if (cont && aviso) cont.insertAdjacentHTML("afterbegin", aviso);
            } catch (e) {}
        };
    }

    // Se llama desde el checkout, al terminar la compra: agrega el bloque de pago al comprobante.
    window.agregarPagoTemporalAlComprobanteNivan = async function (numeroPedido) {
        await cargarDatos();
        const cont = document.querySelector("#pedidoExitoso .comprobanteNivan");
        if (!cont || !datos) return;
        const p = (typeof obtenerPedidosNivan === "function" ? obtenerPedidosNivan() : []).find(function (x) { return x.numeroPedido === numeroPedido || x.id === numeroPedido; });
        if (!p || !p.pagoTemporal || !cuentaDe(paisPedido(p))) return;
        const caja = document.createElement("div");
        caja.id = "pagoTempCheckoutNivan";
        caja.dataset.numero = numeroPedido;
        caja.innerHTML = window.bloquePagoTemporalNivan(p, "compra");
        const nota = cont.querySelector(".notaComprobante");
        if (nota) cont.insertBefore(caja, nota); else cont.appendChild(caja);
    };

    // ---- Acciones ----
    window.copiarPagoTemporalNivan = function (texto) {
        const listo = function () { aviso("Copiado: " + texto); };
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(texto).then(listo, function () { preguntarNivan("Copiá este dato:", texto); }); return; }
        preguntarNivan("Copiá este dato:", texto);
    };

    // Achica la foto (las del celular pesan varios MB) y la convierte en JPG.
    function comprimirImagen(archivo) {
        return new Promise(function (ok, mal) {
            if (!archivo || !/^image\//.test(archivo.type)) return mal("Elegí una foto o captura del comprobante (imagen).");
            const lector = new FileReader();
            lector.onerror = function () { mal("No se pudo leer la imagen."); };
            lector.onload = function () {
                const img = new Image();
                img.onerror = function () { mal("No se pudo abrir la imagen. Probá con otra."); };
                img.onload = function () {
                    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
                    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
                    const c = document.createElement("canvas");
                    c.width = w; c.height = h;
                    const x = c.getContext("2d");
                    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
                    ok(c.toDataURL("image/jpeg", 0.82));
                };
                img.src = lector.result;
            };
            lector.readAsDataURL(archivo);
        });
    }

    window.comprimirComprobanteNivan = comprimirImagen;   // lo usa también el cobro de planes premium (19-herramientas-premium.js)

    window.subirComprobanteTemporalNivan = function (numeroPedido, boton) {
        if (!hayCuenta()) { alert("Iniciá sesión para continuar."); return; }
        const entrada = document.createElement("input");
        entrada.type = "file";
        entrada.accept = "image/*";
        entrada.style.display = "none";
        document.body.appendChild(entrada);
        entrada.addEventListener("change", async function () {
            const archivo = entrada.files && entrada.files[0];
            entrada.remove();
            if (!archivo) return;
            const texto = boton ? boton.textContent : "";
            if (boton) { boton.disabled = true; boton.textContent = "Subiendo…"; }
            try {
                const foto = await comprimirImagen(archivo);
                const r = await apiNivan("/api/pagos-temporal/comprobante", { numeroPedido: numeroPedido, foto: foto });
                if (!r.ok) { aviso(r.error || "No se pudo enviar el comprobante."); return; }
                if (typeof incorporarPedidosServidorNivan === "function") incorporarPedidosServidorNivan(r.pedidos);
                refrescarVistas();
                aviso("¡Listo! En pocos minutos verificamos tu pago y te confirmamos el pedido.");
            } catch (e) {
                aviso(typeof e === "string" ? e : "No se pudo enviar el comprobante.");
            } finally {
                if (boton && document.body.contains(boton)) { boton.disabled = false; boton.textContent = texto; }
            }
        });
        entrada.click();
    };

    // Manda la cuenta al servidor (vacía = la borra). Sirve para el botón y para el guardado automático.
    async function enviarCobro(idPedido, cuenta, caja, silencioso) {
        const estado = caja ? caja.querySelector(".estadoCobroNivan") : null;
        const r = await apiNivan("/api/pagos-temporal/cobro", { pedidoId: idPedido, cuenta: cuenta });
        if (!r.ok) {
            const msg = r.error || "No se pudo guardar la cuenta.";
            if (silencioso && estado) { estado.className = "rechazoPagoTempNivan estadoCobroNivan"; estado.textContent = msg; }
            else aviso(msg);
            return false;
        }
        if (typeof incorporarPedidosServidorNivan === "function" && r.pedido) incorporarPedidosServidorNivan([r.pedido]);
        ponerMapaCobro(CLAVE_BORRADOR_COBRO, idPedido, cuenta ? cuenta : null);
        if (silencioso) {
            if (estado) { estado.className = "notaPagoTempNivan estadoCobroNivan"; estado.textContent = cuenta ? "✔ Cuenta guardada. Podés cambiarla o borrarla hasta que te liberemos el dinero." : "Cuenta borrada. Falta que cargues una para poder pagarte."; }
        } else {
            refrescarVistas();
            aviso(cuenta ? "Cuenta guardada. Te transferimos el dinero en la fecha indicada." : "Cuenta borrada.");
        }
        return true;
    }
    function cuentaGuardadaDe(idPedido) {
        const p = (typeof obtenerPedidosNivan === "function" ? obtenerPedidosNivan() : []).find(function (x) { return idSeguro(x.id) === idPedido; });
        return (p && p.pagoTemporal && p.pagoTemporal.cobro && p.pagoTemporal.cobro.cuenta) || "";
    }

    window.guardarCobroTemporalNivan = async function (idPedido, boton) {
        // El mismo pedido puede estar dibujado en dos paneles a la vez: se usa el campo de la tarjeta donde se tocó el botón.
        const caja = boton.closest ? boton.closest(".pagoTempNivan") : null;
        const campo = caja ? caja.querySelector("input") : null;
        const cuenta = campo ? campo.value.trim() : "";
        if (!cuenta && !cuentaGuardadaDe(idPedido)) { aviso("Escribí tu CVU, alias o cuenta."); return; }
        const texto = boton.textContent;
        boton.disabled = true; boton.textContent = "Guardando…";
        await enviarCobro(idPedido, cuenta, caja, false);
        boton.disabled = false; boton.textContent = texto;
    };

    // Guardado automático: lo que se escribe queda guardado como borrador al instante y se manda al servidor al terminar de escribir.
    const temporizadoresCobro = {};
    function autoGuardarCobro(campo) {
        const caja = campo.closest(".desplegablePagoNivan");
        if (!caja) return;
        const id = caja.dataset.pedido, valor = campo.value.trim();
        if (valor === cuentaGuardadaDe(id)) return;
        enviarCobro(id, valor, caja, true);
    }
    document.addEventListener("input", function (e) {
        const campo = e.target;
        if (!campo || !campo.classList || !campo.classList.contains("campoCobroTempNivan")) return;
        const caja = campo.closest(".desplegablePagoNivan");
        if (!caja) return;
        const id = caja.dataset.pedido;
        ponerMapaCobro(CLAVE_BORRADOR_COBRO, id, campo.value);
        const estado = caja.querySelector(".estadoCobroNivan");
        if (estado && campo.value.trim() !== cuentaGuardadaDe(id)) { estado.className = "notaPagoTempNivan estadoCobroNivan"; estado.textContent = "Se guarda sola cuando terminás de escribir, o tocá el botón."; }
        clearTimeout(temporizadoresCobro[id]);
        temporizadoresCobro[id] = setTimeout(function () { autoGuardarCobro(campo); }, 1800);
    });
    document.addEventListener("focusout", function (e) {          // al salir del campo (por ejemplo al tocar "Preparar") se guarda sin esperar
        const campo = e.target;
        if (!campo || !campo.classList || !campo.classList.contains("campoCobroTempNivan")) return;
        const caja = campo.closest(".desplegablePagoNivan");
        if (caja) clearTimeout(temporizadoresCobro[caja.dataset.pedido]);
        autoGuardarCobro(campo);
    });
    // Abrir y cerrar el cartel: se recuerda por pedido aunque la pantalla se redibuje.
    document.addEventListener("click", function (e) {
        const resumen = e.target && e.target.closest ? e.target.closest(".desplegablePagoNivan > summary") : null;
        if (!resumen) return;
        const d = resumen.parentNode;
        ponerMapaCobro(CLAVE_ABIERTO_COBRO, d.dataset.pedido, d.open ? 0 : 1);   // el clic todavía no cambió el estado: queda al revés de como está ahora
    });

    // ---- 4) La compra se escribe en el chat recién cuando el pago está confirmado ----
    function registrarChatsConfirmados() {
        if (!hayCuenta() || typeof obtenerPedidosNivan !== "function" || typeof registrarCompraEnChatNivan !== "function") return;
        const hechos = leerJSONNivan(CLAVE_CHAT, {});
        let cambio = false;
        obtenerPedidosNivan().forEach(function (p) {
            if (!p.pagoTemporal || p.pagoTemporal.estado !== "confirmado" || p.compradorId !== usuarioActual.id || hechos[p.id]) return;
            try { registrarCompraEnChatNivan(p); } catch (e) { return; }
            hechos[p.id] = 1; cambio = true;
        });
        if (cambio) { try { localStorage.setItem(CLAVE_CHAT, JSON.stringify(hechos)); } catch (e) {} }
    }

    function ciclo() {
        cargarDatos();
        aplicarCheckout();
        registrarChatsConfirmados();
    }
    window.addEventListener("load", function () { setTimeout(ciclo, 1200); });
    document.addEventListener("pedidosActualizadosNivan", registrarChatsConfirmados);
    setInterval(ciclo, 4000);
})();
