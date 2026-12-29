// public/sw.js
//
// Service Worker de Dramaturge.
// Estrategia:
//   - En install: precachea el shell de la app (html, js, css).
//   - En fetch: la página, los guiones y los JSON, de la red (sin conexión, de la caché);
//     lo demás, de la caché si existe y si no, descarga, cachea y devuelve.
//   - Assets del juego (sprites, audio, cg, scripts .dan) se cachean en el
//     primer acceso y se sirven offline desde entonces.
//
// VERSIÓN: incrementar CACHE_NAME al hacer cambios que requieran invalidar caché.
// El SW viejo se elimina automáticamente al activarse el nuevo.

const CACHE_NAME = 'dramaturge-v4';

// Shell mínimo — se precachea en install para garantizar arranque offline.
// Rutas relativas al scope del SW (raíz del sitio en producción).
const PRECACHE_URLS = [
    './',
    './index.html',
];

// ── Install — precachear shell ────────────────────────────────────────────────
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('[SW] Precacheando shell...');
            return cache.addAll(PRECACHE_URLS);
        })
    );
    // Activar inmediatamente sin esperar a que se cierren pestañas abiertas.
    self.skipWaiting();
});

// ── Activate — limpiar cachés antiguas ───────────────────────────────────────
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => {
                        console.log(`[SW] Eliminando caché antigua: ${key}`);
                        return caches.delete(key);
                    })
            )
        )
    );
    // Tomar control de todas las pestañas abiertas inmediatamente.
    self.clients.claim();
});

// ── Fetch ─────────────────────────────────────────────────────────────────────

/** Lo que cambia en cada entrega sin cambiar de nombre: página, guiones y datos de la novela. */
const isStory = (request, { pathname }) => request.mode === 'navigate' || /\.(?:html|dan|json)$/.test(pathname);

/** De la red, y se guarda. Solo respuestas válidas: ni errores ni opacas de CORS. */
async function download(request) {
    const response = await fetch(request);
    if (response.status === 200 && response.type !== 'opaque') {
        const cache = await caches.open(CACHE_NAME);
        // Clonar antes de consumir: response solo puede leerse una vez.
        await cache.put(request, response.clone()).catch(() => {}); // sin espacio, se sirve igual
    }
    return response;
}

/** Primero la red, para no jugar a una versión vieja; sin conexión, lo guardado. */
async function networkFirst(request) {
    try {
        // Sin fiarse de la caché del navegador: pregunta si ha cambiado.
        return await download(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
    } catch (error) {
        const saved = await caches.match(request) ?? (request.mode === 'navigate' ? await caches.match('./index.html') : null);
        if (saved) return saved;
        throw error;
    }
}

self.addEventListener('fetch', (event) => {
    // Solo interceptar GET. POST/PUT/DELETE van directo a la red.
    if (event.request.method !== 'GET') return;

    // No interceptar peticiones a otros orígenes (CDNs, APIs externas).
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;

    event.respondWith(isStory(event.request, url) ? networkFirst(event.request)
        : caches.match(event.request).then((saved) => saved ?? download(event.request)));
});
