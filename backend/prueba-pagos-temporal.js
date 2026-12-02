// Prueba del flujo de PAGOS TEMPORAL (transferencia manual). Levantá el servidor así:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 PAGO_TEMP_ALIAS=nivan.pagos PAGO_TEMP_CVU=0000003100012345678901 PAGO_TEMP_ALIAS_UY=nivan.uy PAGO_TEMP_CUENTA_UY=BROU-0012345 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-pagos-temporal.js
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
// Publicar exige haber aceptado la cláusula de envío gratis a cargo del vendedor (Argentina y Uruguay): acá se acepta sola.
const post = async function (ruta, cuerpo, cookie) {
    let r = await pedir('POST', ruta, cuerpo || {}, cookie);
    if (ruta === '/api/publicaciones/guardar' && r.e === 403 && r.j && r.j.clausulaEnvio) {
        await pedir('POST', '/api/vendedor/clausula-envio', { acepto: true }, cookie);
        r = await pedir('POST', ruta, cuerpo || {}, cookie);
    }
    return r;
};
const get = function (ruta, cookie) { return pedir('GET', ruta, undefined, cookie); };
// La selfie de verificación lleva un código que emite el servidor: acá se pide solo.
async function conCodigo(b) { const c = await post('/api/verificacion/codigo', {}); return Object.assign({}, b, { codigo: { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma } }); }

