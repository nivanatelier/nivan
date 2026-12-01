// ==============================
// CLÁUSULA: ENVÍO GRATIS A CARGO DEL VENDEDOR (Argentina y Uruguay)
// ==============================
// Antes de crear su tienda o de publicar, el vendedor tiene que aceptar que:
//   - desde $100.000 (Argentina) o $U 1.500 (Uruguay) en productos por pedido el envío es gratis para el comprador, y
//   - ese envío lo cubre el vendedor (NIVAN no se lo devuelve).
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
        const r = await apiNivan("/api/vendedor/clausula-envio");
        if (!r.ok) return;
        verificadaEnSesion[id] = true;
        if (r.gratisDesde) { if (esAR()) gratisDesde = r.gratisDesde; else gratisDesdeUY = r.gratisDesde; }
        const o = leer();
        if (r.aceptada) o[id] = r.version; else delete o[id];
        guardar(o);
    }

    // Devuelve true si ya puede seguir. Si no, muestra el cuadro y, cuando acepta, vuelve a llamar a "continuar".
    window.exigirClausulaEnvioNivan = function (continuar) {
        if (!usuarioActual) return true;
        verificarConServidor();
        if (aceptadaAqui()) return true;
        abrirCuadro(continuar);
        return false;
    };

    // Si el servidor dice que falta la aceptación (la copia del celular estaba desactualizada), se pide de nuevo.
    window.olvidarClausulaEnvioNivan = function (continuar) {
        if (!usuarioActual) return;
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
        const monto = plata(montoPais());
        ov.innerHTML = `<div style="background:var(--fondo,#fff);color:var(--texto,#111);max-width:520px;width:100%;max-height:90vh;display:flex;flex-direction:column;border-radius:12px;overflow:hidden;">
            <div style="padding:14px 16px;font-weight:700;border-bottom:1px solid rgba(128,128,128,.3);">🚚 Envío gratis a cargo del vendedor</div>
            <div style="padding:14px 16px;overflow:auto;flex:1;line-height:1.45;font-size:15px;">
                <p style="margin-top:0;">Para vender en NIVAN tenés que aceptar esta condición:</p>
                <ul style="padding-left:20px;margin:0 0 10px;">
                    <li>Cuando los productos de un pedido llegan a <b>${monto}</b> (ya con los cupones descontados), el envío es <b>gratis para el comprador</b>.</li>
                    <li><b>Ese envío lo pagás vos</b>, el vendedor. NIVAN no te lo devuelve ni lo descuenta del precio que paga el comprador.</li>
                    <li>Si el pedido no llega a ${monto}, el comprador paga el envío y NIVAN te lo devuelve junto con el pago de la venta.</li>
                    <li>Despachás el pedido con la empresa de envíos que prefieras y pagás el envío vos.</li>
                    <li>Tenelo en cuenta al fijar tus precios. El monto de envío gratis puede cambiar con aviso previo, y solo para ventas posteriores al aviso.</li>
                </ul>
                <p class="notaPagoTempNivan" style="font-size:13px;opacity:.85;">Esta condición también está en los <a href="#" id="verTerminosClausulaEnvioNivan" style="text-decoration:underline;">Términos y condiciones</a> (sección 11).</p>
                <label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;cursor:pointer;">
                    <input type="checkbox" id="checkClausulaEnvioNivan" style="width:auto;margin-top:3px;flex:none;">
                    <span>Leí y acepto que el envío gratis desde ${monto} lo cubro yo como vendedor.</span>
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
            const r = await apiNivan("/api/vendedor/clausula-envio", { acepto: true });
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
