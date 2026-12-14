// Prueba del PIN y de "Sesiones activas". Arrancá el servidor con:  NIVAN_DATOS=/tmp/otra node server.js
// y corré:  node prueba-sesiones.js
'use strict';
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:' + (process.env.PORT || 3000);
function pedir(ruta, cuerpo, cookie) {
    return new Promise(function (ok, mal) {
        const u = new URL(ruta, BASE), d = cuerpo === undefined ? null : JSON.stringify(cuerpo);
        const h = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/120 Mobile Safari/537.36' };
        if (cookie) h.Cookie = cookie;
        const r = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: d === null ? 'GET' : 'POST', headers: h }, function (res) {
            let t = ''; res.on('data', function (c) { t += c; });
            res.on('end', function () {
                let j = {}; try { j = JSON.parse(t); } catch (e) {}
                const sc = (res.headers['set-cookie'] || []).map(function (x) { return x.split(';')[0]; }).find(function (x) { return x.indexOf('nivan_sid=') === 0; });
                ok({ e: res.statusCode, j: j, c: sc || null });
            });
        });
        r.on('error', mal); if (d !== null) r.write(d); r.end();
    });
}
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
(async function () {
    const pw = 'Clave.Segura1', email = 'ses' + Date.now() + '@gmail.com';
    let r = await pedir('/api/registro', { aceptoTerminos: true, nombre: 'Dueña Cuenta', email: email, password: pw, pais: 'UY' });
    const dueno = r.c;
    r = await pedir('/api/pin/estado', undefined, dueno);
    chequear('Al registrarse no tiene PIN', r.e === 200 && r.j.tienePin === false && r.j.nuevas === 0, r);
    r = await pedir('/api/sesiones', undefined, dueno);
    chequear('Sin PIN no se ven las sesiones → 423', r.e === 423, r);

    console.log('\nCrear PIN');
    r = await pedir('/api/pin/crear', { password: 'otra', pin: '4821' }, dueno);
    chequear('Contraseña incorrecta → 403', r.e === 403, r);
    r = await pedir('/api/pin/crear', { password: pw, pin: '1234' }, dueno);
    chequear('PIN fácil rechazado', r.e === 400, r);
    r = await pedir('/api/pin/crear', { password: pw, pin: '12' }, dueno);
    chequear('PIN corto rechazado', r.e === 400, r);
    r = await pedir('/api/pin/crear', { password: pw, pin: '4821' }, dueno);
    chequear('PIN creado', r.e === 200 && r.j.ok, r);
    r = await pedir('/api/pin/crear', { password: pw, pin: '7305' }, dueno);
    chequear('No se puede crear dos veces → 409', r.e === 409, r);

    console.log('\nOtro dispositivo entra con la contraseña');
    r = await pedir('/api/login', { email: email, password: pw });
    const intruso = r.c;
    chequear('Login desde otro dispositivo', r.e === 200 && intruso && intruso !== dueno, r);
    r = await pedir('/api/pin/estado', undefined, dueno);
    chequear('El dueño ve el puntito rojo (1 nueva)', r.j.nuevas === 1, r);
    const miIdDueno = r.j.miId;
    r = await pedir('/api/pin/estado', undefined, intruso);
    chequear('El intruso NO ve puntito por la sesión del dueño', r.j.nuevas === 0, r);
    const miIdIntruso = r.j.miId;
    r = await pedir('/api/notificaciones?desde=0', undefined, dueno);
    const av = (r.j.notificaciones || r.j.avisos || []).find(function (n) { return n.tipo === 'sesionNueva'; });
    chequear('Al dueño le llega la notificación dentro de la app', !!av && av.extra && av.extra.sid === miIdIntruso, r.j);

    console.log('\nEl intruso no puede sacar al dueño');
    r = await pedir('/api/sesiones', undefined, intruso);
    chequear('Sin PIN → 423', r.e === 423, r);
    r = await pedir('/api/sesiones/cerrar', { id: miIdDueno }, intruso);
    chequear('Cerrar sin PIN → 423', r.e === 423, r);
    r = await pedir('/api/sesiones/cerrar-otras', {}, intruso);
    chequear('Cerrar otras sin PIN → 423', r.e === 423, r);
    for (let i = 1; i <= 5; i++) r = await pedir('/api/pin/verificar', { pin: '0000' }, intruso);
    chequear('A los 5 fallos queda bloqueado → 429', r.e === 429 && r.j.bloqueada, r);
    r = await pedir('/api/pin/verificar', { pin: '4821' }, intruso);
    chequear('Bloqueado aunque acierte → 429', r.e === 429, r);
    r = await pedir('/api/sesiones', undefined, dueno);
    chequear('El dueño sigue adentro (acaba de poner su PIN, sigue desbloqueado)', r.e === 200 && r.j.sesiones.length === 2, r);

    console.log('\nEl dueño revisa y saca al intruso');
    // el bloqueo es por cuenta; se destraba reiniciando el archivo de datos, así que usamos otra cuenta para el resto
    const email2 = 'ses2' + Date.now() + '@gmail.com';
    r = await pedir('/api/registro', { aceptoTerminos: true, nombre: 'Otra Cuenta', email: email2, password: pw, pais: 'UY' });
    const d2 = r.c;
    await pedir('/api/pin/crear', { password: pw, pin: '4821' }, d2);
    r = await pedir('/api/login', { email: email2, password: pw });
    const i2 = r.c;
    r = await pedir('/api/pin/verificar', { pin: '9999' }, d2);
    chequear('PIN incorrecto → 403 con intentos restantes', r.e === 403 && /intentos/.test(r.j.error), r);
    r = await pedir('/api/pin/verificar', { pin: '4821' }, d2);
    chequear('PIN correcto', r.e === 200, r);
    r = await pedir('/api/sesiones', undefined, d2);
    chequear('Lista con 2 sesiones y una marcada como esta', r.e === 200 && r.j.sesiones.length === 2 && r.j.sesiones.filter(function (s) { return s.esta; }).length === 1, r);
    chequear('No se expone el token completo ni la IP completa', r.j.sesiones.every(function (s) { return s.id.length === 16 && !/\d+\.\d+\.\d+\.\d+$/.test(s.ip) || s.ip === ''; }), r.j);
    r = await pedir('/api/pin/estado', undefined, d2);
    chequear('Al revisar, el puntito rojo se apaga', r.j.nuevas === 0, r);
    r = await pedir('/api/sesiones', undefined, d2);
    const otra = r.j.sesiones.find(function (s) { return !s.esta; });
    r = await pedir('/api/sesiones/cerrar', { id: r.j.sesiones.find(function (s) { return s.esta; }).id }, d2);
    chequear('No puede cerrar la propia por esta vía → 400', r.e === 400, r);
    r = await pedir('/api/sesiones/cerrar', { id: otra.id }, d2);
    chequear('Cierra la del intruso', r.e === 200, r);
    r = await pedir('/api/pin/estado', undefined, i2);
    chequear('El intruso queda afuera (401)', r.e === 401, r);

    console.log('\nCambiar PIN');
    r = await pedir('/api/pin/cambiar', { actual: '0001', nuevo: '7305' }, d2);
    chequear('Con PIN actual incorrecto → 403', r.e === 403, r);
    r = await pedir('/api/pin/cambiar', { actual: '4821', nuevo: '7305' }, d2);
    chequear('Con PIN actual correcto', r.e === 200, r);
    r = await pedir('/api/pin/verificar', { pin: '7305' }, d2);
    chequear('Funciona el PIN nuevo', r.e === 200, r);

    console.log(fallos ? '\n' + fallos + ' fallos' : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
