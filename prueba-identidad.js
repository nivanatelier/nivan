// Prueba de la verificación de identidad: documento repetido, número obligatorio al aprobar, liberar el documento y borrado automático de fotos.
// Servidor: ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 VERIF_FOTOS_DIAS=0.00001 NIVAN_DATOS=/tmp/x node server.js  →  node prueba-identidad.js
// (VERIF_FOTOS_DIAS=0.00001 son unos 1,5 segundos: así se ve el borrado automático. El primer barrido corre a los 20 segundos de arrancar.)
'use strict';
const BASE = process.env.BASE || 'http://127.0.0.1:' + (process.env.PORT || 3000);
const CLAVE = process.env.ADMIN_CLAVE || 'ClaveDelPanel123';
async function post(ruta, b, cookie) { const r = await fetch(BASE + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookie || '' }, body: JSON.stringify(b || {}) }); const sc = r.headers.get('set-cookie'); return { e: r.status, j: await r.json().catch(() => ({})), c: sc ? sc.split(';')[0] : null }; }
let fallos = 0; function chk(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + JSON.stringify(x))); if (!c) fallos++; }
const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const esperar = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
(async () => {
    const pw = 'Clave.Segura1', t = Date.now();
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c; await post('/api/admin/entrar', { clave: CLAVE }, admin);
    async function persona(n) { const x = await post('/api/registro', { aceptoTerminos: true, nombre: n, email: n.toLowerCase().replace(/\s/g, '') + t + '@gmail.com', password: pw, pais: 'UY' }); return { c: x.c, id: x.j.usuario.id }; }
    const pedirCodigo = async function () { const c = await post('/api/verificacion/codigo', {}); return { codigo: c.j.codigo, vence: c.j.vence, firma: c.j.firma }; };
    const mandar = async function (p) { return post('/api/verificacion', { fotos: { dniFrente: FOTO, dniDorso: FOTO, rostro: FOTO }, codigo: await pedirCodigo() }, p.c); };
    const aprobar = function (p, dni) { return post('/api/admin/verificacion/resolver', { usuarioId: p.id, decision: 'aprobada', dni: dni }, admin); };
    const DOC = String(20000000 + (t % 9000000));
    const A = await persona('Ana Uno'), B = await persona('Beto Dos'), C = await persona('Carla Tres');
    console.log('Código de la selfie');
    const fotos = { dniFrente: FOTO, dniDorso: FOTO, rostro: FOTO };
    r = await post('/api/verificacion', { fotos: fotos }, A.c);
    chk('sin código no se puede enviar → 400', r.e === 400, r.j);
    let cod = await pedirCodigo();
    chk('el código tiene 4 números', /^\d{4}$/.test(cod.codigo), cod);
    r = await post('/api/verificacion', { fotos: fotos, codigo: { codigo: cod.codigo === '0000' ? '1111' : '0000', vence: cod.vence, firma: cod.firma } }, A.c);
    chk('un código cambiado a mano (firma que no coincide) → 400', r.e === 400, r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: { codigo: cod.codigo, vence: Date.now() - 1000, firma: cod.firma } }, A.c);
    chk('un código vencido → 400', r.e === 400, r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: cod }, A.c);
    chk('con el código que dio el servidor → 200 y queda pendiente', r.e === 200 && r.j.verificacion.estado === 'pendiente', r.j);
    r = await post('/api/verificacion', { fotos: fotos, codigo: cod }, B.c);
    chk('el mismo código no se puede usar dos veces → 400', r.e === 400, r.j);
    r = await post('/api/admin/verificaciones', {}, admin);
    const pa = r.j.pendientes.find(function (x) { return x.id === A.id; });
    chk('quien revisa ve el código de la selfie en el panel', pa && pa.codigo === cod.codigo, r.j);
    await mandar(B); await mandar(C);

    console.log('Número de documento al aprobar');
    r = await aprobar(A, '');
    chk('sin número no se puede aprobar → 400', r.e === 400, r.j);
    r = await aprobar(A, '12');
    chk('un número inválido (muy corto) → 400', r.e === 400, r.j);
    r = await aprobar(A, DOC.slice(0, 2) + '.' + DOC.slice(2, 5) + '.' + DOC.slice(5));
    chk('con puntos igual se acepta (solo cuentan los números)', r.e === 200, r.j);

    console.log('Documento repetido');
    r = await aprobar(B, DOC);
    chk('el mismo documento en otra cuenta → 409 y dice cuál', r.e === 409 && /Ana Uno/.test(r.j.error || ''), r.j);
    r = await post('/api/admin/verificaciones', {}, admin);
    chk('Beto sigue pendiente', r.j.pendientes.some(function (x) { return x.id === B.id; }), r.j);
    r = await aprobar(B, String(Number(DOC) + 1));
    chk('otro documento sí se aprueba', r.e === 200, r.j);

    console.log('Cancelar identidad libera el documento');
    r = await post('/api/admin/verificacion/cancelar', { usuarioId: A.id, motivo: 'prueba' }, admin);
    chk('se cancela la identidad de Ana', r.e === 200, r.j);
    r = await aprobar(C, DOC);
    chk('ahora ese documento se puede usar en otra cuenta', r.e === 200, r.j);

    console.log('Rechazar no pide número');
    const D = await persona('Dario Cuatro'); await mandar(D);
    r = await post('/api/admin/verificacion/resolver', { usuarioId: D.id, decision: 'rechazada', motivo: 'El documento sale cortado o tapado.' }, admin);
    chk('rechazo con motivo → 200', r.e === 200, r.j);

    console.log('Fecha exacta de cada verificación (antes salía 31 dic 1969) y su historial');
    const yo = async function (p) { const x = await fetch(BASE + '/api/yo', { headers: { cookie: p.c } }); const j = await x.json(); return (j.usuario && j.usuario.verificacion) || j.verificacion || null; };
    const real = function (n) { return typeof n === 'number' && n > 1e12; };
    let v = await yo(D);
    chk('Darío rechazado: tiene fecha de envío y de revisión reales (no 0 ni vacío)', v && v.estado === 'rechazada' && real(v.enviada) && real(v.revisada), v);
    chk('y su historial tiene 1 línea (rechazada) con las dos fechas', v && v.historial.length === 1 && v.historial[0].estado === 'rechazada' && real(v.historial[0].enviada) && real(v.historial[0].revisada) && v.historial[0].motivo === 'El documento sale cortado o tapado.', v);
    await mandar(D);
    v = await yo(D);
    chk('al volver a enviar sigue el historial anterior y la nueva queda pendiente', v && v.estado === 'pendiente' && real(v.enviada) && v.historial.length === 1, v);
    r = await aprobar(D, String(Number(DOC) + 2));
    v = await yo(D);
    chk('al aprobarla: 2 líneas (rechazada, aprobada), cada una con su fecha exacta', r.e === 200 && v.estado === 'aprobada' && real(v.revisada) && v.historial.length === 2 && v.historial[0].estado === 'rechazada' && v.historial[1].estado === 'aprobada' && real(v.historial[1].revisada) && v.historial[1].revisada >= v.historial[0].revisada, v);
    v = await yo(A);
    chk('Ana (aprobada y luego cancelada): su historial termina en "cancelada" y todas las fechas son reales', v && v.historial.length >= 1 && v.historial[v.historial.length - 1].estado === 'cancelada' && v.historial.every(function (x) { return real(x.revisada); }), v);
    v = await yo({ c: admin });
    chk('la cuenta de administración nunca devuelve fecha 0 (o es real o viene vacía)', v && v.estado === 'aprobada' && (v.revisada === null || real(v.revisada)) && (v.enviada === null || real(v.enviada)), v);

    if (Number(process.env.VERIF_FOTOS_DIAS || 0) > 0 && Number(process.env.VERIF_FOTOS_DIAS) < 0.01) {
        console.log('Borrado automático de fotos (espera hasta 30 s)');
        let quedan = true;
        for (let i = 0; i < 15 && quedan; i++) { await esperar(2000); const v = await post('/api/admin/verificacion/ver', { usuarioId: B.id }, admin); quedan = v.e === 200; }
        chk('las fotos de una identidad aprobada se borraron solas', !quedan, 'siguen ahí');
        r = await post('/api/admin/aprobadas', {}, admin);
        const b = r.j.aprobadas.find(function (x) { return x.id === B.id; });
        chk('y la identidad sigue aprobada (solo se borraron las fotos)', b && b.tieneFotos === false, r.j);
    } else console.log('(Para probar el borrado automático, levantá el servidor con VERIF_FOTOS_DIAS=0.00001)');

    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
