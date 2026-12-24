// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHandler } from '../dev/server/projectFiles.js';

let folder, server, base;
beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'taller-'));
    await mkdir(join(folder, 'scripts/cap01'), { recursive: true });
    await mkdir(join(folder, 'assets/bg'), { recursive: true });
    await writeFile(join(folder, 'secreto.dan'), 'fuera');
    await writeFile(join(folder, 'scripts/cap01/a.dan'), 'wait 1s\r\nwait 2s\r\n');
    await writeFile(join(folder, 'assets/bg/forest.jpg'), '');
    const handler = createHandler(folder);
    server = createServer((request, response) => handler(request, response, () => response.writeHead(418).end()));
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${server.address().port}/__taller`;
});
afterAll(async () => { server.close(); await rm(folder, { recursive: true }); });

const open = (path, headers) => fetch(`${base}/scene?path=${encodeURIComponent(path)}`, { headers });
const save = (path, body, headers) =>
    fetch(`${base}/scene?path=${encodeURIComponent(path)}`, { method: 'PUT', body: JSON.stringify(body), headers });

it('lista el contenido del proyecto', async () => {
    expect(await (await fetch(`${base}/content`)).json())
        .toEqual({ scenes: ['cap01/a'], backgrounds: ['forest'], music: [], sounds: [] });
});

it('guarda conservando los saltos de línea del archivo', async () => {
    const { text, version } = await (await open('cap01/a')).json();
    expect(text).toBe('wait 1s\nwait 2s\n');
    expect((await save('cap01/a', { text: 'wait 3s\nwait 4s\n', version })).status).toBe(200);
    expect(await readFile(join(folder, 'scripts/cap01/a.dan'), 'utf8')).toBe('wait 3s\r\nwait 4s\r\n');
});

it('no pisa un archivo que cambió, ni uno que ya existe', async () => {
    const { version } = await (await open('cap01/a')).json();
    await writeFile(join(folder, 'scripts/cap01/a.dan'), 'otro programa');
    for (const known of [version, null]) {
        expect((await save('cap01/a', { text: 'mío', version: known })).status).toBe(409);
    }
    expect(await readFile(join(folder, 'scripts/cap01/a.dan'), 'utf8')).toBe('otro programa');
});

it('crea escenas en carpetas nuevas', async () => {
    expect((await save('cap09/nueva', { text: 'wait 1s', version: null })).status).toBe(200);
    expect(await readFile(join(folder, 'scripts/cap09/nueva.dan'), 'utf8')).toBe('wait 1s');
});

it.each(['../secreto', 'cap01/../../secreto', '..\\secreto', '/etc/x', 'C:/x', 'a.txt', '', 'a//b'])('rechaza la ruta «%s»', async (path) => {
    expect((await open(path)).status).toBe(400);
    expect((await save(path, { text: 'x', version: null })).status).toBe(400);
});

it('rechaza otros orígenes', async () => {
    expect((await open('cap01/a', { Origin: 'https://malo.example' })).status).toBe(403);
    expect((await save('cap01/x', { text: '', version: null }, { Origin: 'null' })).status).toBe(403);
});

it('deja pasar lo que no es suyo', async () => {
    expect((await fetch(base.replace('/__taller', '/otra'))).status).toBe(418);
});
