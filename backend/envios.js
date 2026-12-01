// ENVÍOS: cuánto cuesta el envío y quién lo paga. Argentina (sucursal o domicilio) y Uruguay (envío fijo por Correo Uruguayo).
//
//  - El comprador elige cómo recibir el pedido: en una SUCURSAL de la empresa de envíos o en su DOMICILIO.
//  - Si los productos del pedido (ya con el cupón descontado) llegan a ENVIO_AR_GRATIS_DESDE ($100.000), el envío es gratis para el comprador
//    y lo CUBRE EL VENDEDOR (lo acepta al crear su tienda o publicar: ver la cláusula en server.js y js/44-clausula-envio.js).
//    Si no llega, el comprador paga el envío y se suma al total que transfiere a NIVAN.
//  - El vendedor despacha y PAGA el envío a la empresa que prefiera.
//      · Envío que pagó el comprador: NIVAN se lo devuelve al vendedor junto con el pago de la venta, cuando se lo libera (después de que
//        todo salió bien): el costo aproximado del tipo de envío elegido. Si al vendedor le sale más barato, se queda con la diferencia.
//      · Envío gratis (pedido de $100.000 o más): NIVAN NO se lo devuelve. Lo paga el vendedor.
//  - La comisión de NIVAN (15%) se calcula solo sobre los productos, no sobre el envío.
//  - Se calcula por pedido (cada vendedor despacha su propio paquete).
// URUGUAY: un solo envío, por CORREO URUGUAYO, de $U 210 fijos (ENVIO_UY_CORREO). No hay elección de sucursal/domicilio.
//   - Si los productos del pedido (ya con el cupón descontado) llegan a ENVIO_UY_GRATIS_DESDE ($U 1.500), el envío es gratis para el comprador
//     y lo CUBRE EL VENDEDOR (misma cláusula que en Argentina): NIVAN no se lo devuelve.
//   - Si no llega, el comprador paga los $U 210 (se suman al total que transfiere a NIVAN) y NIVAN se los devuelve al vendedor junto con el pago de la venta.
//   Se le pide al vendedor que despache por Correo Uruguayo: con otra empresa puede salirle más caro y NIVAN solo reconoce esos $U 210.
// Los montos se pueden cambiar sin tocar código con las variables ENVIO_AR_GRATIS_DESDE, ENVIO_AR_SUCURSAL, ENVIO_AR_DOMICILIO, ENVIO_UY_CORREO y ENVIO_UY_GRATIS_DESDE.
'use strict';

function monto(nombre, porDefecto) {
    const v = Math.floor(Number(process.env[nombre]));
    return v > 0 && v < 1e9 ? v : porDefecto;
}
const AR = {
    gratisDesde: monto('ENVIO_AR_GRATIS_DESDE', 100000),
    sucursal: monto('ENVIO_AR_SUCURSAL', 16000),
    domicilio: monto('ENVIO_AR_DOMICILIO', 18000)
};

const UY = { gratisDesde: monto('ENVIO_UY_GRATIS_DESDE', 1500), correo: monto('ENVIO_UY_CORREO', 210) };

function configuracion() { return { AR: { gratisDesde: AR.gratisDesde, sucursal: AR.sucursal, domicilio: AR.domicilio }, UY: { gratisDesde: UY.gratisDesde, correo: UY.correo } }; }

// "Domicilio" y "Sucursal" son los valores nuevos; "Retiro" es el de las versiones anteriores de la app (retiro en punto = sucursal).
function tipoDe(texto) {
    const t = String(texto || '').trim().toLowerCase();
    if (t === 'domicilio') return 'domicilio';
    if (t === 'sucursal' || t === 'retiro') return 'sucursal';
    return '';
}

// Calcula el envío de UN pedido (Argentina y Uruguay):
//   totalProductos: lo que paga el comprador por los productos (con el cupón ya descontado)
//   hayVendedor:    false para productos del catálogo base, que no tienen vendedor al que devolverle el envío
// Resultado: { ok: false, error } si falta elegir bien el envío, o
//   { ok: true, envio: 'Domicilio'|'Sucursal', tipo, costo, comprador, gratis }
//   costo = lo que NIVAN le devuelve al vendedor (0 si el envío fue gratis: lo cubre el vendedor);
//   aprox = lo que cuesta aproximadamente el envío elegido (para avisarle al vendedor cuánto pagará); comprador = lo que paga el comprador (0 si es gratis).
function calcular(pais, textoEnvio, totalProductos, hayVendedor) {
    if (pais === 'UY') {   // Uruguay: siempre Correo Uruguayo, monto fijo; gratis desde UY.gratisDesde (da igual lo que mande la app)
        const gratisUY = Number(totalProductos) >= UY.gratisDesde;
        return { ok: true, envio: 'Correo Uruguayo', tipo: 'correo', costo: hayVendedor && !gratisUY ? UY.correo : 0, aprox: hayVendedor ? UY.correo : 0, comprador: gratisUY ? 0 : UY.correo, gratis: gratisUY };
    }
    if (pais !== 'AR') return null;
    const tipo = tipoDe(textoEnvio);
    if (!tipo) return { ok: false, error: 'Elegí si querés recibir tu pedido en una sucursal de envíos o en tu domicilio.' };
    const costoTipo = tipo === 'domicilio' ? AR.domicilio : AR.sucursal;
    const gratis = Number(totalProductos) >= AR.gratisDesde;
    return { ok: true, envio: tipo === 'domicilio' ? 'Domicilio' : 'Sucursal', tipo: tipo, costo: hayVendedor && !gratis ? costoTipo : 0, aprox: hayVendedor ? costoTipo : 0, comprador: gratis ? 0 : costoTipo, gratis: gratis };
}

module.exports = { calcular: calcular, configuracion: configuracion, tipoDe: tipoDe };
