// Prueba de la moderación: suspender para publicar posts / comentar (solas o combinadas) y borrar post, comentario o publicación.
// Servidor: ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=ClaveDelPanel123 NIVAN_DATOS=/tmp/x node server.js  →  ADMIN_CLAVE=ClaveDelPanel123 node prueba-moderacion.js
'use strict';
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:' + (process.env.PORT || 3000);
const CLAVE = process.env.ADMIN_CLAVE || 'ClaveDelPanel123';
function pedir(metodo, ruta, cuerpo, cookie) {
    return new Promise(function (ok, mal) {
        const u = new URL(ruta, BASE), d = cuerpo === undefined ? null : JSON.stringify(cuerpo);
        const h = {}; if (d !== null) h['Content-Type'] = 'application/json'; if (cookie) h.Cookie = cookie;
        const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: metodo, headers: h }, function (res) {
            let t = ''; res.on('data', function (c) { t += c; });
            res.on('end', function () { let j = {}; try { j = JSON.parse(t); } catch (e) {} const sc = res.headers['set-cookie']; ok({ e: res.statusCode, j: j, t: t, c: sc ? sc[0].split(';')[0] : null }); });
        });
        r.on('error', mal); if (d !== null) r.write(d); r.end();
    });
}
const post = function (ruta, cuerpo, cookie) { return pedir('POST', ruta, cuerpo || {}, cookie); };
let fallos = 0;
function chequear(n, c, x) { console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : '  →  ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300))); if (!c) fallos++; }
const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
(async function () {
    const pw = 'Clave.Segura1', t = Date.now();
    let r = await post('/api/registro', { aceptoTerminos: true, nombre: 'Admin Uno', email: 'admin@gmail.com', password: pw, pais: 'UY' });
    if (r.e === 409) r = await post('/api/login', { email: 'admin@gmail.com', password: pw });
    const admin = r.c; await post('/api/admin/entrar', { clave: CLAVE }, admin);
    async function persona(n) { const x = await post('/api/registro', { aceptoTerminos: true, nombre: n, email: n.toLowerCase().replace(/\s/g, '') + t + '@gmail.com', password: pw, pais: 'UY' }); return { c: x.c, id: x.j.usuario.id }; }
    const ana = await persona('Ana Mod'), beto = await persona('Beto Mod'), comun = await persona('Comun Mod');
    // Ana vendedora verificada (para poder publicar productos)
    const cod = (await post('/api/verificacion/codigo', {})).j;
    await post('/api/verificacion', { fotos: { dniFrente: FOTO, dniDorso: FOTO, rostro: FOTO }, codigo: { codigo: cod.codigo, vence: cod.vence, firma: cod.firma } }, ana.c);
    r = await post('/api/admin/verificacion/resolver', { usuarioId: ana.id, decision: 'aprobada', dni: String(30000000 + (t % 9000000)) }, admin);
    chequear('Ana queda verificada', r.e === 200, r.t);
    await post('/api/vendedor/clausula-envio', { acepto: true }, ana.c);
    const guardarPerfil = function (p, portafolio, bio) { return post('/api/perfil/guardar', { perfil: { bio: bio || 'hola', portafolio: portafolio } }, p.c); };
    const post1 = { fecha: t + 1, texto: 'Mi primer post', tipo: 'texto' };
    r = await guardarPerfil(beto, [post1]);
    chequear('Beto publica un post', r.e === 200 && r.j.perfil.portafolio.length === 1, r.t);
    const idPostBeto = beto.id + '_' + post1.fecha;
    const suspender = function (acciones, extra) { return post('/api/admin/cuenta/banear', Object.assign({ usuarioId: ana.id, tipo: 'temporal', dias: 3, acciones: acciones, motivo: 'Prueba de moderación' }, extra || {}), admin); };
    const quitar = function () { return post('/api/admin/cuenta/desbanear', { usuarioId: ana.id }, admin); };
    const idPub = function (n) { return 'MOD-' + t + '-' + n; };
    const publicar = function (id) { return post('/api/publicaciones/guardar', { publicacion: { id: id, nombre: 'Remera', precio: 500, pais: 'UY', activo: true, fechaCreacion: Date.now() } }, ana.c); };
    const listaPub = async function () { const x = await pedir('GET', '/api/publicaciones?pais=UY', undefined, comun.c); return (x.j.publicaciones || []).map(function (p) { return p.id; }); };
    const comentar = function (txt, idPost) { return post('/api/comentarios/crear', { postId: idPost || idPostBeto, texto: txt }, ana.c); };

    console.log('Suspender solo para publicar posts');
    r = await suspender(['posts']);
    chequear('se aplica (alcance "posts")', r.e === 200 && r.j.cuenta.baneo.alcance === 'posts', r.t);
    r = await pedir('GET', '/api/yo', undefined, ana.c);
    chequear('la app de Ana recibe restriccion.posts y no las otras', r.j.usuario.restriccion && r.j.usuario.restriccion.posts === true && r.j.usuario.restriccion.comentarios === false && r.j.usuario.restriccion.vender === false && r.j.usuario.restriccion.comprar === false, r.t);
    r = await guardarPerfil(ana, [{ fecha: t + 2, texto: 'Post nuevo de Ana' }]);
    chequear('no puede agregar un post nuevo → 403 con el motivo', r.e === 403 && /publicar posts/.test(r.j.error) && /Prueba de moderación/.test(r.j.error), r.t);
    r = await guardarPerfil(ana, [], 'Cambié mi bio');
    chequear('sí puede editar su perfil sin posts nuevos', r.e === 200, r.t);
    r = await comentar('Un comentario de Ana');
    chequear('sí puede comentar', r.e === 200, r.t);
    r = await publicar(idPub(1));
    chequear('sí puede publicar productos', r.e === 200, r.t);
    chequear('y sus productos NO se ocultan', (await listaPub()).indexOf(idPub(1)) >= 0, 'oculta');

    console.log('\nSuspender solo para comentar');
    await quitar();
    r = await suspender(['comentarios']);
    chequear('se aplica (alcance "comentarios")', r.e === 200 && r.j.cuenta.baneo.alcance === 'comentarios', r.t);
    r = await comentar('Otro comentario');
    chequear('no puede comentar → 403 con el motivo', r.e === 403 && /comentar/.test(r.j.error) && /Prueba de moderación/.test(r.j.error), r.t);
    r = await post('/api/preguntas/crear', { publicacionId: idPub(1), texto: '¿Tienen talle M?' }, ana.c);
    chequear('tampoco puede hacer preguntas → 403', r.e === 403 && /comentar/.test(r.j.error), r.t);
    r = await guardarPerfil(ana, [{ fecha: t + 3, texto: 'Post de Ana' }]);
    chequear('sí puede publicar posts', r.e === 200, r.t);
    chequear('y sus productos siguen visibles', (await listaPub()).indexOf(idPub(1)) >= 0, 'oculta');

    console.log('\nVarias acciones a la vez');
    await quitar();
    r = await suspender(['vender', 'posts']);
    chequear('se aplica como "vender+posts"', r.e === 200 && r.j.cuenta.baneo.alcance === 'vender+posts', r.t);
    r = await publicar(idPub(2));
    chequear('no puede publicar productos → 403', r.e === 403, r.t);
    r = await guardarPerfil(ana, [{ fecha: t + 3, texto: 'Post de Ana' }, { fecha: t + 4, texto: 'Otro' }]);
    chequear('ni posts nuevos → 403', r.e === 403, r.t);
    r = await comentar('Sigo comentando');
    chequear('pero sí comentar', r.e === 200, r.t);
    chequear('al estar suspendida para vender, sus productos se ocultan', (await listaPub()).indexOf(idPub(1)) < 0, 'visible');
    r = await post('/api/admin/baneados', {}, admin);
    const fila = (r.j.baneados || []).find(function (x) { return x.id === ana.id; });
    chequear('en la lista de administración aparece en "publicar"', fila && fila.categoria === 'publicar' && r.j.categorias.indexOf('publicar') >= 0, r.t);
    await quitar();
    r = await suspender(['comprar', 'vender']);
    chequear('comprar+vender sigue siendo "comprar_vender" (como siempre)', r.e === 200 && r.j.cuenta.baneo.alcance === 'comprar_vender', r.t);
    await quitar();
    r = await suspender([]);
    chequear('sin elegir ninguna acción → 400', r.e === 400, r.t);
    r = await suspender(['volar']);
    chequear('una acción inventada → 400', r.e === 400, r.t);
    r = await post('/api/admin/cuenta/banear', { usuarioId: ana.id, tipo: 'temporal', dias: 2, alcance: 'comprar', motivo: 'Forma vieja' }, admin);
    chequear('la forma de siempre (alcance "comprar") sigue andando', r.e === 200 && r.j.cuenta.baneo.alcance === 'comprar', r.t);
    await quitar();

    console.log('\nBorrar contenido');
    r = await comentar('Comentario para borrar');
    const idCom = r.j.id;
    chequear('Ana comenta en el post de Beto', r.e === 200 && idCom, r.t);
    await post('/api/reportes', { tipo: 'comentario', objetivoId: idCom, motivo: 'ofensivo' }, comun.c);
    r = await post('/api/admin/contenido/borrar', { tipo: 'comentario', objetivoId: idCom, motivo: 'Insulta' }, comun.c);
    chequear('una cuenta común no puede borrar → 403', r.e === 403, r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'comentario', objetivoId: idCom }, admin);
    chequear('sin motivo → 400', r.e === 400, r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'usuario', objetivoId: ana.id, motivo: 'No' }, admin);
    chequear('un perfil no se borra desde acá → 400', r.e === 400, r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'comentario', objetivoId: idCom, motivo: 'Insulta' }, admin);
    chequear('la admin borra el comentario → 200', r.e === 200, r.t);
    r = await pedir('GET', '/api/comentarios?post=' + encodeURIComponent(idPostBeto), undefined, comun.c);
    chequear('el comentario ya no está', r.e === 200 && !r.j.comentarios.some(function (c) { return c.id === idCom; }), r.t);
    r = await post('/api/admin/reportes/objetivo', { tipo: 'comentario', objetivoId: idCom }, admin);
    chequear('y su reporte quedó resuelto', r.e === 404 || (r.j.reportes && r.j.reportes.every(function (x) { return x.estado === 'resuelto'; })), r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'comentario', objetivoId: idCom, motivo: 'Insulta' }, admin);
    chequear('borrarlo de nuevo → 404', r.e === 404, r.t);

    r = await comentar('Comentario dentro del post');
    r = await post('/api/admin/contenido/borrar', { tipo: 'post', objetivoId: idPostBeto, motivo: 'Spam' }, admin);
    chequear('la admin borra el post de Beto → 200', r.e === 200, r.t);
    r = await pedir('GET', '/api/comentarios?post=' + encodeURIComponent(idPostBeto), undefined, comun.c);
    chequear('el post ya no existe (404)', r.e === 404, r.t);
    r = await guardarPerfil(beto, [post1], 'Beto de nuevo');
    chequear('si el celular de Beto lo vuelve a mandar, no reaparece', r.e === 200 && r.j.perfil.portafolio.length === 0, r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'post', objetivoId: idPostBeto, motivo: 'Spam' }, admin);
    chequear('borrar el post otra vez → 404', r.e === 404, r.t);

    r = await publicar(idPub(3));
    chequear('Ana publica un producto', r.e === 200, r.t);
    r = await post('/api/admin/contenido/borrar', { tipo: 'publicacion', objetivoId: idPub(3), motivo: 'Producto prohibido' }, admin);
    chequear('la admin borra la publicación → 200', r.e === 200, r.t);
    chequear('ya no figura en la lista', (await listaPub()).indexOf(idPub(3)) < 0, 'sigue');
    r = await publicar(idPub(3));
    chequear('el celular de Ana no puede volver a subir la misma → 403', r.e === 403 && /administración/.test(r.j.error), r.t);
    r = await publicar(idPub(4));
    chequear('pero una publicación nueva sí → 200', r.e === 200, r.t);

    console.log(fallos ? '\n' + fallos + ' prueba(s) fallaron.' : '\nTodo bien.');
    process.exit(fallos ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
