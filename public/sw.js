// public/sw.js — service worker del juego publicado: llega lo nuevo y, sin conexión, se juega lo ya visitado.
//
//   - Página, guiones y datos: de la red; sin conexión, lo guardado.
//   - Imágenes, audio y código: lo guardado, mientras su huella sea la misma.
//
// `files.json` lo escribe el build (vite.config.ts) con la huella de cada archivo. Cambiar
// una imagen sin cambiarle el nombre cambia su huella, así que se vuelve a descargar.
// No hace falta tocar CACHE_NAME en cada entrega: solo si cambia cómo se guarda.

const CACHE_NAME = 'dramaturge-v5';
const PRECACHE_URLS = ['./', './index.html'];
const LIST_URL = new URL('files.json', self.location).href;
/** Marca con la que se guarda la huella: `…/f.webp?v=1a2b3c`. */
const MARK = 'v';

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(saveGame));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))));
    self.clients.claim();
});

/** Imágenes y audio: pesan demasiado para bajarlos todos de golpe; se guardan al usarse. */
const MEDIA = /^assets\/[^/]+\//;
/** Las letras del motor. La novela puede elegir otras en interface.json. */
const FONTS = ['Almendra', 'Alegreya', 'Alegreya Sans'];

/** Las letras que usa la novela, en alfabeto latino; los demás alfabetos se guardan al usarse. */
async function fontFiles() {
    const ui = await fetch(new Request(new URL('interface.json', self.location).href, { cache: 'no-cache' })).then((response) => response.json()).catch(() => null);
    const names = [...FONTS, ...Object.values(ui?.theme?.fonts ?? {})].map((name) => String(name).toLowerCase().replaceAll(' ', '-'));
    return (path) => names.some((name) => path.startsWith(`assets/fonts/${name}-`) && /^(?:-italic)?-[\d_]+-latin\.woff2$/.test(path.slice(`assets/fonts/${name}`.length)));
}

/** El código, los guiones y los datos. La primera visita los pide antes de que este archivo tome el control. */
async function saveGame() {
    try {
        const response = await fetch(new Request(LIST_URL, { cache: 'no-cache' }));
        if (!response.ok) return;
        const list = await response.clone().json();
        await (await caches.open(CACHE_NAME)).put(LIST_URL, response);
        await saveChanged({}, list);
    } catch { /* sin lista, se guarda lo que se vaya visitando */ }
}

/** Guarda lo que ha cambiado de una entrega a otra. Lo que falle se guardará al visitarlo. */
async function saveChanged(before, list) {
    const [cache, isFont] = await Promise.all([caches.open(CACHE_NAME), fontFiles()]);
    const changed = Object.entries(list).filter(([path, mark]) => (!MEDIA.test(path) || isFont(path)) && before[path] !== mark);
    await Promise.allSettled(changed.map(async ([path, mark]) => {
        const url = new URL(encodeURI(path), self.location);
        const file = await fetch(new Request(url.href, { cache: 'no-cache' }));
        if (!isStory({}, url)) url.search = `?${MARK}=${mark}`;
        if (isWhole(file)) await cache.put(url.href, file);
    }));
}

// ── Red y caché ───────────────────────────────────────────────────────────────

/** Lo que cambia en cada entrega sin cambiar de nombre: página, guiones y datos de la novela. */
const isStory = (request, { pathname }) => request.mode === 'navigate' || /\.(?:html|dan|json)$/.test(pathname);

/** Solo respuestas enteras y válidas: ni errores, ni trozos, ni opacas de CORS. */
const isWhole = (response) => response.status === 200 && response.type !== 'opaque';

/** Descarga y guarda a la vez, sin hacer esperar a quien lo pidió: la música suena mientras llega. */
async function download(event, request, key = request) {
    const response = await fetch(request);
    if (isWhole(response)) {
        const copy = response.clone(); // una respuesta solo se lee una vez
        const saving = caches.open(CACHE_NAME).then((cache) => cache.put(key, copy)).catch(() => {}); // sin espacio, se sirve igual
        event.waitUntil(saving);
    }
    return response;
}

