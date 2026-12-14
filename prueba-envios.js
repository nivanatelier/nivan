// Prueba de los ENVÍOS de Argentina y Uruguay (Uruguay: Correo Uruguayo a sucursal o a domicilio, $U 210, gratis desde $U 1.500): Argentina: envío gratis desde $100.000 (lo cubre el vendedor), costo a sucursal ($16.000) y a domicilio ($18.000),
// y la devolución del envío al vendedor cuando se le libera el pago. Levantá el servidor con el pago por transferencia activado:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 NIVAN_DATOS=/tmp/otra PAGO_TEMP_ALIAS=nivan.pagos PAGO_TEMP_CVU=0000003100012345678901 node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-envios.js
// (Sin las variables de pago se prueba todo menos la parte de "lo que se le libera al vendedor".)
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const CLAVE = process.env.ADMIN_CLAVE || 'ClaveDelPanel123';
function pedir(metodo, ruta, cuerpo, cookie) {
    return new Promise(function (ok, mal) {
        const u = new URL(ruta, BASE), d = cuerpo === undefined ? null : JSON.stringify(cuerpo);
        const h = {}; if (d !== null) h['Content-Type'] = 'application/json'; if (cookie) h.Cookie = cookie;
        const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: metodo, headers: h }, function (res) {
            let t = ''; res.on('data', function (c) { t += c; });
            res.on('end', function () { let j = {}; try { j = JSON.parse(t); } catch (e) {} const sc = res.headers['set-cookie']; ok({ e: res.statusCode, j: j, t: t, c: sc ? [].concat(sc)[0].split(';')[0] : null }); });
        });
        r.on('error', mal); if (d !== null) r.write(d); r.end();
    });
}
const post = function (ruta, cuerpo, cookie) { return pedir('POST', ruta, cuerpo || {}, cookie); };
const get = function (ruta, cookie) { return pedir('GET', ruta, undefined, cookie); };
// La selfie de verificación lleva un código que emite el servidor: acá se pide solo.
async function conCodigo(b) { const c = await post('/api/verificacion/codigo', {}); return Object.assign({}, b, { codigo: { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma } }); }

