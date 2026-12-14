// ==============================
// NIVAN · Almacén en PostgreSQL
// ==============================
// Se usa cuando existe la variable DATABASE_URL (Render, Neon, Supabase...).
// Las tablas se crean solas al arrancar. Para sumar tablas nuevas más adelante: agregar otro
// bloque al arreglo MIGRACIONES (nunca editar uno viejo: se ejecutan una sola vez, en orden).
'use strict';
const { Pool } = require('pg');

const MAX_SESIONES_POR_USUARIO = 10;

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // DATABASE_SSL=1 si te conectás desde afuera de Render (Neon, Supabase, URL "externa" de Render).
    ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined,
    max: 10
});
pool.on('error', function (e) { console.error('Error en la conexión a la base:', e.message); });

const MIGRACIONES = [
    // 1 · cuentas y sesiones
    `CREATE TABLE usuarios (
        id            TEXT PRIMARY KEY,
        nombre        TEXT NOT NULL,
        apodo         TEXT NOT NULL DEFAULT '',
        id_publico    TEXT NOT NULL,
        nombre_tienda TEXT NOT NULL DEFAULT '',
        email         TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        pais          TEXT NOT NULL DEFAULT 'AR',
        foto          TEXT NOT NULL DEFAULT '',
        bio           TEXT NOT NULL DEFAULT '',
        bio_trabajo   TEXT NOT NULL DEFAULT '',
        verificacion  JSONB,
        creado        BIGINT NOT NULL,
        CONSTRAINT usuarios_email_key UNIQUE (email),
        CONSTRAINT usuarios_id_publico_key UNIQUE (id_publico)
    );
    CREATE TABLE sesiones (
        h          TEXT PRIMARY KEY,
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        creada     BIGINT NOT NULL,
        vence      BIGINT NOT NULL,
        ip         TEXT NOT NULL DEFAULT '',
        ua         TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX sesiones_usuario_idx ON sesiones (usuario_id);
    CREATE INDEX sesiones_vence_idx ON sesiones (vence);`,
    // 2 · publicaciones y sus fotos/videos
    `CREATE TABLE publicaciones (
        id          TEXT PRIMARY KEY,
        vendedor_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        pais        TEXT NOT NULL,
        activo      BOOLEAN NOT NULL DEFAULT TRUE,
        datos       JSONB NOT NULL,
        creada      BIGINT NOT NULL,
        actualizada BIGINT NOT NULL
    );
    CREATE INDEX publicaciones_pais_idx ON publicaciones (pais, activo, creada DESC);
    CREATE INDEX publicaciones_vendedor_idx ON publicaciones (vendedor_id);
    CREATE TABLE medios (
        id         TEXT PRIMARY KEY,
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        tipo       TEXT NOT NULL,
        datos      BYTEA NOT NULL,
        creado     BIGINT NOT NULL
    );
    CREATE INDEX medios_usuario_idx ON medios (usuario_id);`,
    // 3 · fotos de verificación de identidad (privadas: solo las ve quien revisa; se borran al resolver)
    `CREATE TABLE verificaciones_fotos (
        usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
        fotos      JSONB NOT NULL,
        enviada    BIGINT NOT NULL
    );`,
    // 4 · baneos de cuentas (permanente o con fecha de fin, siempre con motivo)
    `ALTER TABLE usuarios ADD COLUMN baneo JSONB;`,
    // 5 · perfil público (bio, foto, posts del portafolio y datos de tienda), visible para todos los países
    `ALTER TABLE usuarios ADD COLUMN perfil JSONB;`,
    // 6 · dispositivos conocidos de cada cuenta (para avisar por email cuando entra uno nuevo)
    `CREATE TABLE dispositivos (
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        h          TEXT NOT NULL,
        visto      BIGINT NOT NULL,
        PRIMARY KEY (usuario_id, h)
    );`,
    // 7 · reportes de publicaciones y cuentas (los ve solo la administración). Una persona reporta cada cosa una sola vez.
    `CREATE TABLE reportes (
        id                TEXT PRIMARY KEY,
        tipo              TEXT NOT NULL,
        objetivo_id       TEXT NOT NULL,
        objetivo_nombre   TEXT NOT NULL DEFAULT '',
        cuenta_id         TEXT,
        motivo            TEXT NOT NULL,
        detalle           TEXT NOT NULL DEFAULT '',
        reportante_id     TEXT NOT NULL,
        reportante_nombre TEXT NOT NULL DEFAULT '',
        fecha             BIGINT NOT NULL,
        estado            TEXT NOT NULL DEFAULT 'pendiente',
        resolucion        TEXT NOT NULL DEFAULT '',
        CONSTRAINT reportes_unico UNIQUE (reportante_id, tipo, objetivo_id)
    );
    CREATE INDEX reportes_objetivo_idx ON reportes (tipo, objetivo_id);
    CREATE INDEX reportes_cuenta_idx ON reportes (cuenta_id);`,
    // 8 · pedidos (compras y ventas). Sin clave foránea a usuarios: al borrar una cuenta el pedido queda en el historial de la otra persona.
    `CREATE TABLE pedidos (
        id           TEXT PRIMARY KEY,
        comprador_id TEXT NOT NULL,
        vendedor_id  TEXT,
        pais         TEXT NOT NULL,
        datos        JSONB NOT NULL,
        creado       BIGINT NOT NULL,
        actualizado  BIGINT NOT NULL
    );
    CREATE INDEX pedidos_comprador_idx ON pedidos (comprador_id, creado DESC);
    CREATE INDEX pedidos_vendedor_idx ON pedidos (vendedor_id, creado DESC);`,
    // 9 · chats entre dos personas y sus mensajes (solo texto). Sin clave foránea a usuarios: se borran a mano al eliminar la cuenta.
    `CREATE TABLE chats (
        id          TEXT PRIMARY KEY,
        a_id        TEXT NOT NULL,
        b_id        TEXT NOT NULL,
        datos       JSONB NOT NULL,
        actualizado BIGINT NOT NULL
    );
    CREATE INDEX chats_a_idx ON chats (a_id, actualizado);
    CREATE INDEX chats_b_idx ON chats (b_id, actualizado);
    CREATE TABLE chat_mensajes (
        chat_id    TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        id         TEXT NOT NULL,
        fecha      BIGINT NOT NULL,
        modificado BIGINT NOT NULL,
        datos      JSONB NOT NULL,
        PRIMARY KEY (chat_id, id)
    );
    CREATE INDEX chat_mensajes_mod_idx ON chat_mensajes (modificado);`,
    // 10 · cuentas desactivadas por su dueña/o (fecha en que la desactivó; null = activa)
    `ALTER TABLE usuarios ADD COLUMN desactivada BIGINT;`,
    // 11 · reseñas de publicaciones (las ven todos). Una reseña borrada se conserva marcada ("borrada") para que no devuelva el cupo.
    `CREATE TABLE resenias (
        id             TEXT PRIMARY KEY,
        publicacion_id TEXT NOT NULL REFERENCES publicaciones(id) ON DELETE CASCADE,
        usuario_id     TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        nombre         TEXT NOT NULL DEFAULT '',
        estrellas      INTEGER NOT NULL DEFAULT 0,
        texto          TEXT NOT NULL,
        fecha          BIGINT NOT NULL,
        borrada        BIGINT
    );
    CREATE INDEX resenias_pub_idx ON resenias (publicacion_id);
    CREATE INDEX resenias_usuario_idx ON resenias (usuario_id, publicacion_id);`,
    // 12 · conjuntos: quién sigue a qué cuenta (seguidores) y a quién le gusta cada post (likes)
    `CREATE TABLE conjuntos (
        coleccion TEXT NOT NULL,
        clave     TEXT NOT NULL,
        valor     TEXT NOT NULL,
        creado    BIGINT NOT NULL,
        PRIMARY KEY (coleccion, clave, valor)
    );
    CREATE INDEX conjuntos_valor_idx ON conjuntos (coleccion, valor);`,
    // 13 · comentarios de los posts de perfil (con respuestas y likes) y preguntas al vendedor en las publicaciones
    `CREATE TABLE post_comentarios (
        id         TEXT PRIMARY KEY,
        post_id    TEXT NOT NULL,
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        nombre     TEXT NOT NULL DEFAULT '',
        texto      TEXT NOT NULL,
        id_padre   TEXT,
        likes      JSONB NOT NULL DEFAULT '[]',
        fecha      BIGINT NOT NULL
    );
    CREATE INDEX post_comentarios_post_idx ON post_comentarios (post_id, fecha);
    CREATE TABLE preguntas (
        id             TEXT PRIMARY KEY,
        publicacion_id TEXT NOT NULL REFERENCES publicaciones(id) ON DELETE CASCADE,
        usuario_id     TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        nombre         TEXT NOT NULL DEFAULT '',
        texto          TEXT NOT NULL,
        respuesta      TEXT,
        fecha          BIGINT NOT NULL,
        respondida     BIGINT
    );
    CREATE INDEX preguntas_pub_idx ON preguntas (publicacion_id, fecha);`,
    // 14 · buzón de avisos entre personas ("te dieron like", "nuevo pedido", ...). Se borran con la cuenta de quien los recibe o los manda.
    `CREATE TABLE notificaciones (
        para     TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        id       TEXT NOT NULL,
        de       TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        dedupe   TEXT,
        datos    JSONB NOT NULL,
        recibida BIGINT NOT NULL,
        PRIMARY KEY (para, id)
    );
    CREATE INDEX notificaciones_para_idx ON notificaciones (para, recibida);`,
    // 15 · "Se busca": pedidos de personas para que alguien venda en su país algo que vieron en otro país. Se borran con la cuenta de quien pidió.
    `CREATE TABLE busquedas (
        id            TEXT PRIMARY KEY,
        usuario_id    TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        nombre        TEXT NOT NULL DEFAULT '',
        pais          TEXT NOT NULL,
        ref_id        TEXT NOT NULL,
        ref_pais      TEXT NOT NULL,
        ref_nombre    TEXT NOT NULL DEFAULT '',
        ref_categoria TEXT NOT NULL DEFAULT '',
        ref_imagen    TEXT NOT NULL DEFAULT '',
        nota          TEXT NOT NULL DEFAULT '',
        creada        BIGINT NOT NULL,
        cerrada       BIGINT
    );
    CREATE INDEX busquedas_pais_idx ON busquedas (pais, creada);
    CREATE INDEX busquedas_usuario_idx ON busquedas (usuario_id, ref_id);`,
    // 16 · Intentos fallidos de iniciar sesión por email (se guardan acá para que reiniciar el servidor no los borre).
    `CREATE TABLE login_bloqueos (
        email   TEXT PRIMARY KEY,
        fallos  INTEGER NOT NULL DEFAULT 0,
        fase    INTEGER NOT NULL DEFAULT 0,
        hasta   BIGINT NOT NULL DEFAULT 0,
        ultimo  BIGINT NOT NULL DEFAULT 0
    );`,
    // 17 · cupones de descuento de cada tienda y los códigos que cada persona tiene guardados. Se borran con la cuenta.
    `CREATE TABLE cupones (
        id          TEXT PRIMARY KEY,
        vendedor_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        codigo      TEXT NOT NULL,
        activo      BOOLEAN NOT NULL DEFAULT TRUE,
        usos        INTEGER NOT NULL DEFAULT 0,
        datos       JSONB NOT NULL,
        creado      BIGINT NOT NULL
    );
    CREATE INDEX cupones_codigo_idx ON cupones (codigo);
    CREATE INDEX cupones_vendedor_idx ON cupones (vendedor_id);
    CREATE TABLE cupones_guardados (
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        codigo     TEXT NOT NULL,
        fecha      BIGINT NOT NULL,
        PRIMARY KEY (usuario_id, codigo)
    );`,
    // 18 · celulares que activaron los avisos push (un celular puede tener varias cuentas). Se borran con la cuenta.
    `CREATE TABLE push_suscripciones (
        endpoint   TEXT PRIMARY KEY,
        usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        p256dh     TEXT NOT NULL,
        auth       TEXT NOT NULL,
        creado     BIGINT NOT NULL
    );
    CREATE INDEX push_usuario_idx ON push_suscripciones (usuario_id);`,
    // 19 · un mismo celular puede recibir los avisos de varias cuentas a la vez (también cuando no estás dentro de esa cuenta).
    `ALTER TABLE push_suscripciones DROP CONSTRAINT push_suscripciones_pkey;
    ALTER TABLE push_suscripciones ADD PRIMARY KEY (endpoint, usuario_id);`,
    // 20 · PIN de seguridad de la cuenta (para ver y cerrar "Sesiones activas") y cuándo revisó cada sesión esa lista
    `ALTER TABLE usuarios ADD COLUMN pin_hash TEXT;
    ALTER TABLE usuarios ADD COLUMN pin_fallos INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE usuarios ADD COLUMN pin_bloqueo BIGINT NOT NULL DEFAULT 0;
    ALTER TABLE sesiones ADD COLUMN revisada BIGINT NOT NULL DEFAULT 0;`
];