let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+59899123456', direccion: 'Calle 123', ciudad: 'Montevideo', codigoPostal: '11000', envio: 'Retiro', pago: 'Efectivo' };

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: 'UY' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    const vend = await reg('Vende Dora', 'vende' + t + '@gmail.com');
    const comp = await reg('Compra Dor', 'compra' + t + '@gmail.com');
    const otro = await reg('Tercero Pers', 'otro' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin);
    const aprobar = async function (u) { await post('/api/verificacion', await conCodigo({ fotos: { dniFrente: PNG, dniDorso: PNG, rostro: PNG } }), u.c); await post('/api/admin/verificacion/resolver', { usuarioId: u.id, decision: 'aprobada', dni: String(10000000 + Math.floor(Math.random() * 89999999)) }, admin); };
    await aprobar(vend); await aprobar(comp); await aprobar(otro);
    const idPub = 'pt' + t;
    r = await post('/api/publicaciones/guardar', { publicacion: { id: idPub, nombre: 'Campera real', precio: 1000, pais: 'UY', medios: [] } }, vend.c);
    chequear('(preparación) la vendedora publicó', r.e === 200, r.t);

    console.log('\nDatos de la cuenta de pago');
    r = await get('/api/pagos-temporal/datos', comp.c);
    chequear('la cuenta de arriba es la del país de la persona (Uruguay) y está activa', r.e === 200 && r.j.activo === true && r.j.alias === 'nivan.uy' && r.j.diasLiberacion === 30, r.t);
    chequear('trae las dos cuentas, distintas por país', r.j.paises && r.j.paises.AR.alias === 'nivan.pagos' && r.j.paises.UY.alias === 'nivan.uy' && r.j.paises.AR.alias !== r.j.paises.UY.alias, r.t);
    r = await get('/api/pagos-temporal/datos');
    chequear('sin sesión no responde', r.e === 401, r.t);

    console.log('\nLa compra nace "esperando pago"');
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 2, vendedorId: vend.id }] }, comp.c);
    chequear('compra creada', r.e === 200 && r.j.pedidos.length === 1, r.t);
    const ped = r.j.pedidos[0], numero = r.j.numeroPedido;
    chequear('estado esperando, total 2000 (desde $U 1.500: envío gratis a sucursal de Correo Uruguayo, lo cubre el vendedor), pago forzado a Transferencia', ped.pagoTemporal && ped.pagoTemporal.estado === 'esperando' && ped.pagoTemporal.totalGrupo === 2000 && ped.pago === 'Transferencia' && ped.envioTipo === 'sucursal' && ped.envioComprador === 0 && ped.envioCosto === 0 && ped.envioGratis === true && ped.envio === 'Sucursal', ped);
    r = await get('/api/pedidos', vend.c);
    chequear('la vendedora todavía NO ve el pedido', r.e === 200 && r.j.pedidos.length === 0, r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador sí lo ve', r.j.pedidos.length === 1, r.t);
    r = await get('/api/notificaciones', vend.c);
    chequear('AVISO: la vendedora recibe "te hicieron un pedido" apenas se compra (aunque falte el pago)', r.j.notificaciones && r.j.notificaciones.some(function (n) { return n.titulo === '¡Te hicieron un pedido!' && n.pedidoId === ped.id && n.cuenta === 'tienda' && n.pais === 'UY'; }), r.t);
    r = await get('/api/notificaciones', admin);
    chequear('AVISO: la administración recibe "Nueva compra" con el pedido', r.j.notificaciones && r.j.notificaciones.some(function (n) { return n.tipo === 'pagoNuevo' && n.texto.indexOf(numero) !== -1 && n.pais === 'UY'; }), r.t);
    r = await get('/api/notificaciones', comp.c);
    chequear('AVISO: el comprador no recibe el aviso de venta', !(r.j.notificaciones || []).some(function (n) { return n.titulo === '¡Te hicieron un pedido!' || n.tipo === 'pagoNuevo'; }), r.t);

    console.log('\nComprobante ("Ya pagué")');
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, otro.c);
    chequear('un tercero no puede subir comprobante de otro', r.e === 404, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: 'data:text/html;base64,PGI+' }, comp.c);
    chequear('rechaza archivos que no son imagen', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero }, comp.c);
    chequear('rechaza si falta la foto', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('sube el comprobante → verificando', r.e === 200 && r.j.pedidos[0].pagoTemporal.estado === 'verificando', r.t);
    r = await get('/api/notificaciones', admin);
    chequear('AVISO: la administración recibe "Comprobante para verificar"', r.j.notificaciones && r.j.notificaciones.some(function (n) { return n.tipo === 'pagoVerificar' && n.texto.indexOf(numero) !== -1; }), r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('no se puede subir dos veces mientras se verifica', r.e === 409, r.t);

    console.log('\nPanel de administración');
    r = await post('/api/admin/pagos-temporal/lista', {}, comp.c);
    chequear('un usuario común no entra al panel', r.e === 403, r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pend = r.j.pendientes && r.j.pendientes.find(function (x) { return x.numeroPedido === numero; });
    chequear('el pago aparece en pendientes con total y comprobante', r.e === 200 && pend && pend.total === 2000 && /^\/api\/medio\/[a-f0-9]{24}$/.test(pend.comprobante) && pend.comprador.email === 'cliente@gmail.com', r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, comp.c);
    chequear('el comprador no puede confirmar su propio pago', r.e === 403, r.t);

    console.log('\nRechazo y reintento');
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'rechazar', motivo: 'El monto no coincide.' }, admin);
    chequear('rechazado', r.e === 200, r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador ve "rechazado" con el motivo', r.j.pedidos[0].pagoTemporal.estado === 'rechazado' && r.j.pedidos[0].pagoTemporal.motivo === 'El monto no coincide.', r.t);
    r = await get('/api/notificaciones', comp.c);
    chequear('y le llegó un aviso', r.j.notificaciones && r.j.notificaciones.some(function (n) { return n.titulo.indexOf('No pudimos verificar') === 0; }), r.t);
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: numero, foto: PNG }, comp.c);
    chequear('puede volver a subir el comprobante', r.e === 200 && r.j.pedidos[0].pagoTemporal.estado === 'verificando', r.t);

    console.log('\nConfirmación');
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
    const antes = Date.now();
    chequear('confirmado, con fecha de liberación a ~30 días', r.e === 200 && Math.abs(r.j.liberarEl - (antes + 30 * 86400000)) < 60000, r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numero, decision: 'confirmar' }, admin);
    chequear('no se puede confirmar dos veces', r.e === 409, r.t);
    r = await get('/api/pedidos', vend.c);
    const pv = r.j.pedidos[0];
    chequear('ahora la vendedora ve el pedido, sin el comprobante', r.j.pedidos.length === 1 && pv.pagoTemporal.estado === 'confirmado' && pv.pagoTemporal.comprobante === undefined, r.t);
    r = await get('/api/notificaciones', vend.c);
    const av = r.j.notificaciones && r.j.notificaciones.find(function (n) { return n.tipo === 'venta'; });
    chequear('la vendedora (Uruguay) recibe el aviso automático pidiendo alias o cuenta con la fecha', av && /alias o cuenta bancaria/.test(av.texto) && /\d\d\/\d\d\/\d{4}/.test(av.texto) && av.pedidoId === numero, r.t);

    console.log('\nCVU / alias de la vendedora');
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'abc' }, vend.c);
    chequear('rechaza un alias inválido', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '1234' }, vend.c);
    chequear('rechaza una cuenta demasiado corta', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '<b>x</b> cuenta' }, vend.c);
    chequear('rechaza símbolos raros (<, >)', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'dora.vende.ropa' }, comp.c);
    chequear('el comprador no puede cargar el cobro', r.e === 404, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'dora.vende.ropa' }, vend.c);
    chequear('la vendedora carga su alias', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === 'dora.vende.ropa', r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '0000003100012345678901' }, vend.c);
    chequear('puede cambiarlo por un CVU de 22 números', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '' }, comp.c);
    chequear('el comprador no puede borrar el cobro de otra persona', r.e === 404, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '' }, vend.c);
    chequear('la vendedora puede borrar su cuenta (texto vacío)', r.e === 200 && !r.j.pedido.pagoTemporal.cobro, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: '0000003100012345678901' }, vend.c);
    chequear('y volver a cargarla', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador NO ve la cuenta de la vendedora', r.j.pedidos[0].pagoTemporal.cobro === undefined, r.t);

    console.log('\nEl celular no puede tocar el pago');
    const mio = (await get('/api/pedidos', vend.c)).j.pedidos[0];
    const falso = JSON.parse(JSON.stringify(mio)); falso.pagoTemporal = { estado: 'confirmado', liberarEl: 1, cobro: { cuenta: 'ladron.cuenta' } };
    r = await post('/api/pedidos/actualizar', { pedido: falso }, vend.c);
    chequear('mandar un pagoTemporal inventado no cambia nada', r.e === 200 && r.j.pedido.pagoTemporal.liberarEl > 1000 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    const fc = (await get('/api/pedidos', comp.c)).j.pedidos[0];
    const falso2 = JSON.parse(JSON.stringify(fc)); falso2.pagoTemporal.estado = 'confirmado'; falso2.pagoTemporal.liberarEl = 5;
    r = await post('/api/pedidos/actualizar', { pedido: falso2 }, comp.c);
    chequear('el comprador tampoco puede cambiar el estado del pago', r.e === 200 && r.j.pedido.pagoTemporal.liberarEl !== 5, r.t);

    console.log('\nLa vendedora ya puede trabajar el pedido');
    const ahoraPed = (await get('/api/pedidos', vend.c)).j.pedidos[0];
    const prep = JSON.parse(JSON.stringify(ahoraPed)); prep.aceptado = Date.now(); prep.estado = 'preparando'; prep.historial.push({ estado: 'preparando', fecha: Date.now() });
    r = await post('/api/pedidos/actualizar', { pedido: prep }, vend.c);
    chequear('sin botón "Aceptar": al preparar queda aceptado y pasa a preparando en un solo paso', r.e === 200 && r.j.pedido.estado === 'preparando' && r.j.pedido.aceptado > 0, r.t);

    console.log('\nLiberación');
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pl = r.j.porLiberar.find(function (x) { return x.pedidoId === numero; });
    chequear('aparece en "por liberar" con la cuenta, total y fecha', pl && pl.cuenta === '0000003100012345678901' && pl.total === 2000 && pl.envioReconocido === 0 && pl.productos === 2000 && pl.liberarEl > Date.now(), r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, vend.c);
    chequear('la vendedora no puede marcarse como pagada', r.e === 403, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, admin);
    chequear('admin lo marca como liberado', r.e === 200, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: numero, accion: 'liberado' }, admin);
    chequear('no se puede cerrar dos veces', r.e === 409, r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    chequear('sale de la lista', !r.j.porLiberar.some(function (x) { return x.pedidoId === numero; }), r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: numero, cuenta: 'otro.alias.nuevo' }, vend.c);
    chequear('ya no se puede cambiar la cuenta', r.e === 409, r.t);

    console.log('\nCompra con dos vendedores (un solo pago)');
    const vend2 = await reg('Vende Dos', 'vende2' + t + '@gmail.com'); await aprobar(vend2);
    await post('/api/publicaciones/guardar', { publicacion: { id: 'b' + t, nombre: 'Pollera', precio: 500, pais: 'UY', medios: [] } }, vend2.c);
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }, { id: 'b' + t, cantidad: 1, vendedorId: vend2.id }] }, comp.c);
    chequear('se crean 2 pedidos con el mismo total de pago (1500 + 210 de envío por cada vendedor = 1920)', r.e === 200 && r.j.pedidos.length === 2 && r.j.pedidos.every(function (p) { return p.pagoTemporal.totalGrupo === 1920; }), r.t);
    const num2 = r.j.numeroPedido;
    r = await post('/api/pagos-temporal/comprobante', { numeroPedido: num2, foto: PNG }, comp.c);
    chequear('un solo comprobante cubre los dos', r.e === 200 && r.j.pedidos.length === 2 && r.j.pedidos.every(function (p) { return p.pagoTemporal.estado === 'verificando'; }), r.t);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: num2, decision: 'confirmar' }, admin);
    chequear('se confirman los dos juntos', r.e === 200, r.t);
    r = await get('/api/pedidos', vend2.c);
    chequear('cada vendedora ve solo su pedido', r.j.pedidos.length === 1 && r.j.pedidos[0].vendedorNombre !== undefined, r.t);

    console.log('\nComprobante de la transferencia al vendedor (PDF)');
    const idVend2 = r.j.pedidos[0].id;
    const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idVend2, accion: 'liberado', comprobante: 'data:text/html;base64,PGI+' }, admin);
    chequear('un archivo que no es PDF ni imagen se rechaza (400)', r.e === 400, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idVend2, accion: 'liberado', comprobante: 'data:application/pdf;base64,' + Buffer.from('hola no soy pdf').toString('base64') }, admin);
    chequear('un falso PDF se rechaza (400)', r.e === 400, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idVend2, accion: 'liberado', comprobante: PDF }, admin);
    chequear('admin libera adjuntando el PDF', r.e === 200, r.t);
    r = await get('/api/pedidos', vend2.c);
    const urlPdf = r.j.pedidos[0].pagoTemporal.comprobanteLiberacion;
    chequear('la vendedora recibe el link del comprobante', typeof urlPdf === 'string' && urlPdf.indexOf('/api/medio/') === 0, r.t);
    r = await get(urlPdf, vend2.c);
    chequear('la vendedora puede abrir el PDF', r.e === 200 && r.t.indexOf('%PDF') === 0, String(r.e));
    r = await get(urlPdf, comp.c);
    chequear('el comprador no puede abrirlo (403)', r.e === 403, String(r.e));
    r = await get(urlPdf);
    chequear('sin sesión no se abre (401)', r.e === 401, String(r.e));
    r = await get(urlPdf, admin);
    chequear('la administradora sí lo abre', r.e === 200, String(r.e));
    r = await get('/api/pedidos', comp.c);
    chequear('el comprador no ve el link en su pedido', r.j.pedidos.every(function (x) { return !x.pagoTemporal || x.pagoTemporal.comprobanteLiberacion === undefined; }), r.t);
    r = await get('/api/notificaciones', vend2.c);
    chequear('la vendedora tiene el aviso de dinero liberado', JSON.stringify(r.j).indexOf('Te liberamos el dinero') >= 0, r.t.slice(0, 200));
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    chequear('quedan 2 por liberar (1 si ya se liberó uno con comprobante)', r.j.porLiberar.filter(function (x) { return x.numeroPedido === num2; }).length === 1, r.t);
    const idDev = r.j.porLiberar.find(function (x) { return x.numeroPedido === num2; }).pedidoId;
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idDev, accion: 'devuelto' }, admin);
    chequear('admin puede marcar una devolución al comprador', r.e === 200, r.t);

    console.log('\nArgentina: otra cuenta de NIVAN y otra validación');
    const idAR = 'ar' + t;
    await post('/api/vendedor/clausula-envio', { acepto: true }, vend.c);
    r = await post('/api/publicaciones/guardar', { publicacion: { id: idAR, nombre: 'Buzo argentino', precio: 3000, pais: 'AR', medios: [] } }, vend.c);
    chequear('(preparación) publicación de Argentina', r.e === 200, r.t);
    r = await post('/api/pedidos/crear', { pais: 'AR', datos: DATOS, items: [{ id: idAR, cantidad: 1, vendedorId: vend.id }] }, comp.c);
    chequear('compra en Argentina nace esperando pago', r.e === 200 && r.j.pedidos[0].pagoTemporal.estado === 'esperando' && r.j.pedidos[0].pais === 'AR', r.t);
    const numAR = r.j.numeroPedido, idPedAR = r.j.pedidos[0].id;
    await post('/api/pagos-temporal/comprobante', { numeroPedido: numAR, foto: PNG }, comp.c);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pAR = r.j.pendientes.find(function (x) { return x.numeroPedido === numAR; });
    chequear('el panel muestra la cuenta de Argentina para ese pago', pAR && pAR.pais === 'AR' && pAR.cuentaNivan.alias === 'nivan.pagos' && pAR.cuentaNivan.cvu === '0000003100012345678901', pAR);
    r = await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numAR, decision: 'confirmar' }, admin);
    chequear('confirmado', r.e === 200, r.t);
    r = await get('/api/notificaciones', vend.c);
    chequear('el aviso al vendedor argentino dice CVU o alias', r.j.notificaciones.some(function (n) { return n.pedidoId === idPedAR && /CVU o alias/.test(n.texto); }), r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: idPedAR, cuenta: 'BROU 0012345' }, vend.c);
    chequear('Argentina NO acepta una cuenta con espacios y banco', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: idPedAR, cuenta: '1234' }, vend.c);
    chequear('Argentina rechaza un CVU incompleto', r.e === 400, r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: idPedAR, cuenta: 'mi-tienda.ropa' }, vend.c);
    chequear('un alias con guion se guarda tal cual (no se le saca el guion)', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === 'mi-tienda.ropa', r.t);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: idPedAR, cuenta: '0000 0031-0001-2345-6789-01' }, vend.c);
    chequear('un CBU escrito con espacios y guiones se limpia a 22 números', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === '0000003100012345678901', r.t);
    // Uruguay: cuenta con banco
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }] }, comp.c);
    const idUY2 = r.j.pedidos[0].id, numUY2 = r.j.numeroPedido;
    await post('/api/pagos-temporal/comprobante', { numeroPedido: numUY2, foto: PNG }, comp.c);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const pUY = r.j.pendientes.find(function (x) { return x.numeroPedido === numUY2; });
    chequear('el panel muestra la cuenta de Uruguay para los pagos de Uruguay', pUY && pUY.pais === 'UY' && pUY.cuentaNivan.alias === 'nivan.uy', pUY);
    await post('/api/admin/pagos-temporal/resolver', { numeroPedido: numUY2, decision: 'confirmar' }, admin);
    r = await post('/api/pagos-temporal/cobro', { pedidoId: idUY2, cuenta: 'BROU 001234567-00001' }, vend.c);
    chequear('Uruguay acepta una cuenta con el banco', r.e === 200 && r.j.pedido.pagoTemporal.cobro.cuenta === 'BROU 001234567-00001', r.t);

    console.log('\nPedido cancelado después de pagado');
    const comprarYConfirmar = async function () {
        let q = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }] }, comp.c);
        const nn = q.j.numeroPedido, ii = q.j.pedidos[0].id;
        await post('/api/pagos-temporal/comprobante', { numeroPedido: nn, foto: PNG }, comp.c);
        await post('/api/admin/pagos-temporal/resolver', { numeroPedido: nn, decision: 'confirmar' }, admin);
        return ii;
    };
    const idCan = await comprarYConfirmar();
    let pc = JSON.parse(JSON.stringify((await get('/api/pedidos', vend.c)).j.pedidos.find(function (x) { return x.id === idCan; })));
    pc.estado = 'cancelado'; pc.cancelacion = { motivo: 'Sin stock', comentario: '', fecha: Date.now() }; pc.historial.push({ estado: 'cancelado', fecha: Date.now() });
    r = await post('/api/pedidos/actualizar', { pedido: pc }, vend.c);
    chequear('la vendedora cancela el pedido pagado', r.e === 200 && r.j.pedido.estado === 'cancelado', r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const cl = r.j.porLiberar.find(function (x) { return x.pedidoId === idCan; });
    chequear('el panel lo marca como cancelado, con el motivo', cl && cl.cancelado === true && cl.motivoCancelacion === 'Sin stock', cl);
    chequear('y los cancelados salen primero en la lista', r.j.porLiberar[0].cancelado === true, r.j.porLiberar.map(function (x) { return x.cancelado; }));
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idCan, accion: 'liberado' }, admin);
    chequear('NO se puede liberar al vendedor un pedido cancelado (409)', r.e === 409 && /cancelado/.test(r.j.error), r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idCan, accion: 'liberado', forzar: true }, admin);
    chequear('ni siquiera forzando', r.e === 409, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idCan, accion: 'devuelto' }, admin);
    chequear('sí se puede devolver al comprador', r.e === 200, r.t);

    console.log('\nReclamo del comprador antes de liberar');
    const idRec = await comprarYConfirmar();
    let pr = JSON.parse(JSON.stringify((await get('/api/pedidos', vend.c)).j.pedidos.find(function (x) { return x.id === idRec; })));
    pr.aceptado = Date.now(); r = await post('/api/pedidos/actualizar', { pedido: pr }, vend.c);
    pr = JSON.parse(JSON.stringify(r.j.pedido)); pr.estado = 'enviado'; pr.historial.push({ estado: 'enviado', fecha: Date.now() });
    r = await post('/api/pedidos/actualizar', { pedido: pr }, vend.c);
    chequear('(preparación) la vendedora lo envía', r.e === 200 && r.j.pedido.estado === 'enviado', r.t);
    let pe = JSON.parse(JSON.stringify((await get('/api/pedidos', comp.c)).j.pedidos.find(function (x) { return x.id === idRec; })));
    pe.estado = 'entregado'; pe.historial.push({ estado: 'entregado', fecha: Date.now() });
    r = await post('/api/pedidos/actualizar', { pedido: pe }, comp.c);
    chequear('(preparación) el comprador lo recibe', r.e === 200 && r.j.pedido.estado === 'entregado', r.t);
    pe = JSON.parse(JSON.stringify(r.j.pedido)); const ahoraR = Date.now();
    pe.reclamo = { tipo: 'devolucion', motivo: 'Llegó dañada o con fallas', comentario: 'No me quedó', fecha: ahoraR, estado: 'solicitado', respuesta: '', historial: [{ estado: 'solicitado', fecha: ahoraR }] };
    r = await post('/api/pedidos/actualizar', { pedido: pe }, comp.c);
    chequear('el comprador hace un reclamo', r.e === 200 && r.j.pedido.reclamo && r.j.pedido.reclamo.estado === 'solicitado', r.t);
    r = await post('/api/admin/pagos-temporal/lista', {}, admin);
    const rl = r.j.porLiberar.find(function (x) { return x.pedidoId === idRec; });
    chequear('el panel muestra el reclamo', rl && rl.reclamo && rl.reclamo.tipo === 'devolucion' && rl.reclamo.estado === 'solicitado' && rl.cancelado === false, rl);

    console.log('\nHistorial de devoluciones del comprador (HISTORIAL-DEVOLUCIONES)');
    chequear('la lista del panel trae el comprador, el motivo y lo que escribió', rl.compradorId === comp.id && rl.reclamo.motivo === 'Llegó dañada o con fallas' && rl.reclamo.comentario === 'No me quedó', rl);
    r = await post('/api/admin/historial-devoluciones', { usuarioId: comp.id }, admin);
    chequear('el historial por ID de cuenta muestra su reclamo con el comentario', r.e === 200 && r.j.resumen.reclamos === 1 && r.j.resumen.compras >= 2 && r.j.reclamos[0].comentario === 'No me quedó' && r.j.reclamos[0].estado === 'solicitado' && r.j.cuenta.id === comp.id, r.t);
    r = await post('/api/admin/historial-devoluciones', { texto: 'compra' + t + '@gmail.com' }, admin);
    chequear('se busca por email', r.e === 200 && r.j.cuenta && r.j.cuenta.id === comp.id && r.j.reclamos.length === 1, r.t);
    r = await post('/api/admin/historial-devoluciones', { texto: idRec }, admin);
    chequear('se busca por número de pedido (llega al comprador de ese pedido)', r.e === 200 && r.j.cuenta && r.j.cuenta.id === comp.id, r.t);
    r = await post('/api/admin/historial-devoluciones', { texto: 'Compra Dor' }, admin);
    chequear('se busca por nombre (una persona o varias para elegir)', r.e === 200 && (r.j.cuenta ? r.j.cuenta.id === comp.id : (r.j.coincidencias || []).some(function (x) { return x.id === comp.id; })), r.t);
    r = await post('/api/admin/historial-devoluciones', { usuarioId: otro.id }, admin);
    chequear('quien no reclamó tiene el historial vacío', r.e === 200 && r.j.resumen.reclamos === 0 && r.j.reclamos.length === 0, r.t);
    r = await post('/api/admin/historial-devoluciones', { texto: 'zzzz-no-existe-9' }, admin);
    chequear('una búsqueda sin resultados da 404', r.e === 404, r.t);
    r = await post('/api/admin/historial-devoluciones', { texto: 'a' }, admin);
    chequear('una búsqueda de 1 letra se rechaza (400)', r.e === 400, r.t);
    r = await post('/api/admin/historial-devoluciones', { usuarioId: comp.id }, comp.c);
    chequear('el comprador no puede ver historiales (403)', r.e === 403, r.t);
    r = await post('/api/admin/historial-devoluciones', { usuarioId: comp.id });
    chequear('sin sesión no responde (401)', r.e === 401, r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idRec, accion: 'liberado' }, admin);
    chequear('liberar con un reclamo abierto pide confirmación explícita (409)', r.e === 409 && /reclamo/.test(r.j.error), r.t);
    r = await post('/api/admin/pagos-temporal/cerrar', { pedidoId: idRec, accion: 'liberado', forzar: true }, admin);
    chequear('con confirmación explícita sí se puede', r.e === 200, r.t);

    console.log('\nLos comprobantes no se borran al editar publicaciones');
    r = await post('/api/pedidos/crear', { pais: 'UY', datos: DATOS, items: [{ id: idPub, cantidad: 1, vendedorId: vend.id }] }, vend2.c);
    const num3 = r.j.numeroPedido;
    await post('/api/pagos-temporal/comprobante', { numeroPedido: num3, foto: PNG }, vend2.c);
    const urlComp = (await post('/api/admin/pagos-temporal/lista', {}, admin)).j.pendientes.find(function (x) { return x.numeroPedido === num3; }).comprobante;
    await post('/api/publicaciones/guardar', { publicacion: { id: 'c' + t, nombre: 'Otra', precio: 10, pais: 'UY', medios: [] } }, vend2.c);
    r = await pedir('GET', urlComp, undefined, admin);
    chequear('el comprobante sigue disponible (para el admin) después de guardar otra publicación', r.e === 200, r.e);

    console.log('\nLos comprobantes son privados');
    r = await pedir('GET', urlComp);
    chequear('sin sesión no se ve (401)', r.e === 401, r.e);
    r = await pedir('GET', urlComp, undefined, otro.c);
    chequear('otra persona con el link exacto tampoco (403)', r.e === 403, r.e);
    r = await pedir('GET', urlComp, undefined, vend.c);
    chequear('ni siquiera el vendedor (403)', r.e === 403, r.e);
    r = await pedir('GET', urlComp, undefined, vend2.c);
    chequear('quien lo subió sí lo ve', r.e === 200, r.e);
    r = await pedir('GET', urlComp, undefined, admin);
    chequear('la administradora (con clave) lo ve', r.e === 200, r.e);
    await post('/api/admin/salir', {}, admin);
    r = await pedir('GET', urlComp, undefined, admin);
    chequear('la administradora con el panel bloqueado no lo ve (423)', r.e === 423, r.e);
    await post('/api/admin/entrar', { clave: CLAVE }, admin);

    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