let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+5491123456789', direccion: 'Calle 123', ciudad: 'Rosario', codigoPostal: '2000', envio: 'Domicilio', pago: 'Transferencia' };

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: 'AR' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'AR' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    const v1 = await reg('Vende Uno', 'v1' + t + '@gmail.com'), v2 = await reg('Vende Dos', 'v2' + t + '@gmail.com'), comp = await reg('Compra Dor', 'c' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    const aprobar = async function (u) { await post('/api/verificacion', await conCodigo({ fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }), u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin); };
    await aprobar(v1); await aprobar(v2); await aprobar(comp);
    const aceptar = function (u) { return post('/api/vendedor/clausula-envio', { acepto: true }, u.c); };

    console.log('Cláusula: el envío gratis lo cubre el vendedor (hay que aceptarla antes de publicar, en Argentina y en Uruguay)');
    const v3 = await reg('Vende Tres', 'v3' + t + '@gmail.com'); await aprobar(v3);
    const pub3 = function (id, pais) { return post('/api/publicaciones/guardar', { publicacion: { id: id, nombre: 'Prenda ' + id, precio: 1000, pais: pais, medios: [] } }, v3.c); };
    r = await get('/api/vendedor/clausula-envio');
    chequear('sin sesión no responde', r.e === 401, r.t);
    r = await get('/api/vendedor/clausula-envio', v3.c);
    chequear('al principio no la aceptó y el monto es 100.000', r.e === 200 && r.j.aceptada === false && r.j.gratisDesde === 100000, r.t);
    r = await pub3('c3a' + t, 'AR');
    chequear('sin aceptarla no puede publicar en Argentina (403 con la marca clausulaEnvio)', r.e === 403 && r.j.clausulaEnvio === true, r.t);
    r = await pub3('c3u' + t, 'UY');
    chequear('en Uruguay también hay que aceptarla antes de publicar (403 con la marca clausulaEnvio)', r.e === 403 && r.j.clausulaEnvio === true, r.t);
    r = await post('/api/vendedor/clausula-envio', { acepto: false }, v3.c);
    chequear('"acepto: false" no cuenta', r.e === 400, r.t);
    r = await post('/api/vendedor/clausula-envio', {}, v3.c);
    chequear('sin el campo "acepto" tampoco', r.e === 400, r.t);
    r = await post('/api/vendedor/clausula-envio', { acepto: true });
    chequear('sin sesión no se puede aceptar', r.e === 401, r.t);
    r = await aceptar(v3);
    chequear('acepta la cláusula', r.e === 200 && r.j.aceptada === true, r.t);
    r = await get('/api/vendedor/clausula-envio', v3.c);
    chequear('queda guardada', r.j.aceptada === true, r.t);
    r = await pub3('c3a' + t, 'AR');
    chequear('ahora sí publica en Argentina', r.e === 200, r.t);
    await aceptar(v1); await aceptar(v2);
    const publicar = function (id, precio, vend, pais) { return post('/api/publicaciones/guardar', { publicacion: { id: id, nombre: 'Prenda ' + id, precio: precio, pais: pais || 'AR', medios: [] } }, vend.c); };
    const P50 = 'e50' + t, P90 = 'e90' + t, P99 = 'e99' + t, P100 = 'e100' + t, Q50 = 'q50' + t, U1 = 'u1' + t;
    await publicar(P50, 50000, v1); await publicar(P90, 90000, v1); await publicar(P99, 99999, v1); await publicar(P100, 100000, v1); await publicar(Q50, 50000, v2); await publicar(U1, 1000, v1, 'UY');
    const item = function (id, vend, cantidad) { return { id: id, cantidad: cantidad || 1, vendedorId: vend.id, nombre: 'x', precioUnitario: 1 }; };
    const comprar = function (items, envio, extra) { return post('/api/pedidos/crear', Object.assign({ pais: 'AR', datos: Object.assign({}, DATOS, { envio: envio }), items: items }, extra || {}), comp.c); };

    console.log('Montos vigentes');
    r = await get('/api/envios');
    chequear('GET /api/envios devuelve gratis desde 100.000, sucursal 16.000 y domicilio 18.000', r.e === 200 && r.j.AR && r.j.AR.gratisDesde === 100000 && r.j.AR.sucursal === 16000 && r.j.AR.domicilio === 18000, r.t);

    console.log('Pedido de menos de $100.000: el comprador paga el envío');
    r = await comprar([item(P50, v1)], 'Sucursal');
    let p = r.j.pedidos && r.j.pedidos[0];
    chequear('a sucursal: total 50.000 + 16.000 = 66.000', r.e === 200 && p.total === 66000 && p.envioComprador === 16000 && p.envioGratis === false && p.productosTotal === 50000, r.t);
    chequear('guarda tipo de envío y lo que se le devuelve al vendedor (16.000)', p && p.envioTipo === 'sucursal' && p.envioCosto === 16000 && p.envio === 'Sucursal', p);
    r = await comprar([item(P50, v1)], 'Domicilio');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('a domicilio: total 50.000 + 18.000 = 68.000', r.e === 200 && p.total === 68000 && p.envioComprador === 18000 && p.envioTipo === 'domicilio' && p.envioCosto === 18000, r.t);
    r = await comprar([item(P50, v1)], 'Retiro');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('"Retiro" (versiones viejas de la app) se toma como sucursal', r.e === 200 && p.envioTipo === 'sucursal' && p.total === 66000, r.t);
    r = await comprar([item(P50, v1, 2)], 'Domicilio');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('2 unidades (100.000) ya son envío gratis', r.e === 200 && p.total === 100000 && p.envioComprador === 0 && p.envioGratis === true, r.t);
    chequear('envío gratis: NIVAN no se lo devuelve al vendedor (envioCosto 0) y se guarda cuánto cuesta (18.000)', p && p.envioCosto === 0 && p.envioAprox === 18000, p);

    console.log('Envío gratis desde $100.000 (lo cubre el vendedor)');
    r = await comprar([item(P90, v1)], 'Domicilio');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('90.000 (el viejo mínimo): ya no es gratis, paga envío (108.000)', r.e === 200 && p.total === 108000 && p.envioComprador === 18000 && p.envioGratis === false && p.envioCosto === 18000, r.t);
    r = await comprar([item(P99, v1)], 'Domicilio');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('99.999: todavía paga envío (117.999)', r.e === 200 && p.total === 117999 && p.envioComprador === 18000, r.t);
    r = await comprar([item(P100, v1)], 'Sucursal');
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('100.000 a sucursal: gratis para el comprador y al vendedor NO se le devuelve el envío (cuesta 16.000, lo cubre él)', r.e === 200 && p.total === 100000 && p.envioComprador === 0 && p.envioGratis === true && p.envioCosto === 0 && p.envioAprox === 16000, r.t);

    console.log('El cupón se descuenta antes de mirar si llega a $100.000');
    r = await post('/api/cupones/crear', { cupon: { codigo: 'DESC15', tipo: 'porcentaje', valor: 15 } }, v1.c);
    chequear('(preparación) cupón del 15%', r.e === 200, r.t);
    r = await comprar([item(P100, v1)], 'Domicilio', { cupon: { codigo: 'DESC15' } });
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('100.000 − 15% = 85.000 (menos de 100.000) → paga envío: total 103.000', r.e === 200 && p.productosTotal === 85000 && p.envioComprador === 18000 && p.total === 103000, r.t);

    console.log('Cada vendedor es un pedido aparte');
    r = await comprar([item(P100, v1), item(Q50, v2)], 'Sucursal');
    const pa = (r.j.pedidos || []).find(function (x) { return x.vendedorId === v1.id; }), pb = (r.j.pedidos || []).find(function (x) { return x.vendedorId === v2.id; });
    chequear('dos pedidos: el de 100.000 es gratis y el de 50.000 paga 16.000', r.e === 200 && pa && pb && pa.total === 100000 && pa.envioGratis === true && pb.total === 66000 && pb.envioComprador === 16000, r.t);

    console.log('Hay que elegir bien el envío');
    const antes = (await get('/api/pedidos', comp.c)).j.pedidos.length;
    r = await comprar([item(P50, v1)], 'Moto');
    chequear('un método inventado en Argentina → 400', r.e === 400 && /sucursal|domicilio/i.test(r.j.error || ''), r.t);
    r = await post('/api/pedidos/crear', { pais: 'AR', datos: Object.assign({}, DATOS, { envio: '' }), items: [item(P50, v1)] }, comp.c);
    chequear('sin método → 400', r.e === 400, r.t);
    chequear('y no se creó ningún pedido', (await get('/api/pedidos', comp.c)).j.pedidos.length === antes, antes);

    console.log('Uruguay: Correo Uruguayo, a sucursal o a domicilio');
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: Object.assign({}, DATOS, { envio: 'Sucursal' }), items: [item(U1, v1, 2)] }, comp.c);
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('2.000 (desde $U 1.500) a sucursal: envío gratis, lo cubre el vendedor (envioCosto 0, aprox 210)', r.e === 200 && p.total === 2000 && p.envio === 'Sucursal' && p.envioTipo === 'sucursal' && p.envioComprador === 0 && p.envioCosto === 0 && p.envioAprox === 210 && p.envioGratis === true, r.t);
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: Object.assign({}, DATOS, { envio: 'Domicilio' }), items: [item(U1, v1, 2)] }, comp.c);
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('2.000 a domicilio: envío gratis y queda como domicilio', r.e === 200 && p.total === 2000 && p.envio === 'Domicilio' && p.envioTipo === 'domicilio' && p.envioGratis === true, r.t);
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: Object.assign({}, DATOS, { envio: 'Retiro' }), items: [item(U1, v1, 1)] }, comp.c);
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('1.000 (menos de $U 1.500) con \"Retiro\" (app vieja) = sucursal: paga $U 210, total 1.210, y se le devuelve al vendedor', r.e === 200 && p.total === 1210 && p.envioTipo === 'sucursal' && p.envioComprador === 210 && p.envioCosto === 210 && p.envioGratis === false, r.t);
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: Object.assign({}, DATOS, { envio: 'Domicilio' }), items: [item(U1, v1, 1)] }, comp.c);
    p = r.j.pedidos && r.j.pedidos[0];
    chequear('1.000 a domicilio: paga $U 210, total 1.210', r.e === 200 && p.total === 1210 && p.envioTipo === 'domicilio' && p.envioComprador === 210 && p.envioCosto === 210 && p.envioGratis === false, r.t);
    const antesUY = (await get('/api/pedidos', comp.c)).j.pedidos.length;
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: Object.assign({}, DATOS, { envio: 'Teletransporte' }), items: [item(U1, v1, 1)] }, comp.c);
    chequear('un método inventado en Uruguay → 400', r.e === 400 && /sucursal|domicilio/i.test(r.j.error || ''), r.t);
    chequear('y no se creó ningún pedido en Uruguay', (await get('/api/pedidos', comp.c)).j.pedidos.length === antesUY, antesUY);

    console.log('Lo que se le libera al vendedor (productos − comisión + envío)');
    r = await get('/api/pagos-temporal/datos', comp.c);
    if (!(r.e === 200 && r.j.paises && r.j.paises.AR && r.j.paises.AR.activo)) {
        console.log('  (saltado: el servidor no tiene PAGO_TEMP_ALIAS, no hay pago por transferencia)');
    } else {
        const pagar = async function (idPub, vend, envio) {
            const c = await comprar([item(idPub, vend)], envio);
            const ped = c.j.pedidos[0], numero = c.j.numeroPedido;
            await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
            const ok = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
            return { ped: ped, numero: numero, ok: ok };
        };
        const A = await pagar(P50, v1, 'Domicilio');
        chequear('(preparación) pago confirmado de 68.000', A.ok.e === 200 && A.ped.total === 68000, A.ok.t);
        r = await get('/api/pedidos', v1.c);
        let pv = r.j.pedidos.find(function (x) { return x.id === A.ped.id; });
        const pt = pv && pv.pagoTemporal;
        chequear('la vendedora ve el envío que eligió el comprador', pv && pv.envioTipo === 'domicilio' && pv.envioCosto === 18000, pv);
        chequear('recibe 50.000 − 7.500 de comisión + 18.000 de envío = 60.500', pt && pt.productosMonto === 50000 && pt.comisionMonto === 7500 && pt.envioReconocido === 18000 && pt.netoMonto === 60500, pt);
        r = await get('/api/pedidos', comp.c);
        const pc = r.j.pedidos.find(function (x) { return x.id === A.ped.id; });
        chequear('el comprador no ve la comisión ni lo que recibe el vendedor', pc && pc.pagoTemporal && pc.pagoTemporal.comisionMonto === undefined && pc.pagoTemporal.netoMonto === undefined && pc.pagoTemporal.envioReconocido === undefined, pc && pc.pagoTemporal);
        r = await post('/api/admin/pagos-temporal/lista', {}, admin);
        let fila = (r.j.porLiberar || []).find(function (x) { return x.pedidoId === A.ped.id; });
        chequear('el panel de NIVAN dice transferir 60.500 (68.000 total, 50.000 de productos, envío 18.000)', fila && fila.neto === 60500 && fila.total === 68000 && fila.productos === 50000 && fila.comision === 7500 && fila.envioReconocido === 18000 && fila.envioTipo === 'domicilio', fila);
        await post('/api/pagos-temporal/cobro', { pedidoId: A.ped.id, cuenta: 'dora.vende.ropa' }, v1.c);
        r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: A.ped.id, accion: 'liberado' }, admin);
        chequear('NIVAN marca el pago como liberado', r.e === 200, r.t);
        r = await get('/api/pedidos', v1.c);
        pv = r.j.pedidos.find(function (x) { return x.id === A.ped.id; });
        chequear('queda guardado lo liberado: 60.500', pv.pagoTemporal.liberado === true && pv.pagoTemporal.netoMonto === 60500, pv.pagoTemporal);
        r = await get('/api/notificaciones', v1.c);
        chequear('el aviso de liberación nombra el envío', (r.j.notificaciones || []).some(function (n) { return n.titulo === 'Te liberamos el dinero' && /envío/.test(n.texto) && /60\.500/.test(n.texto); }), (r.j.notificaciones || []).map(function (n) { return n.texto; }));

        const B = await pagar(P100, v1, 'Sucursal');
        r = await post('/api/admin/pagos-temporal/lista', {}, admin);
        fila = (r.j.porLiberar || []).find(function (x) { return x.pedidoId === B.ped.id; });
        chequear('envío gratis: 100.000 − 15.000 = 85.000 (el envío lo cubre el vendedor, NIVAN no lo devuelve)', fila && fila.total === 100000 && fila.neto === 85000 && fila.envioReconocido === 0 && fila.envioGratis === true, fila);
        r = await get('/api/notificaciones', v1.c);
        chequear('el aviso de venta dice que el pedido tiene envío gratis y corre por su cuenta (sin mencionar la cláusula)', (r.j.notificaciones || []).some(function (n) { return /tiene envío gratis y corre por tu cuenta/.test(n.texto || '') && !/aceptaste/.test(n.texto || '') && n.pedidoId === B.ped.id; }), (r.j.notificaciones || []).map(function (n) { return n.texto; }));
    }

    console.log(fallos ? '\n' + fallos + ' fallo(s)' : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
