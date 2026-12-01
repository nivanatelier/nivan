// Prueba del COBRO DE PLANES PREMIUM (el servidor cobra y activa). Levantá el servidor así:
//   ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 PAGO_TEMP_ALIAS=nivan.pagos PAGO_TEMP_CVU=0000003100012345678901 PAGO_TEMP_ALIAS_UY=nivan.uy PAGO_TEMP_CUENTA_UY=BROU-0012345 NIVAN_DATOS=/tmp/otra node server.js
// y corré:  ADMIN_CLAVE=ClaveDelPanel123 node prueba-premium-pagos.js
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
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATOS = { nombre: 'Cliente Uno', email: 'cliente@gmail.com', telefono: '+59899123456', direccion: 'Calle 123', ciudad: 'Montevideo', codigoPostal: '11000', envio: 'Retiro', pago: 'Efectivo' };

(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    const reg = async function (nombre, mail, pais) { const r = await post('/api/registro', { aceptoTerminos: true, nombre: nombre, email: mail, password: pw, pais: pais || 'UY' }); return { c: r.c, id: r.j.usuario && r.j.usuario.id }; };
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c;
    const vend = await reg('Vende Dora', 'vendep' + t + '@gmail.com');
    const otro = await reg('Tercero Pers', 'otrop' + t + '@gmail.com');
    await post('/api/admin/entrar', { clave: CLAVE }, admin);

    console.log('\nSin pagar no hay plan');
    r = await get('/api/premium/estado');
    chequear('sin sesión no responde', r.e === 401, r.t);
    r = await get('/api/premium/estado', vend.c);
    chequear('al principio no tiene plan ni pago, y el cobro está activo', r.e === 200 && r.j.suscripcion === null && r.j.pago === null && r.j.cobroActivo === true, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'renovar', plan: 'vidriera', periodo: 'mensual' }, vend.c);
    chequear('no se puede renovar sin plan', r.e === 409, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'inexistente', periodo: 'mensual' }, vend.c);
    chequear('plan inválido rechazado', r.e === 409, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'destacada', periodo: 'mensual', monto: 1 }, vend.c);
    chequear('el monto lo fija el servidor (ignora el que mande el celular): 990 en Uruguay', r.e === 200 && r.j.pago.monto === 990 && r.j.pago.estado === 'esperando' && r.j.cuenta.alias === 'nivan.uy', r.t);
    const pagoId = r.j.pago.id;
    r = await get('/api/premium/estado', vend.c);
    chequear('todavía NO tiene plan activo', r.j.suscripcion === null, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'vidriera', periodo: 'mensual' }, vend.c);
    chequear('no puede abrir otro pago mientras tiene uno pendiente', r.e === 409, r.t);

    console.log('\nComprobante');
    r = await post('/api/premium/comprobante', { pagoId: pagoId, foto: PNG }, otro.c);
    chequear('un tercero no puede subir comprobante de otro', r.e === 404, r.t);
    r = await post('/api/premium/comprobante', { pagoId: pagoId, foto: 'data:text/html;base64,PGI+' }, vend.c);
    chequear('rechaza archivos que no son imagen', r.e === 400, r.t);
    r = await post('/api/premium/comprobante', { pagoId: pagoId, foto: PNG }, vend.c);
    chequear('sube el comprobante → verificando', r.e === 200 && r.j.pago.estado === 'verificando', r.t);
    r = await post('/api/premium/comprobante', { pagoId: pagoId, foto: PNG }, vend.c);
    chequear('no se puede subir dos veces mientras se verifica', r.e === 409, r.t);
    r = await get('/api/premium/estado', vend.c);
    chequear('con el comprobante enviado, todavía sin plan', r.j.suscripcion === null && r.j.pago.estado === 'verificando', r.t);

    console.log('\nPanel de administración');
    r = await post('/api/admin/premium/lista', {}, vend.c);
    chequear('un vendedor común no puede ver el panel', r.e === 403 || r.e === 401 || r.e === 423, r.e);
    r = await post('/api/admin/premium/resolver', { pagoId: pagoId, decision: 'confirmar' }, vend.c);
    chequear('un vendedor común no puede confirmarse su propio pago', r.e === 403 || r.e === 401 || r.e === 423, r.e);
    r = await get('/api/premium/estado', vend.c);
    chequear('…y sigue sin plan', r.j.suscripcion === null, r.t);
    r = await post('/api/admin/premium/lista', {}, admin);
    const mio = r.j.pendientes && r.j.pendientes.find(function (x) { return x.pagoId === pagoId; });
    chequear('la admin ve el pago con su monto y comprobante', r.e === 200 && mio && mio.monto === 990 && /^\/api\/medio\//.test(mio.comprobante), r.t);
    r = await post('/api/admin/premium/resolver', { pagoId: pagoId, decision: 'rechazar', motivo: 'No llegó la plata' }, admin);
    chequear('la admin rechaza', r.e === 200, r.t);
    r = await get('/api/premium/estado', vend.c);
    chequear('rechazado: sin plan y con el motivo', r.j.suscripcion === null && r.j.pago.estado === 'rechazado' && r.j.pago.motivo === 'No llegó la plata', r.t);
    r = await post('/api/premium/comprobante', { pagoId: pagoId, foto: PNG }, vend.c);
    chequear('puede volver a subir el comprobante', r.e === 200 && r.j.pago.estado === 'verificando', r.t);
    r = await post('/api/admin/premium/resolver', { pagoId: pagoId, decision: 'confirmar' }, admin);
    chequear('la admin confirma → se activa el plan', r.e === 200, r.t);
    r = await post('/api/admin/premium/resolver', { pagoId: pagoId, decision: 'confirmar' }, admin);
    chequear('no se puede confirmar dos veces', r.e === 409, r.t);
    r = await get('/api/premium/estado', vend.c);
    const sub = r.j.suscripcion;
    chequear('ahora sí: plan Tienda destacada mensual activo, pagó 990', sub && sub.plan === 'destacada' && sub.periodo === 'mensual' && sub.pagado === 990 && sub.vence > Date.now(), r.t);

    console.log('\nRenovar y mejorar');
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'vidriera', periodo: 'mensual' }, vend.c);
    chequear('con plan vigente no se puede "contratar" otro', r.e === 409, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'mejorar', plan: 'vidriera', periodo: 'mensual' }, vend.c);
    chequear('no se puede "mejorar" a un plan peor', r.e === 409, r.t);
    r = await post('/api/premium/solicitar', { tipo: 'renovar', plan: 'vidriera', periodo: 'anual' }, vend.c);
    chequear('renovar anual cobra el plan que ya tiene (destacada), con descuento: 990 × 12 × 0,8 = 9.500', r.e === 200 && r.j.pago.plan === 'destacada' && r.j.pago.monto === 9500, r.t);
    const idRen = r.j.pago.id;
    r = await post('/api/premium/cancelar-pago', { pagoId: idRen }, vend.c);
    chequear('puede cancelar un pago que no subió', r.e === 200 && r.j.pago.estado === 'cancelado', r.t);
    r = await post('/api/premium/solicitar', { tipo: 'renovar', plan: 'destacada', periodo: 'mensual' }, vend.c);
    const idRen2 = r.j.pago.id;
    await post('/api/premium/comprobante', { pagoId: idRen2, foto: PNG }, vend.c);
    await post('/api/admin/premium/resolver', { pagoId: idRen2, decision: 'confirmar' }, admin);
    r = await get('/api/premium/estado', vend.c);
    chequear('renovar suma 1 mes al vencimiento que ya tenía', r.j.suscripcion.vence > sub.vence + 27 * 86400000 && r.j.suscripcion.pagado === 1980, r.t);

    console.log('\nMejorar (otra cuenta con plan chico)');
    const v2 = await reg('Vende Dos', 'vende2p' + t + '@gmail.com');
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'vidriera', periodo: 'mensual' }, v2.c);
    const id2 = r.j.pago.id;
    await post('/api/premium/comprobante', { pagoId: id2, foto: PNG }, v2.c);
    await post('/api/admin/premium/resolver', { pagoId: id2, decision: 'confirmar' }, admin);
    r = await post('/api/premium/solicitar', { tipo: 'mejorar', plan: 'destacada', periodo: 'mensual' }, v2.c);
    chequear('mejorar cobra solo la diferencia: 990 − 290 = 700', r.e === 200 && r.j.pago.monto === 700, r.t);
    await post('/api/premium/comprobante', { pagoId: r.j.pago.id, foto: PNG }, v2.c);
    await post('/api/admin/premium/resolver', { pagoId: r.j.pago.id, decision: 'confirmar' }, admin);
    r = await get('/api/premium/estado', v2.c);
    chequear('queda en Tienda destacada con el mismo vencimiento y pagó 990 en total', r.j.suscripcion.plan === 'destacada' && r.j.suscripcion.pagado === 990, r.t);

    console.log('\nCancelar plan');
    r = await post('/api/premium/cancelar-plan', { sinUso: true }, v2.c);
    chequear('cancelar quita el plan', r.e === 200 && r.j.suscripcion === null, r.t);
    r = await get('/api/premium/estado', v2.c);
    chequear('y el servidor ya no lo tiene', r.j.suscripcion === null, r.t);

    console.log('\nFalta de datos y sin cuenta de pago');
    r = await post('/api/premium/solicitar', { tipo: 'contratar', plan: 'vidriera', periodo: 'mensual' });
    chequear('sin sesión no se puede pedir un pago', r.e === 401, r.t);

    console.log(fallos ? '\n' + fallos + ' PRUEBA(S) FALLARON' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
