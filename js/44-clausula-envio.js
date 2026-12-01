// ==============================
// CLÁUSULA: ENVÍO GRATIS A CARGO DEL VENDEDOR (Argentina y Uruguay)
// ==============================
// Antes de crear su tienda o de publicar, el vendedor tiene que aceptar la condición de venta. El cuadro le explica que:
//   - el envío lo paga él, y NIVAN le devuelve ese monto junto con el pago de la venta,
//   - el dinero tarda 30 días en liberarse y cobra: monto de producto − comisión + monto de envío (con un ejemplo),
// y se acepta con "Leí y acepto los términos y condiciones". (El nombre de la cláusula y su versión siguen siendo los de siempre.)
// La aceptación la guarda y la exige el servidor (backend/server.js: /api/vendedor/clausula-envio y /api/publicaciones/guardar).
// Acá se muestra el cuadro y se recuerda en el celular qué versión aceptó cada cuenta, para no preguntar de nuevo.
// Si se cambia el texto de la cláusula, subir VERSION_CLAUSULA_ENVIO acá y en server.js: todos tendrán que aceptarla otra vez.
(function () {
    "use strict";

    const VERSION = 1;
    const CLAVE = "nivanClausulaEnvio";
    let gratisDesde = 100000;      // se reemplaza por el monto del país de la cuenta (lo dice el servidor)
    let gratisDesdeUY = 1500;
    let verificadaEnSesion = {};

    function esAR() { return ((typeof paisNivan === "function" && paisNivan()) || "AR") !== "UY"; }
    function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } }
    function guardar(o) { try { localStorage.setItem(CLAVE, JSON.stringify(o)); } catch (e) {} }
    function plata(n) { return simboloMonedaNivan(esAR() ? "AR" : "UY") + formatearDineroNivan(n); }
    function montoPais() { return esAR() ? gratisDesde : gratisDesdeUY; }

    function aceptadaAqui() {
        if (!usuarioActual) return false;
        return Number(leer()[usuarioActual.id]) >= VERSION;
    }

    // Una vez por sesión se le pregunta al servidor (es quien manda): si no la tiene aceptada, se olvida la copia del celular.
    async function verificarConServidor() {
        if (!usuarioActual || verificadaEnSesion[usuarioActual.id] || typeof apiNivan !== "function") return;
        const id = usuarioActual.id;
        const r = await apiNivan("/api/vendedor/clausula-envio?pais=" + (esAR() ? "AR" : "UY"));
        if (!r.ok) return;
        verificadaEnSesion[id] = true;
        if (r.gratisDesde) { if (esAR()) gratisDesde = r.gratisDesde; else gratisDesdeUY = r.gratisDesde; }
        const o = leer();
        if (r.aceptada) o[id] = r.version; else delete o[id];
        guardar(o);
    }

    // Devuelve true si ya puede seguir. Si no, muestra el cuadro y, cuando acepta, vuelve a llamar a "continuar".
    // Las cuentas de administración (NIVAN es la dueña de la plataforma) no firman la cláusula de vendedor.
    function esDuenaNivan() { return typeof esAdminNivan === "function" && esAdminNivan(); }

    window.exigirClausulaEnvioNivan = function (continuar) {
        if (!usuarioActual) return true;
        if (esDuenaNivan()) return true;
        verificarConServidor();
        if (aceptadaAqui()) return true;
        abrirCuadro(continuar);
        return false;
    };

    // Si el servidor dice que falta la aceptación (la copia del celular estaba desactualizada), se pide de nuevo.
    window.olvidarClausulaEnvioNivan = function (continuar) {
        if (!usuarioActual || esDuenaNivan()) return;
        const o = leer(); delete o[usuarioActual.id]; guardar(o);
        verificadaEnSesion[usuarioActual.id] = true;
        abrirCuadro(continuar);
    };

    function abrirCuadro(continuar) {
        const previo = document.getElementById("overlayClausulaEnvioNivan");
        if (previo) previo.remove();
        const ov = document.createElement("div");
        ov.id = "overlayClausulaEnvioNivan";
        ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px;";
        const cuenta = esAR() ? "alias o CVU" : "alias o cuenta bancaria";
        const ej = function (n) { return (esAR() ? "$" : "$U ") + formatearDineroNivan(n); };
        ov.innerHTML = `<div style="background:var(--fondo,#fff);color:var(--texto,#111);max-width:520px;width:100%;max-height:90vh;display:flex;flex-direction:column;border-radius:12px;overflow:hidden;">
            <div style="padding:16px;overflow:auto;flex:1;line-height:1.45;font-size:15px;">
                <p style="margin-top:0;">Antes de vender tenés que aceptar esta condición:</p>
                <p>Cuando un comprador compre tu producto, el envío lo pagás vos. Te pediremos un ${cuenta} para transferir el dinero que cobraste por el producto. Por motivos de seguridad, tu dinero tarda 30 días en liberarse y cobrás:</p>
                <p><b>monto de producto − comisión + monto de envío</b></p>
                <p>Ej: Publicaste tu producto a ${ej(50000)}<br>Menos la comisión<br><br>Cobrás: ${ej(42500)} + ${ej(18000)} del envío que previamente pagaste.</p>
                <label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;cursor:pointer;">
                    <input type="checkbox" id="checkClausulaEnvioNivan" style="width:auto;margin-top:3px;flex:none;">
                    <span>Leí y acepto los <a href="#" id="verTerminosClausulaEnvioNivan" style="text-decoration:underline;">términos y condiciones</a></span>
                </label>
                <p id="errorClausulaEnvioNivan" style="color:#d33;font-size:14px;margin:8px 0 0;display:none;"></p>
            </div>
            <div style="padding:12px 16px;border-top:1px solid rgba(128,128,128,.3);display:flex;gap:8px;">
                <button type="button" class="botonCuenta" id="botonAceptarClausulaEnvioNivan" disabled style="flex:1;">Aceptar y continuar</button>
                <button type="button" class="botonCuenta" id="botonCancelarClausulaEnvioNivan" style="flex:1;opacity:.8;">Ahora no</button>
            </div>
        </div>`;
        document.body.appendChild(ov);
        const check = document.getElementById("checkClausulaEnvioNivan");
        const aceptar = document.getElementById("botonAceptarClausulaEnvioNivan");
        const error = document.getElementById("errorClausulaEnvioNivan");
        check.onchange = function () { aceptar.disabled = !check.checked; };
        document.getElementById("botonCancelarClausulaEnvioNivan").onclick = function () { ov.remove(); };
        document.getElementById("verTerminosClausulaEnvioNivan").onclick = function (e) {
            e.preventDefault();
            if (typeof abrirTerminosRegistroNivan === "function") abrirTerminosRegistroNivan();
        };
        aceptar.onclick = async function () {
            if (!check.checked || !usuarioActual) return;
            const id = usuarioActual.id;
            aceptar.disabled = true; aceptar.textContent = "Guardando…";
            const r = await apiNivan("/api/vendedor/clausula-envio", { acepto: true, pais: esAR() ? "AR" : "UY" });
            if (!r.ok) {
                aceptar.disabled = false; aceptar.textContent = "Aceptar y continuar";
                error.textContent = r.error || "No se pudo guardar. Probá de nuevo.";
                error.style.display = "block";
                return;
            }
            const o = leer(); o[id] = r.version || VERSION; guardar(o);
            verificadaEnSesion[id] = true;
            ov.remove();
            if (typeof continuar === "function") continuar();
        };
    }

    // Tomamos el monto que usa el servidor (puede cambiarse sin tocar código).
    window.addEventListener("load", function () {
        setTimeout(async function () {
            try {
                const r = typeof apiNivan === "function" ? await apiNivan("/api/envios") : null;
                if (r && r.ok && r.AR && r.AR.gratisDesde) gratisDesde = r.AR.gratisDesde;
                if (r && r.ok && r.UY && r.UY.gratisDesde) gratisDesdeUY = r.UY.gratisDesde;
            } catch (e) {}
        }, 1500);
    });
})();
