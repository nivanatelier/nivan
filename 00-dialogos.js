// NIVAN · Carteles propios de la app (reemplazan a alert / confirm / prompt del navegador,
// que muestran "nivan-xxxx.onrender.com dice").
//   alert("texto")                         -> cartel con un botón "Aceptar" (no frena el código; si hay varios, salen de a uno)
//   await confirmarNivan("texto", {...})   -> true / false
//   await preguntarNivan("texto", valor)   -> texto escrito, o null si cancela
(function () {
    const cola = [];
    let abierto = false;

    function crear(tag, clase, texto) {
        const el = document.createElement(tag);
        if (clase) el.className = clase;
        if (texto !== undefined) el.textContent = texto;
        return el;
    }

    function mostrarSiguiente() {
        if (abierto || !cola.length) return;
        if (!document.body) { document.addEventListener("DOMContentLoaded", mostrarSiguiente, { once: true }); return; }
        abierto = true;
        const d = cola.shift();

        const overlay = crear("div", "overlayDialogoNivan");
        const caja = crear("div", "cajaDialogoNivan");
        caja.setAttribute("role", "dialog");
        caja.setAttribute("aria-modal", "true");

        const msg = crear("p", "mensajeDialogoNivan", String(d.mensaje == null ? "" : d.mensaje));
        caja.appendChild(msg);

        let campo = null;
        if (d.tipo === "pregunta") {
            campo = d.multilinea ? crear("textarea", "campoDialogoNivan") : crear("input", "campoDialogoNivan");
            if (!d.multilinea) campo.type = "text";
            campo.value = d.valor || "";
            campo.maxLength = d.maximo || 500;
            if (d.multilinea) campo.rows = 3;
            caja.appendChild(campo);
        }

        const fila = crear("div", "botonesDialogoNivan");
        let cancelar = null;
        if (d.tipo !== "aviso") {
            cancelar = crear("button", "botonDialogoCancelar", d.textoCancelar || "Cancelar");
            cancelar.type = "button";
            fila.appendChild(cancelar);
        }
        const aceptar = crear("button", "botonDialogoAceptar" + (d.peligro ? " peligro" : ""), d.textoAceptar || "Aceptar");
        aceptar.type = "button";
        fila.appendChild(aceptar);
        caja.appendChild(fila);
        overlay.appendChild(caja);

        function cerrar(resultado) {
            document.removeEventListener("keydown", teclas, true);
            overlay.remove();
            abierto = false;
            try { d.resolver(resultado); } catch (e) {}
            mostrarSiguiente();
        }
        function teclas(e) {
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(d.tipo === "aviso" ? undefined : (d.tipo === "pregunta" ? null : false)); }
            else if (e.key === "Enter" && !(d.multilinea && e.target === campo)) { e.preventDefault(); e.stopPropagation(); aceptar.click(); }
        }

        aceptar.addEventListener("click", function () {
            cerrar(d.tipo === "pregunta" ? campo.value : (d.tipo === "confirmar" ? true : undefined));
        });
        if (cancelar) cancelar.addEventListener("click", function () {
            cerrar(d.tipo === "pregunta" ? null : false);
        });
        overlay.addEventListener("click", function (e) {
            if (e.target === overlay && d.tipo !== "aviso") cancelar.click();
        });
        document.addEventListener("keydown", teclas, true);

        document.body.appendChild(overlay);
        (campo || aceptar).focus();
        if (campo && campo.select) campo.select();
    }

    function encolar(datos) {
        return new Promise(function (resolver) {
            datos.resolver = resolver;
            cola.push(datos);
            mostrarSiguiente();
        });
    }

    // Reemplaza al alert() nativo. No bloquea: el código sigue y el cartel queda en pantalla hasta que se toca "Aceptar".
    window.alert = function (mensaje) { encolar({ tipo: "aviso", mensaje: mensaje }); };

    // opciones: { aceptar: "Texto del botón", cancelar: "Texto", peligro: true (botón rojo, para borrar) }
    window.confirmarNivan = function (mensaje, opciones) {
        const o = opciones || {};
        // Si no se indica otra cosa, el botón toma el verbo de la pregunta ("¿Borrar…?" -> "Borrar") y las acciones que borran salen en rojo.
        const verbo = (String(mensaje).match(/^¿?\s*(Borrar|Eliminar|Quitar|Vaciar|Bloquear|Desactivar|Descartar|Cerrar|Dejar de seguir|Suspender|Cancelás)/i) || [])[1] || "";
        const nombres = { "cancelás": "Cancelar devolución", "dejar de seguir": "Dejar de seguir" };
        const textoVerbo = verbo ? (nombres[verbo.toLowerCase()] || (verbo.charAt(0).toUpperCase() + verbo.slice(1).toLowerCase())) : "";
        const suave = /^(cerrar|cancelás)$/i.test(verbo);
        return encolar({
            tipo: "confirmar", mensaje: mensaje,
            textoAceptar: o.aceptar || textoVerbo || undefined,
            textoCancelar: o.cancelar,
            peligro: o.peligro !== undefined ? !!o.peligro : (!!verbo && !suave)
        });
    };

    // Devuelve el texto escrito (puede ser "") o null si se cancela.
    window.preguntarNivan = function (mensaje, valorInicial, opciones) {
        const o = opciones || {};
        return encolar({ tipo: "pregunta", mensaje: mensaje, valor: valorInicial, multilinea: !!o.multilinea, maximo: o.maximo, textoAceptar: o.aceptar, textoCancelar: o.cancelar });
    };
})();
