// STOCK: el servidor descuenta las unidades al comprar y las devuelve si el pedido se cancela.
//
//  - Al crear un pedido se descuenta de cada publicación la cantidad comprada (de forma atómica en la base:
//    si dos personas piden la última unidad a la vez, solo una se la lleva).
//  - Si el pedido se cancela (el vendedor lo cancela, o vence sin pagar), las unidades vuelven a la publicación.
//  - Una publicación sin stock numérico (publicaciones muy viejas) no se controla, como antes.
//  - Los productos del catálogo base (sin vendedor) no tienen publicación: no se tocan.
'use strict';

// Junta las cantidades por publicación (la misma prenda en dos talles es una sola publicación).
function totalesPorPublicacion(items) {
    const mapa = new Map();
    (items || []).forEach(function (it) {
        if (!it || it.id == null) return;
        const id = String(it.id).slice(0, 40);
        const cant = Math.floor(Number(it.cantidad)) || 1;
        mapa.set(id, (mapa.get(id) || 0) + cant);
    });
    return mapa;
}

async function devolverLista(db, lista) {
    for (const x of lista) {
        try { await db.publicacionDevolverStock(x.id, x.cantidad); }
        catch (e) { console.error('[stock] no se pudo devolver el stock de ' + x.id + ':', e && e.message); }
    }
}

// Descuenta el stock de todas las prendas de un pedido (items con publicación). Si alguna no alcanza,
// devuelve lo que ya se había descontado y avisa cuál falló. Resultado: { ok:true, hechas } o { ok:false, id }.
async function reservar(db, items) {
    const hechas = [];
    for (const par of totalesPorPublicacion(items)) {
        const id = par[0], cantidad = par[1];
        const r = await db.publicacionDescontarStock(id, cantidad);   // true = descontó, false = no alcanza, null = sin control
        if (r === false) { await devolverLista(db, hechas); return { ok: false, id: id, cantidad: cantidad }; }
        if (r === true) hechas.push({ id: id, cantidad: cantidad });
    }
    return { ok: true, hechas: hechas };
}

// Devuelve el stock de lo que se había descontado (por ejemplo si falló algo después de reservar).
async function devolverReservadas(db, hechas) { await devolverLista(db, hechas || []); }

// Devuelve el stock de un pedido cancelado.
async function devolverDePedido(db, datosPedido) {
    if (!datosPedido || !datosPedido.vendedorId) return;   // sin vendedor = producto del catálogo base
    const lista = [];
    totalesPorPublicacion(datosPedido.items).forEach(function (cantidad, id) { lista.push({ id: id, cantidad: cantidad }); });
    await devolverLista(db, lista);
}

module.exports = { reservar: reservar, devolverReservadas: devolverReservadas, devolverDePedido: devolverDePedido };