async function migrar() {
    const c = await pool.connect();
    try {
        await c.query('CREATE TABLE IF NOT EXISTS migraciones (n INTEGER PRIMARY KEY, aplicada BIGINT NOT NULL)');
        // Candado: si dos instancias arrancan a la vez, la segunda espera a que la primera termine.
        await c.query('SELECT pg_advisory_lock(7770001)');
        try {
            const r = await c.query('SELECT COALESCE(MAX(n), 0) AS n FROM migraciones');
            const hechas = +r.rows[0].n;
            for (let i = hechas; i < MIGRACIONES.length; i++) {
                await c.query('BEGIN');
                try {
                    await c.query(MIGRACIONES[i]);
                    await c.query('INSERT INTO migraciones (n, aplicada) VALUES ($1, $2)', [i + 1, Date.now()]);
                    await c.query('COMMIT');
                    console.log('Base de datos: migración ' + (i + 1) + ' aplicada.');
                } catch (e) { await c.query('ROLLBACK'); throw e; }
            }
        } finally {
            await c.query('SELECT pg_advisory_unlock(7770001)');
        }
    } finally { c.release(); }
}
const listo = migrar();

function aUsuario(f) {
    if (!f) return null;
    return {
        id: f.id, nombre: f.nombre, apodo: f.apodo, idPublico: f.id_publico, nombreTienda: f.nombre_tienda,
        email: f.email, passwordHash: f.password_hash, pais: f.pais, foto: f.foto, bio: f.bio, bioTrabajo: f.bio_trabajo,
        verificacion: f.verificacion || null, baneo: f.baneo || null, perfil: f.perfil || null, creado: +f.creado,
        desactivada: f.desactivada ? +f.desactivada : null,
        pinHash: f.pin_hash || null, pinFallos: +f.pin_fallos || 0, pinBloqueo: +f.pin_bloqueo || 0
    };
}

