// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// El service worker del juego publicado: los guiones nuevos llegan y sin conexión se sigue jugando.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, expect, it, vi } from 'vitest';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ROOT = 'https://juego.test/Dramaturge/';

let server;
let saved;
let online;
let ask;
let network;

beforeEach(() => {
    server = new Map([['index.html', 'página 1'], ['scripts/a.dan', 'guion 1'], ['moved.json', '{}'], ['assets/f.webp', 'imagen 1']]);
    saved = new Map();
    online = true;
    const keyOf = (request) => new URL(request.url ?? request, ROOT).href;
    network = vi.fn(async (request) => {
        if (!online) throw new TypeError('sin red');
        const text = server.get(keyOf(request).slice(ROOT.length) || 'index.html');
        return new Response(text ?? '', { status: text === undefined ? 404 : 200 });
    });
    const match = async (request) => saved.get(keyOf(request))?.clone();
    const cache = { put: async (request, response) => { saved.set(keyOf(request), response); } };
    const on = {};
    // `Request` no deja crear peticiones de navegación: basta con lo que mira el service worker.
    class Request { constructor(from, options = {}) { Object.assign(this, from, options); } }
    runInNewContext(code, {
        URL, Request, console, fetch: network, caches: { open: async () => cache, match },
        self: { location: new URL(ROOT), addEventListener: (type, run) => { on[type] = run; } },
    });
    ask = (path, options = {}) => {
        let answer;
        const request = { url: new URL(path, ROOT).href, method: 'GET', mode: 'cors', ...options };
        on.fetch({ request, respondWith: (response) => { answer = response; } });
        return answer;
    };
});

const text = async (path, options) => (await ask(path, options))?.text();

it('un guion, un JSON o la página cambiados llegan al jugador', async () => {
    for (const [path, options] of ([['scripts/a.dan', {}], ['moved.json', {}], ['', { mode: 'navigate' }]])) {
        const before = await text(path, options);
        server.set(path || 'index.html', 'nuevo');
        expect(before).not.toBe('nuevo');
        expect(await text(path, options)).toBe('nuevo');
    }
    expect(network.mock.calls[0][0].cache).toBe('no-cache');
});

it('sin conexión sirve lo último guardado, y la página para cualquier dirección', async () => {
    await text('scripts/a.dan');
    await text('index.html', { mode: 'navigate' });
    online = false;
    expect(await text('scripts/a.dan')).toBe('guion 1');
    expect(await text('?escena=a', { mode: 'navigate' })).toBe('página 1');
    await expect(ask('scripts/otro.dan')).rejects.toThrow('sin red');
});

it('las imágenes salen de la caché y los errores no se guardan', async () => {
    await text('assets/f.webp');
    await text('assets/f.webp');
    expect(network).toHaveBeenCalledTimes(1);
    expect((await ask('scripts/no.dan'))?.status).toBe(404);
    expect([...saved.keys()]).toEqual([`${ROOT}assets/f.webp`]);
});

it('no toca escrituras ni otros sitios', () => {
    expect(ask('scripts/a.dan', { method: 'PUT' })).toBeUndefined();
    expect(ask('https://otro.test/x.json')).toBeUndefined();
});
