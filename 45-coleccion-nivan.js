// ==============================
// NIVAN · COLECCIÓN NIVAN
// ==============================
// Una sección aparte con outfits completos para inspirar a la gente. Se pueden comprar como cualquier prenda
// (carrito, stock, envío y pago funcionan igual), pero SOLO las cuentas oficiales de NIVAN (la de Argentina y la de Uruguay)
// pueden publicar ahí: el servidor ignora la marca "coleccionNivan" de cualquier otra cuenta (backend/server.js, /api/publicaciones/guardar).
//   - Panel de Vendedor: el botón "✨ Colección NIVAN" (de otro color) lo ven solo las cuentas oficiales.
//   - Los outfits no salen en el Home, el buscador ni los recomendados: viven solo en esta sección.
//   - El aviso "Nueva colección disponible ya" del Home lleva acá.
//   - Cada país ve los outfits de su propia cuenta oficial (igual que el resto de las publicaciones).
(function () {
    "use strict";

    function esc(t) { return typeof escaparHTMLNivan === "function" ? escaparHTMLNivan(t) : String(t == null ? "" : t); }

    // ¿La cuenta con sesión es una cuenta oficial de NIVAN? (comodidad de la pantalla: el que manda es el servidor)
    window.esCuentaOficialNivan = function () {
        if (!usuarioActual) return false;
        if (typeof usuarioTieneInsigniaNivan === "function" && usuarioTieneInsigniaNivan(usuarioActual)) return true;
        return !!(typeof estadoCuentaNivan !== "undefined" && estadoCuentaNivan && estadoCuentaNivan.id === usuarioActual.id && estadoCuentaNivan.insignia);
    };

    function outfits() {
        return (typeof productos !== "undefined" ? productos : []).filter(function (p) { return p && p.coleccionNivan === true && p.activo !== false; })
            .sort(function (a, b) { return (b.fechaCreacion || 0) - (a.fechaCreacion || 0); });
    }

    // El botón del Panel de Vendedor solo existe para las cuentas oficiales.
    function actualizarBoton() {
        const b = document.getElementById("botonColeccionNivanVender");
        if (b) b.style.display = window.esCuentaOficialNivan() ? "" : "none";
    }
    window.actualizarBotonColeccionNivan = actualizarBoton;

    // ---- Pantalla pública: la Colección NIVAN ----
    function asegurarPantalla() {
        let p = document.getElementById("pantallaColeccionNivan");
        if (!p) {
            p = document.createElement("div");
            p.className = "pantallaCompleta";
            p.id = "pantallaColeccionNivan";
            p.innerHTML = `<div class="tituloPantallaCompleta">
                    <button type="button" class="volverAtras" onclick="cerrarPantallaCompleta('pantallaColeccionNivan')">← Volver</button>
                    <h2>✨ Colección NIVAN</h2>
                    <p>Outfits completos para inspirarte. Solo NIVAN vende en esta colección.</p>
                </div>
                <p class="sinOutfitsColeccionNivan" id="vacioColeccionNivan" style="display:none;">Todavía no hay outfits en la colección. ¡Muy pronto!</p>
                <section class="productos" id="productosColeccionNivan"></section>`;
            document.body.appendChild(p);
        }
        return p;
    }

    function dibujarColeccion() {
        asegurarPantalla();
        const lista = outfits();
        const vacio = document.getElementById("vacioColeccionNivan");
        if (vacio) vacio.style.display = lista.length ? "none" : "";
        mostrarProductos(lista, "productosColeccionNivan");
    }

    window.abrirColeccionNivan = function () {
        dibujarColeccion();
        abrirPantallaCompleta("pantallaColeccionNivan");
    };

    // ---- Pantalla de las cuentas oficiales: crear y ver sus outfits ----
    function asegurarGestion() {
        let p = document.getElementById("pantallaGestionColeccionNivan");
        if (!p) {
            p = document.createElement("div");
            p.className = "pantallaCompleta";
            p.id = "pantallaGestionColeccionNivan";
            p.innerHTML = `<div class="tituloPantallaCompleta">
                    <button type="button" class="volverAtras" onclick="cerrarPantallaCompleta('pantallaGestionColeccionNivan')">← Volver</button>
                    <h2>✨ Colección NIVAN</h2>
                    <p>Acá publicás los outfits completos de la colección. Solo las cuentas oficiales de NIVAN pueden hacerlo.</p>
                </div>
                <div class="listaVender" id="listaGestionColeccionNivan"></div>`;
            document.body.appendChild(p);
        }
        return document.getElementById("listaGestionColeccionNivan");
    }

    window.abrirGestionColeccionNivan = function () {
        if (!usuarioActual) { alert("Iniciá sesión o creá tu cuenta primero."); abrirCuenta(); return; }
        if (!window.esCuentaOficialNivan()) { mostrarToastNivan("La Colección NIVAN es solo para las cuentas oficiales."); return; }
        const lista = asegurarGestion();
        const mios = outfits().filter(function (p) { return p.vendedorId === usuarioActual.id; });
        lista.innerHTML = `
            <button type="button" class="botonColeccionNivan" onclick="crearOutfitColeccionNivan()">➕ Crear outfit nuevo</button>
            <button type="button" onclick="abrirColeccionNivan()">👀 Ver la Colección NIVAN como la ve la gente</button>
            <button type="button" onclick="irAMisPublicaciones()">📋 Editar, pausar o eliminar mis outfits</button>
            <p class="pistaCampoPerfil">${mios.length ? "Tus outfits publicados (" + mios.length + "):" : "Todavía no publicaste ningún outfit."}</p>
            ${mios.map(function (p) {
                return `<button type="button" onclick="abrirProducto(${Number(p.id)})">${esc(p.nombre)}</button>`;
            }).join("")}`;
        abrirPantallaCompleta("pantallaGestionColeccionNivan");
    };

    // Abre el formulario normal de publicación, pero lo que se publique queda en la Colección NIVAN (ver abrirCrearPublicacion).
    window.crearOutfitColeccionNivan = function () {
        if (!window.esCuentaOficialNivan()) return;
        window.__abriendoOutfitNivan = true;
        abrirCrearPublicacion();
        if (window.__crearEnColeccionNivan) mostrarToastNivan("Este outfit va a quedar en la Colección NIVAN.", 3500);
    };

    // Cuando se abre el Panel de Vendedor se decide si se ve el botón; cuando se refresca el catálogo, se redibuja la colección si está abierta.
    const abrirOriginal = window.abrirPantallaCompleta;
    window.abrirPantallaCompleta = function (id) {
        if (id === "pantallaVender") actualizarBoton();
        return abrirOriginal.apply(this, arguments);
    };
    const sincronizarOriginal = window.sincronizarCatalogoConPublicaciones;
    if (typeof sincronizarOriginal === "function") {
        window.sincronizarCatalogoConPublicaciones = function () {
            const r = sincronizarOriginal.apply(this, arguments);
            const p = document.getElementById("pantallaColeccionNivan");
            if (p && p.classList.contains("abierta")) dibujarColeccion();
            return r;
        };
    }
    window.addEventListener("load", function () { setTimeout(actualizarBoton, 1500); });
})();
