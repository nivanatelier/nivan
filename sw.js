// NIVAN · Service worker: la app abre rápido y muestra algo aunque no haya internet.
// Al cambiar archivos de la app, subí el número de VERSION para que todos reciban lo nuevo.
const VERSION = 'nivan-v120';
const ESTADO = 'nivan-estado';   // guarda qué cuenta está abierta en la app (no se borra al cambiar de versión)
const BASICOS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

// Guarda la pantalla de inicio SOLO si es de verdad la de Nivan. Si el servidor está despertando (Render gratis),
// responde con su propia pantalla de carga: esa nunca se guarda, o la app quedaría pegada a ella.
async function guardarInicioSiEsNivan(r) {
    try {
        if (!r || !r.ok) return;
        const texto = await r.clone().text();
        if (texto.indexOf('manifest.webmanifest') === -1 || texto.indexOf('Nivan') === -1) return;
        const c = await caches.open(VERSION);
        await c.put('/index.html', r);
    } catch (e) {}
}

self.addEventListener('install', function (e) {
    e.waitUntil(caches.open(VERSION).then(function (c) {
        return Promise.all([fetch('/index.html', { cache: 'reload' }).then(guardarInicioSiEsNivan).catch(function () {})]
            .concat(BASICOS.map(function (u) { return c.add(u).catch(function () {}); })));
    }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
    e.waitUntil(caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k !== VERSION && k !== ESTADO; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
    const req = e.request, url = new URL(req.url);
    if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') === 0) return;
    if (url.pathname.indexOf('/admin-verificaciones') === 0 || url.pathname.indexOf('/admin-pagos') === 0 || url.pathname.indexOf('/admin-reclamos') === 0) return;   // los paneles de administración nunca se guardan ni se sirven sin internet
    if (req.mode === 'navigate') {
        const esInicio = url.pathname === '/' || url.pathname === '/index.html';
        if (esInicio) {
            // Primero internet, así los cambios de la app se ven al abrirla. Si tarda más de 4 segundos (Render
            // despertando), falla o responde otra cosa, sale la copia guardada.
            const red = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async function (r) {
                const esNivan = r.ok && (await r.clone().text()).indexOf('manifest.webmanifest') !== -1;
                if (esNivan) await guardarInicioSiEsNivan(r.clone());
                return { r: r, esNivan: esNivan };
            });
            e.waitUntil(red.catch(function () {}));
            e.respondWith(caches.match('/index.html').then(function (guardada) {
                if (!guardada) return red.then(function (x) { return x.r; });
                const espera = new Promise(function (ok) { setTimeout(function () { ok(guardada.clone()); }, 4000); });
                const nueva = red.then(function (x) { return x.esNivan ? x.r : guardada.clone(); }).catch(function () { return guardada.clone(); });
                return Promise.race([nueva, espera]);
            }));
            return;
        }
        // otras páginas (privacidad, etc.): primero internet, si falla lo guardado
        e.respondWith(fetch(req).catch(function () { return caches.match('/index.html'); }));
        return;
    }
    if (url.pathname.indexOf('/modelos/') === 0) {   // el cuerpo 3D pesa: se baja una sola vez y queda guardado (cambia solo al subir VERSION)
        e.respondWith(caches.match(req).then(function (hit) {
            return hit || fetch(req).then(function (r) {
                if (r && r.ok) { const copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(req, copia); }); }
                return r;
            });
        }));
        return;
    }
    if (/\.(js|css)$/.test(url.pathname)) {   // código de la app: primero internet, así una versión nueva se ve al instante; sin internet, lo guardado
        e.respondWith(fetch(req).then(function (r) {
            if (r && r.ok) { const copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(req, copia); }); }
            return r;
        }).catch(function () { return caches.match(req); }));
        return;
    }
    e.respondWith(caches.match(req).then(function (hit) {   // archivos: lo guardado al instante y se actualiza de fondo
        const red = fetch(req).then(function (r) {
            if (r && r.ok) { const copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(req, copia); }); }
            return r;
        }).catch(function () { return hit; });
        return hit || red;
    }));
});

// La app avisa qué cuenta tiene abierta, para saber si un aviso es de esa cuenta o de otra.
self.addEventListener('message', function (e) {
    const m = e.data;
    if (!m || m.tipo !== 'nivanUsuario') return;
    e.waitUntil(caches.open(ESTADO).then(function (c) { return c.put('/__usuario', new Response(String(m.id || ''))); }).catch(function () {}));
});
async function cuentaAbierta() {
    try { const c = await caches.open(ESTADO); const r = await c.match('/__usuario'); return r ? await r.text() : ''; } catch (x) { return ''; }
}

// ---- Avisos push: llegan aunque la app esté cerrada ----
self.addEventListener('push', function (e) {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (x) {}
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async function (cs) {
        // Si la app está abierta y a la vista en la MISMA cuenta a la que va el aviso, ya muestra la novedad ella misma.
        // Si el aviso es de otra cuenta (estás dentro de la cuenta B y le escriben a la A), sí se muestra el cartel.
        if (cs.some(function (c) { return c.visibilityState === 'visible'; })) {
            const abierta = await cuentaAbierta();
            if (!d.para || !abierta || String(d.para) === abierta) return;
        }
        // Puntito en el ícono de la app (si el celular lo permite) hasta que se abra y se lean las novedades.
        try { if (self.navigator && self.navigator.setAppBadge) self.navigator.setAppBadge(); } catch (x) {}
        return self.registration.showNotification(d.titulo || 'Nivan', {
            body: d.texto || '', icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
            tag: d.etiqueta || 'nivan', renotify: true, data: { url: d.url || '/' }
        });
    }));
});
self.addEventListener('notificationclick', function (e) {
    e.notification.close();
    const url = (e.notification.data && e.notification.data.url) || '/';
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
        for (let i = 0; i < cs.length; i++) { if ('focus' in cs[i]) return cs[i].focus(); }
        return self.clients.openWindow(url);
    }));
});
