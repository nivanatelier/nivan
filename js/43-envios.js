// ==============================
// NIVAN · ENVÍOS (Argentina y Uruguay)
// ==============================
// El comprador elige cómo recibir el pedido: en una SUCURSAL de la empresa de envíos o en su DOMICILIO.
//   - Desde $100.000 en productos (por vendedor, con el cupón ya descontado) el envío es gratis para el comprador y lo cubre el vendedor.
//     Si no llega, paga el envío (a sucursal $16.000, a domicilio $18.000) y se suma al total que transfiere a NIVAN.
//   - El vendedor ve qué envío eligió el comprador, lo paga a la empresa y NIVAN se lo devuelve junto con el pago de la venta
//     (el monto de arriba, aproximado: si le sale más barato se queda con la diferencia).
// URUGUAY: siempre por Correo Uruguayo y el comprador elige si lo recibe en una SUCURSAL de Correo Uruguayo o en su DOMICILIO (hoy $U 210 las dos).
//   Desde $U 1.500 en productos es gratis para el comprador y lo cubre el vendedor; si no llega, lo paga el comprador y NIVAN se lo devuelve al vendedor.
//   Al vendedor se le pide que despache por Correo Uruguayo para que no le cobren de más en otra empresa.
// Los montos y el cálculo reales los hace el servidor (backend/envios.js): acá solo se muestran.
(function () {
    "use strict";

    const POR_DEFECTO = { gratisDesde: 100000, sucursal: 16000, domicilio: 18000 };   // se reemplaza por lo que diga el servidor
    const POR_DEFECTO_UY = { gratisDesde: 1500, sucursal: 210, domicilio: 210 };
    let config = null;

    function cfg() { return (config && config.AR) || POR_DEFECTO; }
    function cfgUY() { return (config && config.UY) || POR_DEFECTO_UY; }
    function cfgPais() { return esAR() ? cfg() : cfgUY(); }
    function paisActual() { return esAR() ? "AR" : "UY"; }
    function esAR() { return ((typeof paisNivan === "function" && paisNivan()) || "AR") !== "UY"; }
    function esc(t) { return typeof escaparHTMLNivan === "function" ? escaparHTMLNivan(t) : String(t == null ? "" : t); }
    function plata(n, pais) { return simboloMonedaNivan(pais || "AR") + formatearDineroNivan(n); }

    async function cargarConfig() {
        if (config || typeof apiNivan !== "function") return;
        try {
            const r = await apiNivan("/api/envios");
            if (r && r.ok && r.AR) { config = r; adaptarSelect(); actualizarResumen(); }
        } catch (e) {}
    }

    // ---- Checkout: opciones de envío ----
    function adaptarSelect() {
        const sel = document.getElementById("envioCompra");
        if (!sel) return;
        const c = cfg();
        // Solo se escribe lo que realmente cambia: reescribir las opciones (aunque queden iguales)
        // hace parpadear el desplegable en el celular.
        function ponerTexto(o, t) { if (o.textContent !== t) o.textContent = t; }
        function ponerValor(o, v) { if (o.value !== v) o.value = v; }
        function ponerEstado(o, oculto) { if (o.hidden !== oculto) o.hidden = oculto; if (o.disabled !== oculto) o.disabled = oculto; }
        Array.prototype.forEach.call(sel.options, function (o) {
            ponerEstado(o, false);
            if (o.value === "Retiro") ponerValor(o, "Sucursal");
            if (esAR()) {
                if (o.value === "Sucursal") ponerTexto(o, "Envío a sucursal de la empresa de envíos · " + plata(c.sucursal));
                if (o.value === "Domicilio") ponerTexto(o, "Envío a domicilio · " + plata(c.domicilio));
            } else {
                // Uruguay: siempre Correo Uruguayo, a sucursal o a domicilio.
                const u = cfgUY();
                if (o.value === "Sucursal") ponerTexto(o, "Envío a sucursal de Correo Uruguayo · " + plata(u.sucursal, "UY"));
                if (o.value === "Domicilio") ponerTexto(o, "Envío a domicilio por Correo Uruguayo · " + plata(u.domicilio, "UY"));
            }
        });
    }

    // Un pedido por vendedor: cada uno se evalúa por separado (cada vendedor despacha su paquete).
    function gruposDelCarrito() {
        const mapa = {};
        (typeof carrito !== "undefined" ? carrito : []).forEach(function (it) {
            const v = it.vendedorId || "";
            const g = mapa[v] || (mapa[v] = { vendedorId: v, subtotal: 0 });
            const unit = it.precioUnitario != null ? Number(it.precioUnitario) : Number(it.precio);
            g.subtotal += (unit || 0) * (Number(it.cantidad) || 1);
        });
        return Object.keys(mapa).map(function (k) { return mapa[k]; });
    }

    // Lo que va a pagar el comprador por el envío (solo vista previa: el que manda es el servidor).
    function calcularEnvioCompra(valor) {
        const tipo = valor === "Domicilio" ? "domicilio" : valor === "Sucursal" || valor === "Retiro" ? "sucursal" : "";
        if (!tipo) return null;
        const c = cfgPais(), costo = tipo === "domicilio" ? c.domicilio : c.sucursal;
        const cupon = typeof cuponAplicadoNivan !== "undefined" ? cuponAplicadoNivan : null;
        const desc = cupon && typeof calcularDescuentoCuponNivan === "function" ? calcularDescuentoCuponNivan() : 0;
        const pedidos = gruposDelCarrito().map(function (g) {
            const d = cupon && cupon.vendedorId === g.vendedorId ? Math.min(desc, g.subtotal) : 0;
            const productos = Math.max(0, g.subtotal - d);
            const gratis = productos >= c.gratisDesde;
            return { productos: productos, envio: gratis ? 0 : costo, gratis: gratis, falta: gratis ? 0 : c.gratisDesde - productos };
        });
        const envio = pedidos.reduce(function (a, p) { return a + p.envio; }, 0);
        const productos = pedidos.reduce(function (a, p) { return a + p.productos; }, 0);
        return { tipo: tipo, pedidos: pedidos, envio: envio, productos: productos, total: productos + envio };
    }
    window.calcularEnvioCompraNivan = calcularEnvioCompra;

    // Solo se vuelve a dibujar el resumen si cambió el contenido (evita parpadeos).
    function escribirResumen(caja, html) {
        if (caja.dataset.ultimo === html) return;
        caja.dataset.ultimo = html;
        caja.innerHTML = html;
    }

    function actualizarResumen() {
        const sel = document.getElementById("envioCompra");
        if (!sel) return;
        let caja = document.getElementById("resumenEnvioCompraNivan");
        if (!caja) {
            caja = document.createElement("div");
            caja.id = "resumenEnvioCompraNivan";
            caja.className = "resumenEnvioNivan";
            sel.parentNode.appendChild(caja);
        }
        const c = cfgPais(), pais = paisActual();
        const r = calcularEnvioCompra(sel.value);
        caja.style.display = "";
        const vendedores = gruposDelCarrito().length;
        const aviso = vendedores > 1 ? `<br>📦 <b>Estás comprando a ${vendedores} vendedores: se paga un envío por cada uno</b>, porque cada vendedor manda su propio paquete (salvo los que lleguen al envío gratis).` : "";
        if (!r || !r.pedidos.length) {
            escribirResumen(caja, `<small>🚚 Envío${esAR() ? "" : " por <b>Correo Uruguayo</b>"} <b>gratis desde ${plata(c.gratisDesde, pais)}</b> en productos de cada vendedor.${aviso}</small>`);
            return;
        }
        const varios = vendedores > 1;
        let linea;
        if (r.envio === 0) linea = `🚚 Envío: <b>gratis</b>`;
        else linea = `🚚 Envío ${r.tipo === "domicilio" ? "a domicilio" : "a sucursal"}${esAR() ? "" : " por Correo Uruguayo"}: <b>${plata(r.envio, pais)}</b>${varios ? ` (suma de los envíos)` : ""}`;
        const falta = !varios && r.pedidos[0].falta > 0 ? `<br><small>Te faltan ${plata(r.pedidos[0].falta, pais)} en productos de la misma tienda para el envío gratis.</small>` : "";
        escribirResumen(caja, `<small>${linea}${falta}${aviso}<br>💰 Total a pagar: <b>${plata(r.total, pais)}</b></small>`);
    }

    // ---- Lo que se muestra en los pedidos ----
    // Texto del método de envío de un pedido (los pedidos viejos siguen mostrando lo que tenían).
    window.textoEnvioNivan = function (p, modo) {
        if (!p) return "";
        if (!p.envioTipo) return p.envio || "";
        const uy = p.pais === "UY";   // "correo" = pedidos de Uruguay anteriores, cuando había un único envío
        const base = p.envioTipo === "correo" ? "Envío por Correo Uruguayo"
            : p.envioTipo === "sucursal" ? (uy ? "Envío a sucursal de Correo Uruguayo" : "Envío a sucursal")
            : (uy ? "Envío a domicilio por Correo Uruguayo" : "Envío a domicilio");
        if (modo === "compra") return base + (p.envioComprador > 0 ? " · " + plata(p.envioComprador, p.pais) : " · gratis");
        return base;
    };

    // Aviso para el vendedor: qué envío eligió el comprador y quién lo paga.
    //  - Envío pagado por el comprador: el vendedor lo paga a la empresa y NIVAN se lo devuelve al liberarle el pago.
    //  - Envío gratis (pedido de $100.000 en Argentina o $U 1.500 en Uruguay): lo cubre el vendedor y NIVAN NO lo devuelve (lo aceptó al crear su tienda).
    window.bloqueEnvioVendedorNivan = function (p) {
        try {
            if (!p || !p.envioTipo || p.estado === "cancelado") return "";
            if (p.envioTipo === "correo") {
                if (!(p.envioCosto > 0)) {
                    if (!p.envioGratis) return "";
                    return `<div class="pagoTempNivan">
                <strong>📦 Envío gratis</strong>
                <p>Este pedido tiene envío gratis y corre por tu cuenta.</p>
            </div>`;
                }
                return `<div class="pagoTempNivan">
                <strong>📦 Enviá este pedido por Correo Uruguayo</strong>
                <p>El comprador ya pagó el envío. Despachalo por <b>Correo Uruguayo</b>.</p>
                <p>NIVAN te devuelve lo que gastes en el envío (<b>${plata(p.envioCosto, p.pais)}</b>) junto con el pago de la venta.</p>
            </div>`;
            }
            const uy = p.pais === "UY";
            const tipo = p.envioTipo === "sucursal" ? (uy ? "a una sucursal de Correo Uruguayo" : "a la sucursal de la empresa de envíos") : "a domicilio";
            if (p.envioCosto > 0) {
                return `<div class="pagoTempNivan">
                <strong>📦 El comprador eligió envío ${tipo}</strong>
                <p>${uy ? "Despachalo por <b>Correo Uruguayo</b>" : "Despachalo con la empresa que prefieras (te recomendamos <b>Andreani</b>: sus precios suelen ser mejores)"}: cuando se libere tu pago, NIVAN te suma <b>${plata(p.envioCosto, p.pais)}</b> (aproximado) por el envío.</p>
                <p class="notaPagoTempNivan">${uy ? "Con otra empresa puede salirte más caro y NIVAN solo reconoce este monto." : "Es un monto aproximado: cada empresa cobra distinto. Si te sale más barato, la diferencia es tuya."} ${p.envioGratis ? "Para el comprador el envío fue gratis." : "El comprador ya pagó el envío en su compra."}</p>
            </div>`;
            }
            if (p.envioGratis) {
                return `<div class="pagoTempNivan">
                <strong>📦 Envío gratis</strong>
                <p>Este pedido tiene envío gratis y corre por tu cuenta.</p>
            </div>`;
            }
            return "";
        } catch (e) { return ""; }
    };

    window.addEventListener("load", function () { setTimeout(function () { cargarConfig(); adaptarSelect(); actualizarResumen(); }, 1200); });
    document.addEventListener("change", function (e) { if (e.target && e.target.id === "envioCompra") actualizarResumen(); });
    // Mientras el formulario de compra está abierto, el resumen sigue al carrito y al cupón.
    setInterval(function () {
        const f = document.getElementById("checkoutForm");
        if (!f || f.style.display === "none" || document.hidden) return;
        // Con el desplegable abierto no se toca nada de la pantalla: cualquier cambio lo hace parpadear.
        const sel = document.getElementById("envioCompra");
        if (sel && document.activeElement === sel) return;
        adaptarSelect();
        actualizarResumen();
    }, 1000);
})();