async function usuarioPorEmail(email) {
    const r = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
    return aUsuario(r.rows[0]);
}
async function usuarioPorId(id) {
    const r = await pool.query('SELECT * FROM usuarios WHERE id = $1', [id]);
    return aUsuario(r.rows[0]);
}
async function crearUsuario(u, raizIdPublico) {
    let n = 0;
    for (;;) {
        const cand = n === 0 ? raizIdPublico : raizIdPublico + n;
        try {
            await pool.query(
                `INSERT INTO usuarios (id, nombre, apodo, id_publico, nombre_tienda, email, password_hash, pais, foto, bio, bio_trabajo, verificacion, creado)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
                [u.id, u.nombre, u.apodo, cand, u.nombreTienda, u.email, u.passwordHash, u.pais, u.foto, u.bio, u.bioTrabajo,
                 u.verificacion ? JSON.stringify(u.verificacion) : null, u.creado]
            );
            u.idPublico = cand;
            return u;
        } catch (e) {
            if (e.code === '23505') {   // violación de UNIQUE
                if (e.constraint === 'usuarios_email_key') { const x = new Error('email duplicado'); x.codigo = 'EMAIL_DUPLICADO'; throw x; }
                if (e.constraint === 'usuarios_id_publico_key') { n++; continue; }
            }
            throw e;
        }
    }
}
async function crearSesion(s) {
    await pool.query(
        'INSERT INTO sesiones (h, usuario_id, creada, vence, ip, ua) VALUES ($1,$2,$3,$4,$5,$6)',
        [s.h, s.usuarioId, s.creada, s.vence, s.ip || '', s.ua || '']
    );
    // Se quedan solo las 10 más nuevas de esa cuenta.
    await pool.query(
        `DELETE FROM sesiones WHERE usuario_id = $1 AND h NOT IN
         (SELECT h FROM sesiones WHERE usuario_id = $1 ORDER BY creada DESC LIMIT ${MAX_SESIONES_POR_USUARIO})`,
        [s.usuarioId]
    );
}
async function sesionPorHash(h) {
    const r = await pool.query('SELECT h, usuario_id, creada, vence, revisada FROM sesiones WHERE h = $1', [h]);
    const f = r.rows[0];
    if (!f) return null;
    if (+f.vence < Date.now()) { await borrarSesion(h); return null; }
    return { h: f.h, usuarioId: f.usuario_id, creada: +f.creada, vence: +f.vence, revisada: +f.revisada };
}
// ---- PIN y lista de sesiones ----
async function pinGuardar(id, hash) { await pool.query('UPDATE usuarios SET pin_hash = $2, pin_fallos = 0, pin_bloqueo = 0 WHERE id = $1', [id, hash]); }
async function pinFallo(id, fallos, bloqueo) { await pool.query('UPDATE usuarios SET pin_fallos = $2, pin_bloqueo = $3 WHERE id = $1', [id, fallos, bloqueo]); }
async function sesionesDeUsuario(id) {
    const r = await pool.query('SELECT h, creada, vence, ip, ua, revisada FROM sesiones WHERE usuario_id = $1 AND vence > $2 ORDER BY creada DESC', [id, Date.now()]);
    return r.rows.map(function (f) { return { h: f.h, creada: +f.creada, vence: +f.vence, ip: f.ip, ua: f.ua, revisada: +f.revisada }; });
}
async function sesionRevisada(h, ts) { await pool.query('UPDATE sesiones SET revisada = $2 WHERE h = $1', [h, ts]); }
async function borrarSesionDeUsuario(h, usuarioId) { const r = await pool.query('DELETE FROM sesiones WHERE h = $1 AND usuario_id = $2', [h, usuarioId]); return r.rowCount > 0; }
async function borrarOtrasSesiones(usuarioId, hMantener) { await pool.query('DELETE FROM sesiones WHERE usuario_id = $1 AND h <> $2', [usuarioId, hMantener]); }
async function borrarSesion(h) { await pool.query('DELETE FROM sesiones WHERE h = $1', [h]); }
async function limpiarVencidas() { await pool.query('DELETE FROM sesiones WHERE vence < $1', [Date.now()]); }
async function borrarSesionesDeUsuario(id) { await pool.query('DELETE FROM sesiones WHERE usuario_id = $1', [id]); }
async function guardarVerificacion(id, estado, fotos) {
    await pool.query('UPDATE usuarios SET verificacion = $2 WHERE id = $1', [id, JSON.stringify(estado)]);
    if (fotos) await pool.query(
        'INSERT INTO verificaciones_fotos (usuario_id, fotos, enviada) VALUES ($1,$2,$3) ON CONFLICT (usuario_id) DO UPDATE SET fotos = $2, enviada = $3',
        [id, JSON.stringify(fotos), Date.now()]);
}
async function verificacionesPendientes() {
    const r = await pool.query("SELECT id, nombre, email, id_publico, verificacion FROM usuarios WHERE verificacion->>'estado' = 'pendiente' ORDER BY (verificacion->>'enviada')::bigint ASC LIMIT 200");
    return r.rows.map(function (f) { return { id: f.id, nombre: f.nombre, email: f.email, idPublico: f.id_publico, enviada: f.verificacion.enviada, codigo: f.verificacion.codigo || '' }; });
}
async function fotosVerificacion(id) {
    const r = await pool.query('SELECT fotos FROM verificaciones_fotos WHERE usuario_id = $1', [id]);
    return r.rows[0] ? r.rows[0].fotos : null;
}
// conservarFotos: al APROBAR las fotos se guardan para que la administración pueda revisarlas o borrarlas después.
async function resolverVerificacion(id, estado, conservarFotos) {
    await pool.query('UPDATE usuarios SET verificacion = $2 WHERE id = $1', [id, JSON.stringify(estado)]);
    if (!conservarFotos) await pool.query('DELETE FROM verificaciones_fotos WHERE usuario_id = $1', [id]);
}
async function borrarFotosVerificacion(id) { await pool.query('DELETE FROM verificaciones_fotos WHERE usuario_id = $1', [id]); }
// Borra las fotos guardadas de todas las identidades que NO están pendientes (las pendientes hay que revisarlas). Devuelve cuántas.
async function borrarTodasLasFotosRevisadas() {
    const r = await pool.query("DELETE FROM verificaciones_fotos WHERE usuario_id NOT IN (SELECT id FROM usuarios WHERE verificacion->>'estado' = 'pendiente')");
    return r.rowCount || 0;
}
// Borra las fotos de identidad ya revisadas (no pendientes) cuya revisión es anterior a "limite" (milisegundos). Devuelve cuántas.
async function borrarFotosRevisadasAntesDe(limite) {
    const r = await pool.query("DELETE FROM verificaciones_fotos WHERE usuario_id IN (SELECT id FROM usuarios WHERE verificacion->>'estado' <> 'pendiente' AND COALESCE((verificacion->>'revisada')::bigint, 0) < $1)", [limite]);
    return r.rowCount || 0;
}
async function verificacionesAprobadas() {
    const r = await pool.query("SELECT u.id, u.nombre, u.email, u.id_publico, u.verificacion, (f.usuario_id IS NOT NULL) AS tiene FROM usuarios u LEFT JOIN verificaciones_fotos f ON f.usuario_id = u.id WHERE u.verificacion->>'estado' = 'aprobada' ORDER BY COALESCE((u.verificacion->>'revisada')::bigint, 0) ASC LIMIT 1000");
    return r.rows.map(function (f) { return { id: f.id, nombre: f.nombre, email: f.email, idPublico: f.id_publico, revisada: Number(f.verificacion.revisada) || 0, tieneFotos: !!f.tiene }; });
}
async function cuentasConBaneo() {
    const r = await pool.query('SELECT * FROM usuarios WHERE baneo IS NOT NULL LIMIT 2000');
    return r.rows.map(aUsuario);
}
async function usuarioPorIdPublico(idPublico) {
    const r = await pool.query('SELECT * FROM usuarios WHERE id_publico = $1', [idPublico]);
    return aUsuario(r.rows[0]);
}
// baneo = { permanente, hasta, motivo, fecha, por }  ·  null = quitar el baneo
async function fijarBaneo(id, baneo) {
    await pool.query('UPDATE usuarios SET baneo = $2 WHERE id = $1', [id, baneo ? JSON.stringify(baneo) : null]);
}
// ts = fecha en que la persona desactivó su cuenta  ·  null = reactivarla
async function fijarDesactivada(id, ts) {
    await pool.query('UPDATE usuarios SET desactivada = $2 WHERE id = $1', [id, ts || null]);
}
// Ids de las cuentas que hoy están baneadas (permanente, o temporal que todavía no venció).
// También entran las cuentas desactivadas por su dueña/o: sus publicaciones no se muestran.
// Cuentas cuyas publicaciones no se muestran: baneo total, o suspensión para vender. Las suspensiones solo para comprar, publicar posts o comentar no las ocultan.
async function idsBaneados() {
    const r = await pool.query("SELECT id FROM usuarios WHERE desactivada IS NOT NULL OR (baneo IS NOT NULL AND (COALESCE(baneo->>'alcance', 'todo') = 'todo' OR baneo->>'alcance' LIKE '%vender%') AND ((baneo->>'permanente') = 'true' OR COALESCE((baneo->>'hasta')::bigint, 0) > $1))", [Date.now()]);
    return r.rows.map(function (f) { return f.id; });
}
async function dispositivoConocido(id, h) {
    const r = await pool.query('SELECT 1 FROM dispositivos WHERE usuario_id = $1 AND h = $2', [id, h]);
    return r.rows.length > 0;
}
async function registrarDispositivo(id, h) {
    await pool.query('INSERT INTO dispositivos (usuario_id, h, visto) VALUES ($1,$2,$3) ON CONFLICT (usuario_id, h) DO UPDATE SET visto = $3', [id, h, Date.now()]);
    await pool.query('DELETE FROM dispositivos WHERE usuario_id = $1 AND h NOT IN (SELECT h FROM dispositivos WHERE usuario_id = $1 ORDER BY visto DESC LIMIT 30)', [id]);
}
async function borrarDispositivos(id) { await pool.query('DELETE FROM dispositivos WHERE usuario_id = $1', [id]); }
async function cambiarPassword(id, hash) { await pool.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [hash, id]); }
// Borra la cuenta; las sesiones se van solas por ON DELETE CASCADE.
async function eliminarUsuario(id) {
    await pool.query('DELETE FROM chats WHERE a_id = $1 OR b_id = $1', [id]);     // sus chats (y mensajes) se van con la cuenta
    // sus seguimientos, los de otras personas hacia sus cuentas y los likes de sus posts (las claves de posts empiezan con "id_")
    await pool.query("DELETE FROM conjuntos WHERE valor = ANY($1::text[]) OR clave = ANY($1::text[]) OR (clave LIKE $2 ESCAPE '\\' OR clave LIKE $3 ESCAPE '\\')", [[id, 'T:' + id], id + '\\_%', id + '|%']);
    await pool.query("DELETE FROM post_comentarios WHERE post_id LIKE $1 ESCAPE '\\'", [id + '\\_%']);    // los comentarios de sus posts
    await pool.query('DELETE FROM usuarios WHERE id = $1', [id]);
}

// ---- Publicaciones y medios ----
function aPublicacion(f) {
    return f ? { id: f.id, vendedorId: f.vendedor_id, pais: f.pais, activo: f.activo, datos: f.datos, creada: +f.creada, actualizada: +f.actualizada } : null;
}
async function publicacionPorId(id) {
    const r = await pool.query('SELECT * FROM publicaciones WHERE id = $1', [id]);
    return aPublicacion(r.rows[0]);
}
async function publicacionesDeUsuario(usuarioId) {
    const r = await pool.query('SELECT * FROM publicaciones WHERE vendedor_id = $1', [usuarioId]);
    return r.rows.map(aPublicacion);
}
// Sin país (null) trae las de todos los países.
async function publicacionesPorPais(pais, usuarioId, limite) {
    const r = pais
        ? await pool.query('SELECT * FROM publicaciones WHERE pais = $1 AND (activo OR vendedor_id = $2) ORDER BY creada DESC LIMIT $3', [pais, usuarioId || '', limite])
        : await pool.query('SELECT * FROM publicaciones WHERE (activo OR vendedor_id = $1) ORDER BY creada DESC LIMIT $2', [usuarioId || '', limite]);
    return r.rows.map(aPublicacion);
}
async function guardarPerfil(id, perfil) { await pool.query('UPDATE usuarios SET perfil = $2 WHERE id = $1', [id, JSON.stringify(perfil)]); }
// HISTORIAL-DEVOLUCIONES: busca cuentas por parte del nombre, apodo, ID público o email (para el panel de administración).
async function usuariosBuscar(texto, limite) {
    const t = String(texto || '').trim().toLowerCase().replace(/[\\%_]/g, function (c) { return '\\' + c; });
    if (!t) return [];
    const r = await pool.query(
        "SELECT * FROM usuarios WHERE lower(nombre) LIKE $1 OR lower(apodo) LIKE $1 OR lower(id_publico) LIKE $1 OR lower(email) LIKE $1 ORDER BY creado DESC LIMIT $2",
        ['%' + t + '%', limite || 10]);
    return r.rows.map(aUsuario);
}
async function usuariosPublicos(limite) {
    const r = await pool.query('SELECT * FROM usuarios ORDER BY creado DESC LIMIT $1', [limite]);
    return r.rows.map(aUsuario);
}
async function guardarPublicacion(p) {
    await pool.query(
        `INSERT INTO publicaciones (id, vendedor_id, pais, activo, datos, creada, actualizada) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET pais = $3, activo = $4, datos = $5, actualizada = $7`,
        [p.id, p.vendedorId, p.pais, p.activo, JSON.stringify(p.datos), p.creada, p.actualizada]);
}
// STOCK: descuenta unidades en una sola sentencia (atómico aunque compren dos personas a la vez).
// true = descontó, false = no alcanza, null = la publicación no tiene stock numérico (no se controla).
async function publicacionDescontarStock(id, cantidad) {
    const r = await pool.query(
        `UPDATE publicaciones SET datos = jsonb_set(datos, '{stock}', to_jsonb((datos->>'stock')::int - $2::int)), actualizada = $3
         WHERE id = $1 AND CASE WHEN datos->>'stock' ~ '^[0-9]+$' THEN (datos->>'stock')::int >= $2::int ELSE false END`,
        [id, cantidad, Date.now()]);
    if (r.rowCount > 0) return true;
    const c = await pool.query("SELECT (datos->>'stock') ~ '^[0-9]+$' AS control FROM publicaciones WHERE id = $1", [id]);
    return c.rows[0] && c.rows[0].control ? false : null;
}
async function publicacionDevolverStock(id, cantidad) {
    await pool.query(
        `UPDATE publicaciones SET datos = jsonb_set(datos, '{stock}', to_jsonb((datos->>'stock')::int + $2::int)), actualizada = $3
         WHERE id = $1 AND datos->>'stock' ~ '^[0-9]+$'`,
        [id, cantidad, Date.now()]);
}
async function eliminarPublicacion(id) { await pool.query('DELETE FROM publicaciones WHERE id = $1', [id]); }
async function guardarMedio(m) {
    await pool.query('INSERT INTO medios (id, usuario_id, tipo, datos, creado) VALUES ($1,$2,$3,$4,$5)',
        [m.id, m.usuarioId, m.tipo, Buffer.from(m.b64, 'base64'), m.creado]);
}
async function medioPorId(id) {
    const r = await pool.query('SELECT tipo, datos FROM medios WHERE id = $1', [id]);
    return r.rows[0] ? { tipo: r.rows[0].tipo, bytes: r.rows[0].datos } : null;
}
// Devuelve lo que borró. enNube = el archivo vive en Cloudinary (en la base solo queda un registro vacío).
async function borrarMediosSobrantes(usuarioId, usados) {
    const r = await pool.query('DELETE FROM medios WHERE usuario_id = $1 AND NOT (id = ANY($2::text[])) RETURNING id, tipo, octet_length(datos) AS n', [usuarioId, usados]);
    return r.rows.map(function (f) { return { id: f.id, tipo: f.tipo, enNube: +f.n === 0 }; });
}
// Estado de verificación de varias cuentas a la vez (para saber si sus vendedores están aprobados).
async function estadosVendedores(ids) {
    if (!ids.length) return [];
    const r = await pool.query("SELECT id, email, verificacion->>'estado' AS estado FROM usuarios WHERE id = ANY($1::text[])", [ids]);
    return r.rows.map(function (f) { return { id: f.id, email: f.email, estado: f.estado || '' }; });
}

// ---- "Se busca" ----
function aBusqueda(f) {
    return f ? { id: f.id, usuarioId: f.usuario_id, nombre: f.nombre, pais: f.pais, refId: f.ref_id, refPais: f.ref_pais, refNombre: f.ref_nombre,
        refCategoria: f.ref_categoria, refImagen: f.ref_imagen, nota: f.nota, creada: +f.creada, cerrada: f.cerrada == null ? null : +f.cerrada } : null;
}
async function crearBusqueda(x) {
    await pool.query(
        `INSERT INTO busquedas (id, usuario_id, nombre, pais, ref_id, ref_pais, ref_nombre, ref_categoria, ref_imagen, nota, creada)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [x.id, x.usuarioId, x.nombre, x.pais, x.refId, x.refPais, x.refNombre, x.refCategoria, x.refImagen, x.nota, x.creada]);
}
async function busquedasAbiertas(pais, limite) {
    const r = await pool.query('SELECT * FROM busquedas WHERE pais = $1 AND cerrada IS NULL ORDER BY creada DESC LIMIT $2', [pais, limite]);
    return r.rows.map(aBusqueda);
}
async function busquedaPorId(id) {
    const r = await pool.query('SELECT * FROM busquedas WHERE id = $1', [id]);
    return aBusqueda(r.rows[0]);
}
async function busquedaAbiertaDe(usuarioId, refId, pais) {
    const r = await pool.query('SELECT * FROM busquedas WHERE usuario_id = $1 AND ref_id = $2 AND pais = $3 AND cerrada IS NULL LIMIT 1', [usuarioId, refId, pais]);
    return aBusqueda(r.rows[0]);
}
async function loginBloqueoGet(email) {
    const r = await pool.query('SELECT fallos, fase, hasta, ultimo FROM login_bloqueos WHERE email = $1', [email]);
    return r.rows[0] ? { fallos: r.rows[0].fallos, fase: r.rows[0].fase, hasta: Number(r.rows[0].hasta), ultimo: Number(r.rows[0].ultimo) } : null;
}
async function loginBloqueoPut(email, e) {
    await pool.query('INSERT INTO login_bloqueos (email, fallos, fase, hasta, ultimo) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (email) DO UPDATE SET fallos = $2, fase = $3, hasta = $4, ultimo = $5',
        [email, e.fallos, e.fase, e.hasta, e.ultimo]);
}
async function loginBloqueoBorrar(email) { await pool.query('DELETE FROM login_bloqueos WHERE email = $1', [email]); }
async function cerrarBusqueda(id, ts) { await pool.query('UPDATE busquedas SET cerrada = $2 WHERE id = $1 AND cerrada IS NULL', [id, ts]); }

async function tamanoBytes() {
    const r = await pool.query('SELECT pg_database_size(current_database()) AS n');
    return +r.rows[0].n;
}
// ---- Conjuntos (seguidores y likes) ----
async function conjuntoAgregar(coleccion, clave, valor) {
    await pool.query('INSERT INTO conjuntos (coleccion, clave, valor, creado) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [coleccion, clave, valor, Date.now()]);
}
async function conjuntoQuitar(coleccion, clave, valor) {
    await pool.query('DELETE FROM conjuntos WHERE coleccion = $1 AND clave = $2 AND valor = $3', [coleccion, clave, valor]);
}
async function pushGuardar(s, maximo) {
    await pool.query('INSERT INTO push_suscripciones (endpoint, usuario_id, p256dh, auth, creado) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (endpoint, usuario_id) DO UPDATE SET p256dh = $3, auth = $4, creado = $5',
        [s.endpoint, s.usuarioId, s.p256dh, s.auth, Date.now()]);
    await pool.query('DELETE FROM push_suscripciones WHERE usuario_id = $1 AND endpoint NOT IN (SELECT endpoint FROM push_suscripciones WHERE usuario_id = $1 ORDER BY creado DESC LIMIT $2)', [s.usuarioId, maximo]);
}
async function pushDeUsuario(usuarioId) {
    const r = await pool.query('SELECT endpoint, p256dh, auth FROM push_suscripciones WHERE usuario_id = $1', [usuarioId]);
    return r.rows;
}
async function pushBorrar(endpoint, usuarioId) {
    if (usuarioId) await pool.query('DELETE FROM push_suscripciones WHERE endpoint = $1 AND usuario_id = $2', [endpoint, usuarioId]);
    else await pool.query('DELETE FROM push_suscripciones WHERE endpoint = $1', [endpoint]);
}
async function conjuntoTiene(coleccion, clave, valor) {
    const r = await pool.query('SELECT 1 FROM conjuntos WHERE coleccion = $1 AND clave = $2 AND valor = $3', [coleccion, clave, valor]);
    return r.rowCount > 0;
}
// Todas las claves que contienen alguno de esos valores (por ejemplo: a qué cuentas sigue una persona).
async function conjuntoClavesDeValores(coleccion, valores) {
    const r = await pool.query('SELECT DISTINCT clave FROM conjuntos WHERE coleccion = $1 AND valor = ANY($2::text[])', [coleccion, valores]);
    return r.rows.map(function (f) { return f.clave; });
}
async function conjuntoLeer(coleccion) {
    const r = await pool.query('SELECT clave, valor FROM conjuntos WHERE coleccion = $1 LIMIT 100000', [coleccion]);
    return r.rows;
}
// ---- Cupones ----
// datos = { tipo, valor, vigenciaHasta, usosMaximos, audiencia: [], habilitados: [], productoId, productoNombre }
function aCupon(f) {
    return f ? { id: f.id, vendedorId: f.vendedor_id, codigo: f.codigo, activo: !!f.activo, usos: +f.usos, creado: +f.creado, datos: f.datos || {} } : null;
}
async function cuponCrear(c) {
    await pool.query('INSERT INTO cupones (id, vendedor_id, codigo, activo, usos, datos, creado) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [c.id, c.vendedorId, c.codigo, c.activo, c.usos || 0, JSON.stringify(c.datos), c.creado]);
}
async function cuponPorId(id) { return aCupon((await pool.query('SELECT * FROM cupones WHERE id = $1', [id])).rows[0]); }
async function cuponesPorCodigo(codigo) { return (await pool.query('SELECT * FROM cupones WHERE codigo = $1 ORDER BY creado DESC', [codigo])).rows.map(aCupon); }
async function cuponesDeVendedor(vendedorId) { return (await pool.query('SELECT * FROM cupones WHERE vendedor_id = $1 ORDER BY creado DESC', [vendedorId])).rows.map(aCupon); }
async function cuponesTodos(limite) { return (await pool.query('SELECT * FROM cupones ORDER BY creado DESC LIMIT $1', [limite])).rows.map(aCupon); }
async function cuponActualizar(id, activo, datos) { await pool.query('UPDATE cupones SET activo = $2, datos = $3 WHERE id = $1', [id, activo, JSON.stringify(datos)]); }
async function cuponEliminar(id) { await pool.query('DELETE FROM cupones WHERE id = $1', [id]); }
// Gasta un uso de forma segura: si ya se agotó (o está pausado) no suma y devuelve false.
async function cuponUsar(id) {
    const r = await pool.query("UPDATE cupones SET usos = usos + 1 WHERE id = $1 AND activo AND (COALESCE((datos->>'usosMaximos')::int, 0) = 0 OR usos < (datos->>'usosMaximos')::int)", [id]);
    return r.rowCount > 0;
}
async function cuponDevolverUso(id) { await pool.query('UPDATE cupones SET usos = GREATEST(usos - 1, 0) WHERE id = $1', [id]); }
async function cuponesGuardadosDe(usuarioId) {
    return (await pool.query('SELECT codigo FROM cupones_guardados WHERE usuario_id = $1 ORDER BY fecha DESC', [usuarioId])).rows.map(function (f) { return f.codigo; });
}
async function cuponGuardar(usuarioId, codigo) {
    const r = await pool.query('INSERT INTO cupones_guardados (usuario_id, codigo, fecha) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [usuarioId, codigo, Date.now()]);
    return r.rowCount > 0;
}
async function cuponQuitarGuardado(usuarioId, codigo) { await pool.query('DELETE FROM cupones_guardados WHERE usuario_id = $1 AND codigo = $2', [usuarioId, codigo]); }

// ---- Notificaciones (avisos para otras personas) ----
// Si trae "dedupe", reemplaza al aviso anterior igual de esa persona (un solo "le gustó tu publicación" por persona y publicación).
async function guardarNotificacion(x) {
    if (x.dedupe) await pool.query('DELETE FROM notificaciones WHERE para = $1 AND dedupe = $2', [x.para, x.dedupe]);
    await pool.query('INSERT INTO notificaciones (para, id, de, dedupe, datos, recibida) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (para, id) DO NOTHING',
        [x.para, x.id, x.de, x.dedupe || null, JSON.stringify(x.datos), x.recibida]);
}
async function notificacionesDe(usuarioId, desde, limite) {
    const r = await pool.query('SELECT id, de, datos, recibida FROM notificaciones WHERE para = $1 AND recibida > $2 ORDER BY recibida ASC LIMIT $3', [usuarioId, desde, limite]);
    return r.rows.map(function (f) { return { id: f.id, de: f.de, datos: f.datos, recibida: +f.recibida }; });
}
// Se quedan los últimos 150 avisos de cada persona y nada de más de 45 días.
async function podarNotificaciones(usuarioId, antesDe) {
    await pool.query('DELETE FROM notificaciones WHERE para = $1 AND recibida < $2', [usuarioId, antesDe]);
    await pool.query('DELETE FROM notificaciones WHERE para = $1 AND id IN (SELECT id FROM notificaciones WHERE para = $1 ORDER BY recibida DESC OFFSET 150)', [usuarioId]);
}
async function cerrar() { await pool.end(); }

// ---- Pedidos ----
function aPedido(f) {
    return f ? { id: f.id, compradorId: f.comprador_id, vendedorId: f.vendedor_id || null, pais: f.pais, datos: f.datos, creado: +f.creado, actualizado: +f.actualizado } : null;
}
async function pedidoPorId(id) {
    const r = await pool.query('SELECT * FROM pedidos WHERE id = $1', [id]);
    return aPedido(r.rows[0]);
}
async function pedidosDeUsuario(usuarioId, limite) {
    const r = await pool.query('SELECT * FROM pedidos WHERE comprador_id = $1 OR vendedor_id = $1 ORDER BY creado DESC LIMIT $2', [usuarioId, limite]);
    return r.rows.map(aPedido);
}
// Pedidos cuyo pago por transferencia está en alguno de esos estados (para vencer los que nunca se pagan). Los más viejos primero.
async function pedidosPorEstadoPago(estados) {
    const r = await pool.query("SELECT * FROM pedidos WHERE datos->'pagoTemporal'->>'estado' = ANY($1::text[]) ORDER BY creado ASC LIMIT 1000", [estados]);
    return r.rows.map(aPedido);
}
// Pedidos con una devolución o reembolso en alguno de esos estados. Los más viejos primero.
async function pedidosConReclamo(estados) {
    const r = await pool.query("SELECT * FROM pedidos WHERE datos->'reclamo'->>'estado' = ANY($1::text[]) ORDER BY creado ASC LIMIT 1000", [estados]);
    return r.rows.map(aPedido);
}
async function crearPedidos(lista) {
    const c = await pool.connect();
    try {
        await c.query('BEGIN');
        for (const p of lista) {
            await c.query('INSERT INTO pedidos (id, comprador_id, vendedor_id, pais, datos, creado, actualizado) VALUES ($1,$2,$3,$4,$5,$6,$7)',
                [p.id, p.compradorId, p.vendedorId || null, p.pais, JSON.stringify(p.datos), p.creado, p.actualizado]);
        }
        await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
async function guardarPedido(p) {
    await pool.query('UPDATE pedidos SET datos = $2, actualizado = $3 WHERE id = $1', [p.id, JSON.stringify(p.datos), p.actualizado]);
}

// ---- Reseñas ----
function aResenia(f) {
    return f ? { id: f.id, publicacionId: f.publicacion_id, usuarioId: f.usuario_id, nombre: f.nombre, estrellas: +f.estrellas, texto: f.texto, fecha: +f.fecha, borrada: f.borrada ? +f.borrada : null } : null;
}
// Las reseñas visibles (no borradas) de las publicaciones de un país (null = todos).
async function reseniasPublicas(pais, limite) {
    const r = await pool.query('SELECT r.* FROM resenias r JOIN publicaciones p ON p.id = r.publicacion_id WHERE r.borrada IS NULL AND ($1::text IS NULL OR p.pais = $1) ORDER BY r.fecha ASC LIMIT $2', [pais, limite]);
    return r.rows.map(aResenia);
}
// Todo lo que una persona escribió en una publicación, también lo borrado (para contar el cupo).
async function reseniasDeUsuarioEn(publicacionId, usuarioId) {
    const r = await pool.query('SELECT * FROM resenias WHERE publicacion_id = $1 AND usuario_id = $2', [publicacionId, usuarioId]);
    return r.rows.map(aResenia);
}
async function reseniaPorId(id) {
    const r = await pool.query('SELECT * FROM resenias WHERE id = $1', [id]);
    return aResenia(r.rows[0]);
}
async function crearResenia(x) {
    await pool.query('INSERT INTO resenias (id, publicacion_id, usuario_id, nombre, estrellas, texto, fecha) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [x.id, x.publicacionId, x.usuarioId, x.nombre, x.estrellas, x.texto, x.fecha]);
}
async function borrarResenia(id, ts) { await pool.query('UPDATE resenias SET borrada = $2 WHERE id = $1', [id, ts]); }

// ---- Comentarios de posts ----
function aComentario(f) {
    return f ? { id: f.id, postId: f.post_id, usuarioId: f.usuario_id, nombre: f.nombre, texto: f.texto, idPadre: f.id_padre || null, likes: Array.isArray(f.likes) ? f.likes : [], fecha: +f.fecha } : null;
}
async function comentariosDePost(postId) {
    const r = await pool.query('SELECT * FROM post_comentarios WHERE post_id = $1 ORDER BY fecha, id LIMIT 1000', [postId]);
    return r.rows.map(aComentario);
}
async function comentarioPorId(id) {
    const r = await pool.query('SELECT * FROM post_comentarios WHERE id = $1', [id]);
    return aComentario(r.rows[0]);
}
async function crearComentario(c) {
    await pool.query('INSERT INTO post_comentarios (id, post_id, usuario_id, nombre, texto, id_padre, likes, fecha) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [c.id, c.postId, c.usuarioId, c.nombre, c.texto, c.idPadre || null, JSON.stringify(c.likes || []), c.fecha]);
}
async function borrarComentarioYRespuestas(id) {
    await pool.query('DELETE FROM post_comentarios WHERE id = $1 OR id_padre = $1', [id]);
}
async function guardarLikesComentario(id, likes) {
    await pool.query('UPDATE post_comentarios SET likes = $2 WHERE id = $1', [id, JSON.stringify(likes)]);
}

// ---- Preguntas al vendedor ----
function aPregunta(f) {
    return f ? { id: f.id, publicacionId: f.publicacion_id, usuarioId: f.usuario_id, nombre: f.nombre, texto: f.texto, respuesta: f.respuesta || null, fecha: +f.fecha, respondida: f.respondida ? +f.respondida : null } : null;
}
// Las preguntas de las publicaciones de un país (null = todos).
async function preguntasPublicas(pais, limite) {
    const r = await pool.query('SELECT q.* FROM preguntas q JOIN publicaciones p ON p.id = q.publicacion_id WHERE ($1::text IS NULL OR p.pais = $1) ORDER BY q.fecha LIMIT $2', [pais, limite]);
    return r.rows.map(aPregunta);
}
async function preguntaPorId(id) {
    const r = await pool.query('SELECT * FROM preguntas WHERE id = $1', [id]);
    return aPregunta(r.rows[0]);
}
async function contarPreguntasDe(publicacionId) {
    const r = await pool.query('SELECT COUNT(*)::int AS n FROM preguntas WHERE publicacion_id = $1', [publicacionId]);
    return r.rows[0].n;
}
async function crearPregunta(x) {
    await pool.query('INSERT INTO preguntas (id, publicacion_id, usuario_id, nombre, texto, fecha) VALUES ($1,$2,$3,$4,$5,$6)', [x.id, x.publicacionId, x.usuarioId, x.nombre, x.texto, x.fecha]);
}
async function responderPregunta(id, texto, ts) {
    await pool.query('UPDATE preguntas SET respuesta = $2, respondida = $3 WHERE id = $1', [id, texto, ts]);
}

// ---- Chats ----
function aChat(f) { return f ? { id: f.id, aId: f.a_id, bId: f.b_id, datos: f.datos, actualizado: +f.actualizado } : null; }
function aMensaje(f) { return { chatId: f.chat_id, id: f.id, fecha: +f.fecha, modificado: +f.modificado, datos: f.datos }; }
async function chatPorId(id) {
    const r = await pool.query('SELECT * FROM chats WHERE id = $1', [id]);
    return aChat(r.rows[0]);
}
async function guardarChat(c) {
    await pool.query(
        `INSERT INTO chats (id, a_id, b_id, datos, actualizado) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET datos = $4, actualizado = $5`,
        [c.id, c.aId, c.bId, JSON.stringify(c.datos), c.actualizado]);
}
async function mensajePorId(chatId, id) {
    const r = await pool.query('SELECT * FROM chat_mensajes WHERE chat_id = $1 AND id = $2', [chatId, id]);
    return r.rows[0] ? aMensaje(r.rows[0]) : null;
}
// true si se guardó, false si ya estaba (un reintento del mismo mensaje no se duplica).
async function agregarMensaje(chatId, m) {
    const r = await pool.query(
        'INSERT INTO chat_mensajes (chat_id, id, fecha, modificado, datos) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (chat_id, id) DO NOTHING',
        [chatId, m.id, m.fecha, m.modificado, JSON.stringify(m.datos)]);
    return r.rowCount > 0;
}
async function actualizarMensaje(chatId, id, datos, modificado) {
    await pool.query('UPDATE chat_mensajes SET datos = $3, modificado = $4 WHERE chat_id = $1 AND id = $2', [chatId, id, JSON.stringify(datos), modificado]);
}
async function chatsDeUsuarioDesde(usuarioId, desde, limite) {
    const r = await pool.query('SELECT * FROM chats WHERE (a_id = $1 OR b_id = $1) AND actualizado > $2 ORDER BY actualizado LIMIT $3', [usuarioId, desde, limite]);
    return r.rows.map(aChat);
}
async function mensajesDeUsuarioDesde(usuarioId, desde, limite) {
    const r = await pool.query(
        `SELECT m.* FROM chat_mensajes m JOIN chats c ON c.id = m.chat_id
         WHERE (c.a_id = $1 OR c.b_id = $1) AND m.modificado > $2 ORDER BY m.modificado, m.id LIMIT $3`, [usuarioId, desde, limite]);
    return r.rows.map(aMensaje);
}

// ---- Reportes ----
function aReporte(f) {
    return { id: f.id, tipo: f.tipo, objetivoId: f.objetivo_id, objetivoNombre: f.objetivo_nombre, cuentaId: f.cuenta_id, motivo: f.motivo,
        detalle: f.detalle, reportanteId: f.reportante_id, reportanteNombre: f.reportante_nombre, fecha: +f.fecha, estado: f.estado, resolucion: f.resolucion };
}
// Lanza { codigo: 'REPORTE_DUPLICADO' } si esa persona ya reportó eso.
async function crearReporte(r) {
    try {
        await pool.query(
            `INSERT INTO reportes (id, tipo, objetivo_id, objetivo_nombre, cuenta_id, motivo, detalle, reportante_id, reportante_nombre, fecha)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [r.id, r.tipo, r.objetivoId, r.objetivoNombre, r.cuentaId || null, r.motivo, r.detalle, r.reportanteId, r.reportanteNombre, r.fecha]);
    } catch (e) {
        if (e.code === '23505') { const x = new Error('reporte duplicado'); x.codigo = 'REPORTE_DUPLICADO'; throw x; }
        throw e;
    }
}
async function reportesDeObjetivo(tipo, objetivoId) {
    const r = await pool.query('SELECT * FROM reportes WHERE tipo = $1 AND objetivo_id = $2 ORDER BY fecha DESC LIMIT 100', [tipo, objetivoId]);
    return r.rows.map(aReporte);
}
async function contarReportesDeCuenta(cuentaId) {
    const r = await pool.query("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE estado = 'pendiente') AS pendientes FROM reportes WHERE cuenta_id = $1", [cuentaId]);
    return { total: +r.rows[0].total, pendientes: +r.rows[0].pendientes };
}
async function cerrarReportes(tipo, objetivoId, estado, resolucion) {
    await pool.query("UPDATE reportes SET estado = $3, resolucion = $4 WHERE tipo = $1 AND objetivo_id = $2 AND estado = 'pendiente'", [tipo, objetivoId, estado, resolucion]);
}

process.on('SIGTERM', function () { cerrar().finally(function () { process.exit(0); }); });
process.on('SIGINT', function () { cerrar().finally(function () { process.exit(0); }); });

module.exports = {
    pushGuardar: pushGuardar, pushDeUsuario: pushDeUsuario, pushBorrar: pushBorrar, conjuntoTiene: conjuntoTiene, conjuntoClavesDeValores: conjuntoClavesDeValores,
    comentariosDePost: comentariosDePost, comentarioPorId: comentarioPorId, crearComentario: crearComentario, borrarComentarioYRespuestas: borrarComentarioYRespuestas, guardarLikesComentario: guardarLikesComentario,
    preguntasPublicas: preguntasPublicas, preguntaPorId: preguntaPorId, contarPreguntasDe: contarPreguntasDe, crearPregunta: crearPregunta, responderPregunta: responderPregunta,
    conjuntoAgregar: conjuntoAgregar, conjuntoQuitar: conjuntoQuitar, conjuntoLeer: conjuntoLeer,
    cuponCrear: cuponCrear, cuponPorId: cuponPorId, cuponesPorCodigo: cuponesPorCodigo, cuponesDeVendedor: cuponesDeVendedor, cuponesTodos: cuponesTodos,
    cuponActualizar: cuponActualizar, cuponEliminar: cuponEliminar, cuponUsar: cuponUsar, cuponDevolverUso: cuponDevolverUso,
    cuponesGuardadosDe: cuponesGuardadosDe, cuponGuardar: cuponGuardar, cuponQuitarGuardado: cuponQuitarGuardado,
    guardarNotificacion: guardarNotificacion, notificacionesDe: notificacionesDe, podarNotificaciones: podarNotificaciones,
    chatPorId: chatPorId, guardarChat: guardarChat, mensajePorId: mensajePorId, agregarMensaje: agregarMensaje, actualizarMensaje: actualizarMensaje,
    chatsDeUsuarioDesde: chatsDeUsuarioDesde, mensajesDeUsuarioDesde: mensajesDeUsuarioDesde,
    reseniasPublicas: reseniasPublicas, reseniasDeUsuarioEn: reseniasDeUsuarioEn, reseniaPorId: reseniaPorId, crearResenia: crearResenia, borrarResenia: borrarResenia,
    pedidoPorId: pedidoPorId, pedidosDeUsuario: pedidosDeUsuario, pedidosPorEstadoPago: pedidosPorEstadoPago, pedidosConReclamo: pedidosConReclamo, crearPedidos: crearPedidos, guardarPedido: guardarPedido,
    usuarioPorIdPublico: usuarioPorIdPublico, usuariosBuscar: usuariosBuscar, fijarBaneo: fijarBaneo, fijarDesactivada: fijarDesactivada, idsBaneados: idsBaneados,
    crearReporte: crearReporte, reportesDeObjetivo: reportesDeObjetivo, contarReportesDeCuenta: contarReportesDeCuenta, cerrarReportes: cerrarReportes,
    publicacionPorId: publicacionPorId, publicacionesDeUsuario: publicacionesDeUsuario, publicacionesPorPais: publicacionesPorPais,
    guardarPublicacion: guardarPublicacion, eliminarPublicacion: eliminarPublicacion,
    publicacionDescontarStock: publicacionDescontarStock, publicacionDevolverStock: publicacionDevolverStock,
    guardarMedio: guardarMedio, medioPorId: medioPorId, borrarMediosSobrantes: borrarMediosSobrantes,
    eliminarUsuario: eliminarUsuario, guardarPerfil: guardarPerfil, usuariosPublicos: usuariosPublicos,
    guardarVerificacion: guardarVerificacion, borrarFotosVerificacion: borrarFotosVerificacion, borrarTodasLasFotosRevisadas: borrarTodasLasFotosRevisadas, borrarFotosRevisadasAntesDe: borrarFotosRevisadasAntesDe, verificacionesAprobadas: verificacionesAprobadas, cuentasConBaneo: cuentasConBaneo, verificacionesPendientes: verificacionesPendientes,
    fotosVerificacion: fotosVerificacion, resolverVerificacion: resolverVerificacion,
    dispositivoConocido: dispositivoConocido, registrarDispositivo: registrarDispositivo, borrarDispositivos: borrarDispositivos,
    cambiarPassword: cambiarPassword, borrarSesionesDeUsuario: borrarSesionesDeUsuario,
    estadosVendedores: estadosVendedores,
    loginBloqueoGet: loginBloqueoGet, loginBloqueoPut: loginBloqueoPut, loginBloqueoBorrar: loginBloqueoBorrar,
    crearBusqueda: crearBusqueda, busquedasAbiertas: busquedasAbiertas, busquedaPorId: busquedaPorId, busquedaAbiertaDe: busquedaAbiertaDe, cerrarBusqueda: cerrarBusqueda,
    tipo: 'postgres', listo: listo, cerrar: cerrar, tamanoBytes: tamanoBytes,
    usuarioPorEmail: usuarioPorEmail, usuarioPorId: usuarioPorId, crearUsuario: crearUsuario,
    crearSesion: crearSesion, sesionPorHash: sesionPorHash, borrarSesion: borrarSesion, limpiarVencidas: limpiarVencidas,
    pinGuardar: pinGuardar, pinFallo: pinFallo, sesionesDeUsuario: sesionesDeUsuario, sesionRevisada: sesionRevisada,
    borrarSesionDeUsuario: borrarSesionDeUsuario, borrarOtrasSesiones: borrarOtrasSesiones
};
