// ==============================
// NIVAN · ENVÍOS (Argentina y Uruguay)
// ==============================
// El comprador elige cómo recibir el pedido: en una SUCURSAL de la empresa de envíos o en su DOMICILIO.
//   - Desde $100.000 en productos (por vendedor, con el cupón ya descontado) el envío es gratis para el comprador y lo cubre el vendedor.
//     Si no llega, paga el envío (a sucursal $16.000, a domicilio $18.000) y se suma al total que transfiere a NIVAN.
//   - El vendedor ve qué envío eligió el comprador, lo paga a la empresa y NIVAN se lo devuelve junto con el pago de la venta
//     (el monto de arriba, aproximado: si le sale más barato se queda con la diferencia).
// URUGUAY: un solo envío, por Correo Uruguayo, de $U 210 fijos. Desde $U 1.500 en productos es gratis para el comprador y lo cubre el vendedor;
//   si no llega, lo paga el comprador y NIVAN se lo devuelve al vendedor.
//   Al vendedor se le pide que despache por Correo Uruguayo para que no le cobren de más en otra empresa.
// Los montos y el cálculo reales los hace el servidor (backend/envios.js): acá solo se muestran.
(function () {
    "use strict";

    const POR_DEFECTO = { gratisDesde: 100000, sucursal: 16000, domicilio: 18000 };   // se reemplaza por lo que diga el servidor
    const POR_DEFECTO_UY = { gratisDesde: 1500, correo: 210 };
    let config = null;

    function cfg() { return (config && config.AR) || POR_DEFECTO; }
    function cfgUY() { return (config && config.UY) || POR_DEFECTO_UY; }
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
        Array.prototype.forEach.call(sel.options, function (o) {
            if (esAR()) {
                o.hidden = false; o.disabled = false;
                if (o.value === "Retiro") o.value = "Sucursal";
                if (o.value === "Sucursal") o.textContent = "Envío a sucursal de la empresa de envíos · " + plata(c.sucursal);
                if (o.value === "Domicilio") o.textContent = "Envío a domicilio · " + plata(c.domicilio);
            } else {
                // Uruguay: una sola opción, Correo Uruguayo a precio fijo (el servidor ignora lo que se elija acá).
                if (o.value === "Sucursal") o.value = "Retiro";
                if (o.value === "Retiro") { o.hidden = true; o.disabled = true; if (sel.value === "Retiro") sel.value = ""; }
                if (o.value === "Domicilio") o.textContent = "Envío por Correo Uruguayo · " + plata(cfgUY().correo, "UY") + " (gratis desde " + plata(cfgUY().gratisDesde, "UY") + ")";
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
        if (!esAR()) {   // Uruguay: siempre Correo Uruguayo, monto fijo, gratis desde el mínimo
            if (!valor) return null;
            const cupon = typeof cuponAplicadoNivan !== "undefined" ? cuponAplicadoNivan : null;
            const desc = cupon && typeof calcularDescuentoCuponNivan === "function" ? calcularDescuentoCuponNivan() : 0;
            const costoUY = cfgUY().correo, gratisUY = cfgUY().gratisDesde;
            const pedidosUY = gruposDelCarrito().map(function (g) {
                const d = cupon && cupon.vendedorId === g.vendedorId ? Math.min(desc, g.subtotal) : 0;
                const productos = Math.max(0, g.subtotal - d);
                const gratis = productos >= gratisUY;
                return { productos: productos, envio: gratis ? 0 : costoUY, gratis: gratis, falta: gratis ? 0 : gratisUY - productos };
            });
            const envioUY = pedidosUY.reduce(function (a, p) { return a + p.envio; }, 0);
            const prodUY = pedidosUY.reduce(function (a, p) { return a + p.productos; }, 0);
            return { tipo: "correo", pedidos: pedidosUY, envio: envioUY, productos: prodUY, total: prodUY + envioUY };
        }
        const tipo = valor === "Domicilio" ? "domicilio" : valor === "Sucursal" || valor === "Retiro" ? "sucursal" : "";
        if (!tipo) return null;
        const c = cfg(), costo = tipo === "domicilio" ? c.domicilio : c.sucursal;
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
        const c = cfg();
        const r = calcularEnvioCompra(sel.value);
        caja.style.display = "";
        if (!esAR()) {
            if (!r || !r.pedidos.length) { caja.innerHTML = `<small>🚚 Envío por <b>Correo Uruguayo</b> · <b>gratis desde ${plata(cfgUY().gratisDesde, "UY")}</b> en productos. Si no llegás, pagás ${plata(cfgUY().correo, "UY")}.</small>`; return; }
            const variosUY = r.pedidos.length > 1;
            const lineaUY = r.envio === 0 ? `🚚 Envío por Correo Uruguayo: <b>gratis</b>` : `🚚 Envío por Correo Uruguayo: <b>${plata(r.envio, "UY")}</b>${variosUY ? ` (cada vendedor despacha por separado)` : ""}`;
            const faltaUY = !variosUY && r.pedidos[0].falta > 0 ? `<br><small>Te faltan ${plata(r.pedidos[0].falta, "UY")} en productos para el envío gratis.</small>` : "";
            caja.innerHTML = `<small>${lineaUY}${faltaUY}<br>💰 Total a pagar: <b>${plata(r.total, "UY")}</b></small>`;
            return;
        }
        if (!r || !r.pedidos.length) {
            caja.innerHTML = `<small>🚚 Envío <b>gratis desde ${plata(c.gratisDesde)}</b> en productos. Si no llegás, pagás ${plata(c.sucursal)} a sucursal o ${plata(c.domicilio)} a domicilio.</small>`;
            return;
        }
        const varios = r.pedidos.length > 1;
        let linea;
        if (r.envio === 0) linea = `🚚 Envío: <b>gratis</b>`;
        else linea = `🚚 Envío ${r.tipo === "domicilio" ? "a domicilio" : "a sucursal"}: <b>${plata(r.envio)}</b>${varios ? ` (cada vendedor despacha por separado)` : ""}`;
        const falta = !varios && r.pedidos[0].falta > 0 ? `<br><small>Te faltan ${plata(r.pedidos[0].falta)} en productos para el envío gratis.</small>` : "";
        caja.innerHTML = `<small>${linea}${falta}<br>💰 Total a pagar: <b>${plata(r.total)}</b></small>`;
    }

    // ---- Lo que se muestra en los pedidos ----
    // Texto del método de envío de un pedido (los pedidos viejos siguen mostrando lo que tenían).
    window.textoEnvioNivan = function (p, modo) {
        if (!p) return "";
        if (!p.envioTipo) return p.envio || "";
        const base = p.envioTipo === "correo" ? "Envío por Correo Uruguayo" : p.envioTipo === "sucursal" ? "Envío a sucursal" : "Envío a domicilio";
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
                <strong>📦 Envío gratis por Correo Uruguayo: lo cubrís vos</strong>
                <p>El pedido llegó al envío gratis. Despachalo por <b>Correo Uruguayo</b> y pagá el envío (aproximadamente <b>${plata(p.envioAprox, p.pais)}</b>). <b>NIVAN no te lo devuelve</b>: es la condición de envío gratis que aceptaste al crear tu tienda.</p>
            </div>`;
                }
                return `<div class="pagoTempNivan">
                <strong>📦 Enviá este pedido por Correo Uruguayo</strong>
                <p>El comprador ya pagó el envío. Despachalo por <b>Correo Uruguayo</b> y pagalo vos. Al despachar tenés que cargar el <b>código de seguimiento</b>: el comprador tiene derecho a ver por dónde va su paquete.</p>
                <p> NIVAN te devuelve <b>${plata(p.envioCosto, p.pais)}</b> junto con el pago de la venta.</p>
                <p class="notaPagoTempNivan">Enviá siempre por Correo Uruguayo: es el envío que NIVAN te reconoce. Si lo despachás con otra empresa puede costarte más y NIVAN solo te devuelve ${plata(p.envioCosto, p.pais)}: la diferencia la ponés vos.</p>
            </div>`;
            }
            const tipo = p.envioTipo === "sucursal" ? "a la sucursal de la empresa de envíos" : "a domicilio";
            if (p.envioCosto > 0) {
                return `<div class="pagoTempNivan">
                <strong>📦 El comprador eligió envío ${tipo}: pagalo vos</strong>
                <p>Despachá el pedido con la empresa de envíos que prefieras y pagá el envío. Cuando todo salga bien, NIVAN te devuelve <b>${plata(p.envioCosto, p.pais)}</b> junto con el pago de la venta.</p>
                <p class="notaPagoTempNivan">Al despachar tenés que cargar el código de seguimiento: el comprador tiene derecho a ver por dónde va su paquete.</p>
                <p class="notaPagoTempNivan">Es un monto aproximado: cada empresa cobra distinto. Si te sale más barato, la diferencia es tuya. ${p.envioGratis ? "Para el comprador el envío fue gratis." : "El comprador ya pagó el envío en su compra."}</p>
            </div>`;
            }
            if (p.envioGratis) {
                const aprox = p.envioAprox > 0 ? ` (aproximadamente <b>${plata(p.envioAprox, p.pais)}</b>)` : "";
                return `<div class="pagoTempNivan">
                <strong>📦 Envío gratis ${tipo}: lo cubrís vos</strong>
                <p>El pedido llegó al envío gratis. Despachalo con la empresa de envíos que prefieras y pagá el envío${aprox}. Cargá el código de seguimiento al despachar: el comprador tiene derecho a ver por dónde va su paquete. <b>NIVAN no te lo devuelve</b>: es la condición de envío gratis que aceptaste al crear tu tienda.</p>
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
        adaptarSelect();
        actualizarResumen();
    }, 1000);
})();
