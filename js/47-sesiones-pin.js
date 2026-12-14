// NIVAN · Sesiones activas reales + PIN de seguridad.
// Las sesiones las lleva el servidor. Para ver o cerrar sesiones hace falta el PIN de la cuenta, así una persona que
// entró con tu contraseña desde otro dispositivo no puede sacarte. Cuando alguien entra desde otro dispositivo,
// llega un aviso dentro de la app y aparece un circulito rojo en "Privacidad y seguridad" y en el botón del menú.
(function () {
    "use strict";

    let estado = { tienePin: null, miId: "", nuevas: 0 };
    let preguntandoPin = false;

    function yo() { try { return typeof usuarioActual !== "undefined" ? usuarioActual : null; } catch (e) { return null; } }
    function toast(t) { if (typeof mostrarToastNivan === "function") mostrarToastNivan(t); else alert(t); }

    function el(tag, clase, texto) {
        const e = document.createElement(tag);
        if (clase) e.className = clase;
        if (texto !== undefined) e.textContent = texto;
        return e;
    }

    // ----- Cartel con campos numéricos / de contraseña. `validar` devuelve un texto de error (o null) y deja el cartel abierto si falla.
    function cartel(o) {
        return new Promise(function (resolver) {
            const overlay = el("div", "overlayDialogoNivan");
            const caja = el("div", "cajaDialogoNivan");
            caja.setAttribute("role", "dialog");
            caja.setAttribute("aria-modal", "true");
            if (o.titulo) { const t = el("p", "mensajeDialogoNivan", o.titulo); t.style.fontWeight = "700"; caja.appendChild(t); }
            if (o.texto) caja.appendChild(el("p", "mensajeDialogoNivan", o.texto));
            const campos = {};
            (o.campos || []).forEach(function (c) {
                const i = el("input", "campoDialogoNivan");
                i.type = "password";
                i.autocomplete = "off";
                i.placeholder = c.placeholder || "";
                if (c.pin) { i.inputMode = "numeric"; i.maxLength = 6; i.pattern = "[0-9]*"; i.addEventListener("input", function () { i.value = i.value.replace(/\D/g, "").slice(0, 6); }); }
                else if (c.codigo) { i.type = "text"; i.inputMode = "numeric"; i.maxLength = 6; i.addEventListener("input", function () { i.value = i.value.replace(/\D/g, "").slice(0, 6); }); }
                else i.maxLength = 200;
                campos[c.id] = i;
                i.style.margin = "0 0 10px";
                caja.appendChild(i);
            });
            const msg = el("p", "mensajeDialogoNivan");
            msg.style.color = "#ff6b6b"; msg.style.minHeight = "1.2em"; msg.style.fontSize = "0.9em";
            caja.appendChild(msg);
            if (o.enlace) {
                const a = el("button", "", o.enlace.texto);
                a.type = "button";
                a.style.cssText = "background:none;border:0;color:inherit;text-decoration:underline;margin-bottom:10px;cursor:pointer;font-size:0.9em;";
                a.addEventListener("click", function () { cerrar(null); setTimeout(o.enlace.accion, 0); });
                caja.appendChild(a);
            }
            const fila = el("div", "botonesDialogoNivan");
            const cancelar = el("button", "botonDialogoCancelar", o.cancelar || "Cancelar"); cancelar.type = "button";
            const aceptar = el("button", "botonDialogoAceptar", o.aceptar || "Aceptar"); aceptar.type = "button";
            fila.appendChild(cancelar); fila.appendChild(aceptar);
            caja.appendChild(fila);
            overlay.appendChild(caja);

            function cerrar(r) { document.removeEventListener("keydown", teclas, true); overlay.remove(); resolver(r); }
            function teclas(e) {
                if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(null); }
                else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); aceptar.click(); }
            }
            let ocupado = false;
            aceptar.addEventListener("click", async function () {
                if (ocupado) return;
                const v = {};
                Object.keys(campos).forEach(function (k) { v[k] = campos[k].value; });
                ocupado = true; aceptar.disabled = true;
                let err = null;
                try { err = o.validar ? await o.validar(v) : null; } catch (e) { err = "No se pudo conectar. Probá de nuevo."; }
                ocupado = false; aceptar.disabled = false;
                if (err) { msg.textContent = err; return; }
                cerrar(v);
            });
            cancelar.addEventListener("click", function () { cerrar(null); });
            document.addEventListener("keydown", teclas, true);
            document.body.appendChild(overlay);
            const primero = (o.campos && o.campos[0]) ? campos[o.campos[0].id] : aceptar;
            primero.focus();
        });
    }

    async function leerEstado() {
        if (!yo()) return null;
        const r = await apiNivan("/api/pin/estado");
        if (!r.ok) return null;
        estado = { tienePin: !!r.tienePin, miId: r.miId || "", nuevas: r.nuevas || 0, desbloqueada: !!r.desbloqueada };
        quitarAvisosPropios();
        pintarPunto();
        return estado;
    }

    // ----- Circulito rojo -----
    function pintarPunto() {
        const hay = !!yo() && estado.nuevas > 0;
        const objetivos = [document.getElementById("perfilLateralBtn")];
        document.querySelectorAll("button[onclick]").forEach(function (b) {
            const c = b.getAttribute("onclick") || "";
            if (c.indexOf("abrirPrivacidadSeguridadNivan") !== -1 || c.indexOf("abrirSesionesActivasNivan") !== -1) {
                if (b.classList.contains("botonVolverPanelLateral")) return;
                objetivos.push(b);
            }
        });
        objetivos.forEach(function (b) { if (b) b.classList.toggle("conPuntoRojoNivan", hay); });
    }
    let pendientePintar = false;
    new MutationObserver(function () {
        if (pendientePintar) return;
        pendientePintar = true;
        setTimeout(function () { pendientePintar = false; if (estado.nuevas > 0) pintarPunto(); }, 60);
    }).observe(document.documentElement, { childList: true, subtree: true });

    // La notificación de "se inició sesión en otro dispositivo" no tiene sentido en el dispositivo que acaba de iniciar.
    function quitarAvisosPropios() {
        try {
            if (!yo() || !estado.miId) return;
            const todas = obtenerTodasLasNotificaciones();
            const lista = todas[yo().id];
            if (!Array.isArray(lista)) return;
            const sobra = lista.filter(function (n) { return n.tipo === "sesionNueva" && n.extra && n.extra.sid === estado.miId; });
            if (!sobra.length) return;
            todas[yo().id] = lista.filter(function (n) { return sobra.indexOf(n) === -1; });
            guardarTodasLasNotificaciones(todas);
            if (typeof actualizarBadgeNotificaciones === "function") actualizarBadgeNotificaciones();
            if (typeof renderizarNotificaciones === "function" && document.getElementById("listaNotificacionesNivan")) renderizarNotificaciones();
        } catch (e) {}
    }

    // ----- Crear PIN -----
    async function crearPin(obligatorio) {
        const r = await cartel({
            titulo: "Creá tu PIN de seguridad",
            texto: "Es de 4 a 6 números. Lo vas a necesitar para ver y cerrar las sesiones de tu cuenta.",
            campos: [
                { id: "password", placeholder: "Tu contraseña" },
                { id: "pin", placeholder: "PIN (4 a 6 números)", pin: true },
                { id: "pin2", placeholder: "Repetí el PIN", pin: true }
            ],
            aceptar: "Crear PIN",
            cancelar: obligatorio ? "Ahora no" : "Cancelar",
            validar: async function (v) {
                if (!/^\d{4,6}$/.test(v.pin)) return "El PIN tiene que tener entre 4 y 6 números.";
                if (v.pin !== v.pin2) return "Los PIN no coinciden.";
                if (!v.password) return "Escribí tu contraseña.";
                const x = await apiNivan("/api/pin/crear", { password: v.password, pin: v.pin });
                return x.ok ? null : (x.error || "No se pudo crear el PIN.");
            }
        });
        if (!r) return false;
        estado.tienePin = true; estado.desbloqueada = true;
        toast("PIN creado.");
        return true;
    }

    // Después de iniciar sesión o crear la cuenta: si todavía no tiene PIN, se le pide que lo cree.
    async function pedirPinSiFalta() {
        if (preguntandoPin || !yo()) return;
        preguntandoPin = true;
        try {
            const e = await leerEstado();
            if (e && e.tienePin === false) await crearPin(true);
        } finally { preguntandoPin = false; }
    }

    // ----- Cambiar / olvidé el PIN -----
    async function cambiarPin() {
        const r = await cartel({
            titulo: "Cambiar PIN",
            campos: [
                { id: "actual", placeholder: "PIN actual", pin: true },
                { id: "nuevo", placeholder: "PIN nuevo (4 a 6 números)", pin: true },
                { id: "nuevo2", placeholder: "Repetí el PIN nuevo", pin: true }
            ],
            aceptar: "Cambiar",
            enlace: { texto: "Olvidé mi PIN", accion: olvidePin },
            validar: async function (v) {
                if (v.nuevo !== v.nuevo2) return "Los PIN nuevos no coinciden.";
                const x = await apiNivan("/api/pin/cambiar", { actual: v.actual, nuevo: v.nuevo });
                return x.ok ? null : (x.error || "No se pudo cambiar el PIN.");
            }
        });
        if (r) toast("PIN cambiado.");
    }
    async function olvidePin() {
        const p = await apiNivan("/api/pin/olvide/pedir", {});
        if (!p.ok) { alert(p.error || "No se pudo enviar el código."); return; }
        const r = await cartel({
            titulo: "Revisá tu email",
            texto: "Te mandamos un código de 6 números. Escribilo y elegí un PIN nuevo.",
            campos: [
                { id: "codigo", placeholder: "Código", codigo: true },
                { id: "nuevo", placeholder: "PIN nuevo (4 a 6 números)", pin: true },
                { id: "nuevo2", placeholder: "Repetí el PIN nuevo", pin: true }
            ],
            aceptar: "Guardar",
            validar: async function (v) {
                if (v.nuevo !== v.nuevo2) return "Los PIN nuevos no coinciden.";
                const x = await apiNivan("/api/pin/olvide/confirmar", { codigo: v.codigo, nuevo: v.nuevo });
                return x.ok ? null : (x.error || "No se pudo cambiar el PIN.");
            }
        });
        if (r) toast("PIN cambiado.");
    }

    // ----- Pedir el PIN para entrar -----
    async function desbloquear() {
        const r = await cartel({
            titulo: "Ingresá tu PIN",
            campos: [{ id: "pin", placeholder: "PIN", pin: true }],
            aceptar: "Entrar",
            enlace: { texto: "Olvidé mi PIN", accion: function () { olvidePin(); } },
            validar: async function (v) {
                const x = await apiNivan("/api/pin/verificar", { pin: v.pin });
                return x.ok ? null : (x.error || "PIN incorrecto.");
            }
        });
        return !!r;
    }

    // ----- Pantalla Sesiones activas -----
    async function abrirSesiones() {
        const contenido = document.getElementById("contenidoPrivacidadNivan");
        if (!contenido) return;
        if (!yo()) { abrirPrivacidadSeguridadNivan(); alert("Iniciá sesión para ver tus sesiones."); return; }

        const e = await leerEstado();
        if (!e) { alert("No se pudo conectar. Probá de nuevo."); return; }
        if (!e.tienePin) { if (!await crearPin(false)) return; }
        else if (!e.desbloqueada && !await desbloquear()) return;

        let r = await apiNivan("/api/sesiones");
        if (r.estado === 423) {   // venció el desbloqueo
            if (!await desbloquear()) return;
            r = await apiNivan("/api/sesiones");
        }
        if (!r.ok) { alert(r.error || "No se pudieron cargar las sesiones."); return; }
        await leerEstado();   // al revisar la lista se apaga el circulito rojo

        const lista = r.sesiones || [];
        contenido.textContent = "";
        const volver = el("button", "botonVolverPanelLateral", "← Volver");
        volver.type = "button"; volver.addEventListener("click", function () { abrirPrivacidadSeguridadNivan(); });
        contenido.appendChild(volver);
        const cab = el("div", "tituloPagina"); cab.style.padding = "0";
        const h = el("h2", "", "💻 Sesiones activas"); h.style.marginTop = "0";
        cab.appendChild(h);
        cab.appendChild(el("p", "subTextoPerfilLateral", "Dispositivos donde tu cuenta tiene la sesión abierta. Si no reconocés alguno, cerralo y cambiá tu contraseña."));
        contenido.appendChild(cab);

        const caja = el("div");
        lista.forEach(function (s) {
            const fila = el("div", "itemSesionNivan");
            const datos = el("div", "datosSesionNivan");
            datos.appendChild(el("strong", "", "💻 " + (s.dispositivo || "Dispositivo desconocido")));
            if (s.esta) datos.appendChild(el("span", "etiquetaEsteDispositivoNivan", "Este dispositivo"));
            datos.appendChild(el("span", "", "Inició: " + (typeof formatearFechaLoginNivan === "function" ? formatearFechaLoginNivan(s.inicio) : new Date(s.inicio).toLocaleString("es-AR"))));
            if (s.ip) datos.appendChild(el("span", "", "Red: " + s.ip));
            fila.appendChild(datos);
            if (!s.esta) {
                const b = el("button", "", "Cerrar"); b.type = "button";
                b.addEventListener("click", function () { cerrarUna(s.id); });
                fila.appendChild(b);
            }
            caja.appendChild(fila);
        });
        if (!lista.length) caja.appendChild(el("p", "subTextoPerfilLateral", "No hay sesiones abiertas."));
        contenido.appendChild(caja);

        if (lista.some(function (s) { return !s.esta; })) {
            const b = el("button", "botonAgregarGuardadoNivan", "Cerrar todas las demás sesiones");
            b.type = "button"; b.style.marginTop = "14px";
            b.addEventListener("click", cerrarOtras);
            contenido.appendChild(b);
        } else {
            const p = el("p", "subTextoPerfilLateral", "No hay otras sesiones abiertas."); p.style.marginTop = "14px";
            contenido.appendChild(p);
        }
        const c = el("button", "botonAgregarGuardadoNivan", "Cambiar PIN");
        c.type = "button"; c.style.marginTop = "10px";
        c.addEventListener("click", cambiarPin);
        contenido.appendChild(c);

        document.getElementById("panelPrivacidadNivan").classList.add("abierto");
        document.getElementById("overlayPrivacidadNivan").classList.add("abierto");
    }
    async function cerrarUna(id) {
        if (!await confirmarNivan("¿Cerrar esa sesión?")) return;
        const r = await apiNivan("/api/sesiones/cerrar", { id: id });
        if (r.estado === 423) { if (!await desbloquear()) return; return cerrarUna(id); }
        if (!r.ok) alert(r.error || "No se pudo cerrar la sesión.");
        abrirSesiones();
    }
    async function cerrarOtras() {
        if (!await confirmarNivan("¿Cerrar la sesión en todos los demás dispositivos?")) return;
        const r = await apiNivan("/api/sesiones/cerrar-otras", {});
        if (r.estado === 423) { if (!await desbloquear()) return; return cerrarOtras(); }
        if (!r.ok) alert(r.error || "No se pudieron cerrar las sesiones.");
        abrirSesiones();
    }

    // ----- Reemplazos de lo viejo (las sesiones falsas de localStorage) -----
    window.abrirSesionesActivasNivan = abrirSesiones;
    window.cerrarSesionRemotaNivan = function () {};
    window.cerrarOtrasSesionesNivan = cerrarOtras;
    window.verificarSesionActivaNivan = function () {};   // si el servidor cerró esta sesión, apiNivan ya la cierra (401)
    window.crearSesionActivaNivan = function () {         // se llama al iniciar sesión y al crear la cuenta
        setTimeout(pedirPinSiFalta, 2500);
        return "";
    };
    window.cerrarSesionActivaActualNivan = function () { estado = { tienePin: null, miId: "", nuevas: 0 }; pintarPunto(); };
    window.pedirPinSiFaltaNivan = pedirPinSiFalta;

    // Tocar el aviso de "sesión nueva" lleva a Sesiones activas.
    const abrirOriginal = window.abrirNotificacion;
    if (typeof abrirOriginal === "function") {
        window.abrirNotificacion = function (id) {
            let n = null;
            try { n = yo() ? obtenerNotificacionesDeUsuario(yo().id).find(function (x) { return x.id === id; }) : null; } catch (e) {}
            if (n && n.tipo === "sesionNueva") {
                marcarNotificacionLeida(id);
                try { renderizarNotificaciones(); } catch (e) {}
                try { cerrarPerfilLateral(); } catch (e) {}
                abrirPrivacidadSeguridadNivan();
                abrirSesiones();
                return;
            }
            return abrirOriginal.apply(this, arguments);
        };
    }

    // ----- Cuándo mirar si entró alguien -----
    window.addEventListener("load", function () { setTimeout(leerEstado, 2000); });
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") leerEstado(); });
    setInterval(function () { if (document.visibilityState === "visible" && yo()) leerEstado(); }, 30000);
})();