/** Primero la red, para no jugar a una versión vieja; sin conexión, lo guardado. */
async function networkFirst(event) {
    const { request } = event;
    try {
        // Sin fiarse de la caché del navegador: pregunta si ha cambiado.
        return await download(event, request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
    } catch (error) {
        const saved = await caches.match(request) ?? (request.mode === 'navigate' ? await caches.match('./index.html') : null);
        if (saved) return saved;
        throw error;
    }
}

// ── Huellas ───────────────────────────────────────────────────────────────────

let marks = null;

/** Huella de cada archivo. Se vuelve a pedir en cada visita (`navigate`). Sin lista, null. */
function readMarks(event) {
    // La lista de la visita anterior, antes de que la nueva la sustituya.
    const before = marks ? null : caches.match(LIST_URL).then((response) => response?.json()).catch(() => undefined);
    marks ??= before.then((old) => networkFirst({ request: new Request(LIST_URL), waitUntil: (work) => event.waitUntil(work) })
        .then((response) => (response.ok ? response.json() : null))
        .then((list) => {
            if (list) event.waitUntil((old ? saveChanged(old, list) : Promise.resolve()).then(() => forgetOld(list)));
            return list;
        }))
        .catch(() => {
            marks = null; // la próxima vez se intenta de nuevo
            return null;
        });
    return marks;
}

const pathOf = (url) => decodeURIComponent(url.pathname.slice(new URL('./', self.location).pathname.length));

/** Borra lo que ya no existe y las versiones viejas. Mientras falte la nueva, la vieja sirve sin conexión. */
async function forgetOld(list) {
    const cache = await caches.open(CACHE_NAME);
    const saved = (await cache.keys()).map(({ url }) => new URL(url));
    const isSaved = new Set(saved.map(({ href }) => href));
    for (const url of saved) {
        const mark = url.searchParams.get(MARK);
        const now = list[pathOf(url)];
        if (mark === null || mark === now) continue;
        const next = new URL(url);
        next.search = `?${MARK}=${now}`;
        if (!now || isSaved.has(next.href)) await cache.delete(url.href);
    }
}

/** Lo guardado si es la versión de ahora; si no, se descarga. Sin conexión vale cualquier versión. */
async function cacheFirst(event, url) {
    const mark = (await readMarks(event))?.[pathOf(url)];
    const key = new URL(url);
    key.search = mark ? `?${MARK}=${mark}` : url.search;

    const range = event.request.headers?.get('range') ?? null;
    const saved = await caches.match(key.href);
    if (saved) return range ? slice(saved, range) : saved;

    // Un trozo suelto no se puede guardar. Desde el principio es el archivo entero: así pide el audio.
    if (range && !/^bytes=0-$/.test(range)) return fetch(event.request);
    try {
        // `no-cache`: el navegador podría conservar la versión de antes con el mismo nombre.
        return await download(event, new Request(url.href, { cache: 'no-cache' }), key.href);
    } catch (error) {
        const old = await caches.match(url.href, { ignoreSearch: true });
        if (!old) throw error;
        return range ? slice(old, range) : old;
    }
}

/** El trozo que pide el reproductor de audio, sacado del archivo guardado. */
async function slice(response, range) {
    const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range) ?? [];
    const bytes = await response.arrayBuffer();
    const size = bytes.byteLength;
    const start = from ? Number(from) : Math.max(size - Number(to || 0), 0);
    const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
    const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(bytes.slice(start, end + 1), {
        status: 206,
        headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' },
    });
}

self.addEventListener('fetch', (event) => {
    // Escrituras y otros sitios van directos a la red.
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;

    if (event.request.mode === 'navigate') {
        marks = null; // visita nueva: puede haber entrega nueva
        event.waitUntil(readMarks(event));
    }
    event.respondWith(isStory(event.request, url) ? networkFirst(event) : cacheFirst(event, url));
});
