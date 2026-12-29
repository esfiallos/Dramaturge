// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// El service worker del juego publicado: los guiones nuevos llegan y sin conexión se sigue jugando.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import { listFiles } from '../dev/server/fileList.js';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ROOT = 'https://juego.test/Dramaturge/';

let server;
let saved;
let online;
let ask;
let install;
let network;
let background;
const settle = async () => { for (let i = 0; i < background.length; i++) await background[i]; };
const calls = (path) => network.mock.calls.filter(([request]) => (request.url ?? request).endsWith(path)).length;

beforeEach(() => {
    server = new Map([['index.html', 'página 1'], ['scripts/a.dan', 'guion 1'], ['moved.json', '{}'], ['assets/f.webp', 'imagen 1'],
        ['assets/bgm.mp3', '0123456789'], ['files.json', JSON.stringify({ 'assets/f.webp': 'h1', 'assets/bgm.mp3': 'm1' })]]);
    saved = new Map();
    online = true;
    background = [];
    const keyOf = (request) => new URL(request.url ?? request, ROOT).href;
    network = vi.fn(async (request) => {
        if (!online) throw new TypeError('sin red');
        const text = server.get(new URL(keyOf(request)).pathname.slice('/Dramaturge/'.length) || 'index.html');
        return new Response(text ?? '', { status: text === undefined ? 404 : 200 });
    });
    const match = async (request, { ignoreSearch } = {}) => {
        const wanted = keyOf(request);
        const key = ignoreSearch ? [...saved.keys()].find((one) => one.split('?')[0] === wanted.split('?')[0]) : wanted;
        return saved.get(key)?.clone();
    };
    const cache = {
        addAll: async (urls) => { for (const url of urls) saved.set(keyOf(url), await network(url)); },
        put: async (request, response) => { saved.set(keyOf(request), response); },
        keys: async () => [...saved.keys()].map((url) => ({ url })),
        delete: async (request) => saved.delete(keyOf(request)),
    };
    const on = {};
    // `Request` no deja crear peticiones de navegación: basta con lo que mira el service worker.
    class Request { constructor(from, options = {}) { Object.assign(this, typeof from === 'string' ? { url: from } : from, options); } }
    runInNewContext(code, {
        URL, Request, Response, console, encodeURI, fetch: network, caches: { open: async () => cache, match },
        self: { location: new URL(ROOT), addEventListener: (type, run) => { on[type] = run; }, skipWaiting() {} },
    });
    install = async () => { on.install({ waitUntil: (work) => { background.push(work); } }); await settle(); };
    ask = (path, options = {}) => {
        let answer;
        const request = { url: new URL(path, ROOT).href, method: 'GET', mode: 'cors', headers: new Headers(), ...options };
        on.fetch({ request, respondWith: (response) => { answer = response; }, waitUntil: (work) => { background.push(work); } });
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
    await settle();
    await text('assets/f.webp');
    expect(calls('f.webp')).toBe(1);
    expect((await ask('scripts/no.dan'))?.status).toBe(404);
    await settle();
    expect([...saved.keys()].sort()).toEqual([`${ROOT}assets/f.webp?v=h1`, `${ROOT}files.json`]);
});

it('una imagen cambiada sin cambiar de nombre llega en la visita siguiente, y la vieja se borra', async () => {
    await text('assets/f.webp');
    await settle();
    server.set('assets/f.webp', 'imagen 2');
    server.set('files.json', JSON.stringify({ 'assets/f.webp': 'h2' }));
    expect(await text('assets/f.webp')).toBe('imagen 1'); // la misma visita no mezcla versiones
    await text('', { mode: 'navigate' });
    await settle();
    expect(await text('assets/f.webp')).toBe('imagen 2');
    await text('', { mode: 'navigate' });
    await settle();
    expect([...saved.keys()].filter((key) => key.includes('f.webp'))).toEqual([`${ROOT}assets/f.webp?v=h2`]);
});

it('sin conexión, una imagen vale aunque haya otra versión', async () => {
    await text('assets/f.webp');
    await text('', { mode: 'navigate' });
    await settle();
    online = false;
    saved.set(`${ROOT}files.json`, new Response(JSON.stringify({ 'assets/f.webp': 'h2' })));
    await text('', { mode: 'navigate' });
    await settle();
    expect(await text('assets/f.webp')).toBe('imagen 1');
});

it('la música pedida desde el principio se guarda entera, y después se sirve a trozos sin conexión', async () => {
    const range = (value) => ({ headers: new Headers({ Range: value }) });
    expect(await text('assets/bgm.mp3', range('bytes=0-'))).toBe('0123456789');
    await settle();
    online = false;
    const part = await ask('assets/bgm.mp3', range('bytes=2-4'));
    expect([part.status, part.headers.get('Content-Range'), await part.text()]).toEqual([206, 'bytes 2-4/10', '234']);
    expect(await text('assets/bgm.mp3', range('bytes=7-'))).toBe('789');
    expect((await ask('assets/bgm.mp3', range('bytes=50-'))).status).toBe(416);
});

const folder = mkdtempSync(join(tmpdir(), 'dramaturge-'));
afterAll(() => rmSync(folder, { recursive: true }));
it('la lista del build cambia con el contenido y no incluye la página ni el service worker', async () => {
    for (const name of ['f.webp', 'a.dan', 'a.json', 'index.html', 'sw.js']) writeFileSync(join(folder, name), 'uno');
    const before = await listFiles(folder);
    expect(Object.keys(before)).toEqual(['a.dan', 'a.json', 'f.webp']);
    writeFileSync(join(folder, 'f.webp'), 'dos');
    expect((await listFiles(folder))['f.webp']).not.toBe(before['f.webp']);
});

it('no toca escrituras ni otros sitios', () => {
    expect(ask('scripts/a.dan', { method: 'PUT' })).toBeUndefined();
    expect(ask('https://otro.test/x.json')).toBeUndefined();
});

it('con una sola visita ya se puede jugar sin conexión: se guarda todo menos imágenes y audio', async () => {
    server.set('assets/main.js', 'código');
    server.set('assets/bg/bosque.jpg', 'fondo');
    server.set('files.json', JSON.stringify({ 'assets/main.js': 'c1', 'assets/bg/bosque.jpg': 'b1', 'scripts/a.dan': 'g1', 'no-esta.json': 'x' }));
    await install();
    expect(calls('bosque.jpg')).toBe(0);
    online = false;
    expect(await text('assets/main.js')).toBe('código');
    expect(await text('scripts/a.dan')).toBe('guion 1');
    await expect(ask('no-esta.json')).rejects.toThrow('sin red');

    // Una entrega nueva actualiza también lo que el jugador no ha vuelto a abrir.
    online = true;
    server.set('scripts/a.dan', 'guion 2');
    server.set('files.json', JSON.stringify({ 'assets/main.js': 'c1', 'scripts/a.dan': 'g2' }));
    await text('', { mode: 'navigate' });
    await settle();
    expect(calls('main.js')).toBe(1);
    online = false;
    expect(await text('scripts/a.dan')).toBe('guion 2');
});

it('guarda de entrada las letras del motor y las que elige la novela, y ninguna más', async () => {
    const font = (name) => `assets/fonts/${name}.woff2`;
    const names = ['alegreya-400_700-latin', 'alegreya-sans-500-latin', 'alegreya-400_700-greek', 'lora-italic-400_700-latin', 'inter-400_700-latin'];
    for (const name of names) server.set(font(name), name);
    server.set('interface.json', JSON.stringify({ theme: { fonts: { body: 'Lora' } } }));
    server.set('files.json', JSON.stringify(Object.fromEntries(names.map((name) => [font(name), 'x']))));
    await install();
    expect([...saved.keys()].filter((key) => key.includes('/fonts/')).map((key) => key.replace(/^.*fonts\/|\.woff2.*$/g, '')).sort())
        .toEqual(['alegreya-400_700-latin', 'alegreya-sans-500-latin', 'lora-italic-400_700-latin']);
});
