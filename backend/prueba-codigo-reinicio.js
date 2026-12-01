// Prueba: un código de selfie usado NO se puede reusar aunque el servidor se reinicie, y los códigos usados ya vencidos se limpian solos.
// Esta prueba levanta (y reinicia) su propio servidor en el puerto 3057 con una carpeta de datos temporal: no hace falta arrancar nada antes.
//   node prueba-codigo-reinicio.js        (tarda unos 30 segundos: espera el primer barrido, que corre a los 20 s de arrancar)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3057, BASE = 'http://127.0.0.1:' + PORT;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nivan-cod-'));
const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let fallos = 0; const chk = (n, c, x) => { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; };
const esperar = ms => new Promise(ok => setTimeout(ok, ms));
async function post(ruta, b, cookie) { const r = await fetch(BASE + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookie || '' }, body: JSON.stringify(b || {}) }); const sc = r.headers.get('set-cookie'); return { e: r.status, j: await r.json().catch(() => ({})), c: sc ? sc.split(';')[0] : null }; }
let hijo = null;
async function levantar() {
    hijo = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: Object.assign({}, process.env, { PORT: String(PORT), NIVAN_DATOS: DIR, ADMIN_EMAILS: 'admin@gmail.com', ADMIN_CLAVE: 'ClaveDelPanel123', DNI_SECRETO: 'secreto-fijo-de-prueba' }), stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { try { const r = await fetch(BASE + '/'); if (r.ok) return; } catch (e) {} await esperar(250); }
    throw new Error('el servidor no arrancó');
}
async function apagar() { if (!hijo) return; const h = hijo; hijo = null; await new Promise(ok => { h.once('exit', ok); h.kill('SIGTERM'); }); await esperar(300); }
const leerBD = () => JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));

(async () => {
    const pw = 'Clave.Segura1', email = 'rei' + Date.now() + '@gmail.com';
    const fotos = { dniFrente: FOTO, dniDorso: FOTO, rostro: FOTO };
    await levantar();
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Rei Reinicio', email: email, password: pw, pais: 'UY' });
    let cookie = r.c;
    const pedir = async () => { const c = (await post('/api/verificacion/codigo', {})).j; return { codigo: c.codigo, vence: c.vence, firma: c.firma }; };
    const cod = await pedir();

    console.log('Antes del reinicio');
    r = await post('/api/verificacion', { fotos: fotos, codigo: cod }, cookie);
    chk('el código nuevo se acepta → 200', r.e === 200, r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: cod }, cookie);
    chk('usarlo otra vez → 400', r.e === 400, r.j);
    await esperar(300);
    chk('quedó registrado en la base como usado', (leerBD().conjuntos || []).some(e => e.coleccion === 'codigoVerifUsado'), leerBD().conjuntos);

    await apagar();
    // Se le agrega a la base un código usado que YA venció (valor = hace una hora): el barrido tiene que borrarlo.
    const bd = leerBD();
    bd.conjuntos.push({ coleccion: 'codigoVerifUsado', clave: 'viejo-ya-vencido', valor: String(Date.now() - 3600 * 1000), creado: 1 });
    fs.writeFileSync(path.join(DIR, 'db.json'), JSON.stringify(bd));

    console.log('Después de reiniciar el servidor');
    await levantar();
    r = await post('/api/login', { email: email, password: pw });
    cookie = r.c;
    chk('se pudo volver a entrar', r.e === 200 && !!cookie, r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: cod }, cookie);
    chk('el MISMO código sigue sin servir (400)', r.e === 400, r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: await pedir() }, cookie);
    chk('un código nuevo sí se acepta (200)', r.e === 200, r.j);

    console.log('Limpieza de códigos vencidos (espera ~25 s)');
    await esperar(25000);
    await apagar();
    const filas = (leerBD().conjuntos || []).filter(e => e.coleccion === 'codigoVerifUsado');
    chk('el código usado que ya venció se borró solo', !filas.some(e => e.clave === 'viejo-ya-vencido'), filas.map(e => e.clave));
    chk('los códigos usados que todavía valen se conservan (2)', filas.length === 2, filas.length);

    fs.rmSync(DIR, { recursive: true, force: true });
    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(async e => { console.error(e); await apagar(); process.exit(2); });
