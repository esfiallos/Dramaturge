// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHandler } from '../dev/server/projectFiles.ts';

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
        .toEqual({ scenes: ['cap01/a'], backgrounds: ['forest'], music: [], sounds: [], videos: [], images: ['bg/forest.jpg'], puzzles: [], sprites: [], spriteFolders: [], voices: [], voiceUses: [], continued: [], flags: [], unlocks: [], moved: {} });
});

it('sabe a qué escenas se llega sin fundido', async () => {
    const file = join(folder, 'scripts/cap01/saltos.dan');
    await writeFile(file, 'if flag.a == true\n    goto cap01/b\nendif\n# goto cap01/x\ngoto cap01/c fade:black\ngoto cap01/d iris at miki\ngoto cap01/e # sigue');
    expect((await (await fetch(`${base}/content`)).json()).continued).toEqual(['cap01/b', 'cap01/e']);
    await writeFile(file, '');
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

const puzzle = (id, method, body) => fetch(`${base}/puzzle?path=${encodeURIComponent(id)}`, { method, body: JSON.stringify(body) });

it('guarda, lista, encuentra y borra acertijos', async () => {
    const { version } = await (await puzzle('P01', 'PUT', { text: '{"title":"Uno"}', version: null })).json();
    expect((await puzzle('P01', 'PUT', { text: '{}', version: null })).status).toBe(409);
    expect((await (await fetch(`${base}/content`)).json()).puzzles).toEqual([{ id: 'P01', title: 'Uno' }]);

    await writeFile(join(folder, 'scripts/cap01/usa.dan'), 'if flag.a == true\n  puzzle P01 pass:"a" fail:"b"\nendif');
    await writeFile(join(folder, 'scripts/cap01/otra.dan'), 'puzzle P011 pass:"a" fail:"b"');
    expect(await (await fetch(`${base}/puzzle-uses?path=P01`)).json()).toEqual({ scenes: ['cap01/usa'] });

    expect((await puzzle('P01', 'DELETE', { version: 'otra' })).status).toBe(409);
    expect((await puzzle('P01', 'DELETE', { version })).status).toBe(200);
    expect((await puzzle('P01', 'DELETE', { version: null })).status).toBe(404);
});

it('no guarda acertijos rotos ni fuera de su carpeta', async () => {
    expect((await puzzle('P02', 'PUT', { text: '{roto', version: null })).status).toBe(400);
    for (const id of ['../P02', 'a/b', 'a.json', '', 'a-b']) {
        expect((await puzzle(id, 'PUT', { text: '{}', version: null })).status).toBe(400);
        expect((await puzzle(id, 'DELETE', { version: null })).status).toBe(400);
    }
});

it('solo sube imágenes de verdad, y no pisa las que hay', async () => {
    const upload = (name, body) => fetch(`${base}/image?path=${encodeURIComponent(name)}`, { method: 'PUT', body });
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    expect(await (await upload('mapa.png', png)).json()).toEqual({ src: 'puzzles/mapa.png' });
    expect((await upload('mapa.png', png)).status).toBe(409);
    expect((await upload('falsa.png', '<script>')).status).toBe(400);
    expect((await upload('mapa.jpg', png)).status).toBe(400);
    for (const name of ['../a.png', 'a.svg', 'a.html', 'a b.png', 'a.png.exe']) expect((await upload(name, png)).status).toBe(400);
});

const at = (kind, path, options) => fetch(`${base}/${kind}?path=${encodeURIComponent(path)}`, options);
const content = async () => (await fetch(`${base}/content`)).json();

it('guarda los personajes en characters.json y rechaza listas rotas', async () => {
    const put = (list, version) => fetch(`${base}/characters`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    expect(await (await fetch(`${base}/characters`)).json()).toEqual({ text: '[]', version: null });
    const ana = { id: 'ana', name: 'Ana', poses: [] };
    expect((await put([ana], null)).status).toBe(200);
    expect(JSON.parse(await readFile(join(folder, 'characters.json'), 'utf8'))).toEqual([ana]);
    expect((await put([], null)).status).toBe(409);
    const { version } = await (await fetch(`${base}/characters`)).json();
    for (const bad of [{}, [{ id: 'a b', poses: [] }], [{ id: 'a' }], [ana, ana]]) expect((await put(bad, version)).status).toBe(400);
});

it('guarda los lugares en places.json y rechaza listas rotas', async () => {
    const put = (list, version) => fetch(`${base}/places`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    const faro = { id: 'faro', name: 'El faro' };
    expect(await (await fetch(`${base}/places`)).json()).toEqual({ text: '[]', version: null });
    const { version } = await (await put([faro], null)).json();
    expect(JSON.parse(await readFile(join(folder, 'places.json'), 'utf8'))).toEqual([faro]);
    for (const bad of [{}, [{ id: 'a b', name: 'x' }], [{ id: 'a' }], [faro, faro], [{ ...faro, backgrounds: 'forest' }], [{ ...faro, backgrounds: [1] }]]) expect((await put(bad, version)).status).toBe(400);
});

it('guarda los objetos, sube su imagen y dice dónde se usan', async () => {
    const put = (list, version) => fetch(`${base}/items`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    const farol = { id: 'farol', name: 'Farol' };
    const { version } = await (await put([farol], null)).json();
    expect(JSON.parse(await readFile(join(folder, 'items.json'), 'utf8'))).toEqual([farol]);
    for (const bad of [{}, [{ id: 'a b', name: 'x' }], [{ id: 'a' }], [farol, farol]]) expect((await put(bad, version)).status).toBe(400);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    expect(await (await at('item-image', 'farol.png', { method: 'PUT', body: png })).json()).toEqual({ src: 'items/farol.png' });
    expect((await at('item-image', '../farol.png', { method: 'PUT', body: png })).status).toBe(400);
    expect((await (await fetch(`${base}/content`)).json()).images).toContain('items/farol.png');

    await writeFile(join(folder, 'scripts/cap01/farol.dan'), 'set inventory.add farola\noption "Usarlo" if inventory.has farol');
    await writeFile(join(folder, 'scripts/cap01/farola.dan'), '# set inventory.add farol\nset inventory.add farola');
    await writeFile(join(folder, 'puzzles/F01.json'), '{"title":"x","required":true,"answer":{"type":"item","item":"vela","replies":[{"item":"farol","text":"No."}]}}');
    expect(await (await at('item-uses', 'farol')).json()).toEqual({ scenes: ['cap01/farol'], puzzles: ['F01'] });
    expect((await (await fetch(`${base}/content`)).json()).puzzles).toContainEqual({ id: 'F01', title: 'x', required: true });
    await Promise.all(['scripts/cap01/farol.dan', 'scripts/cap01/farola.dan', 'puzzles/F01.json'].map((name) => rm(join(folder, name))));
});

it('dice qué escenas presentan un lugar', async () => {
    await writeFile(join(folder, 'scripts/cap01/faro.dan'), 'narrate "Llegan."\n  card place faro 2s');
    await writeFile(join(folder, 'scripts/cap01/farola.dan'), '# card place faro\ncard place farola');
    expect(await (await at('place-uses', 'faro')).json()).toEqual({ scenes: ['cap01/faro'] });
    expect((await at('place-uses', '../x')).status).toBe(400);
    await Promise.all(['faro', 'farola'].map((name) => rm(join(folder, `scripts/cap01/${name}.dan`))));
});

it('dice dónde se usa un personaje, sin contar notas ni textos', async () => {
    await writeFile(join(folder, 'scripts/cap01/eva.dan'), '# eva sale\npawn eva\neva:seria "Hola."\nshow eva:feliz at left\nreveal eva.miedo');
    await writeFile(join(folder, 'scripts/cap01/no.dan'), '# eva\nnarrate "eva:triste se fue"\npawn evaristo');
    await writeFile(join(folder, 'puzzles/H01.json'), '{"title":"x","host":{"character":"eva"}}');
    expect(await (await at('character-uses', 'eva')).json())
        .toEqual({ scenes: [{ scene: 'cap01/eva', poses: ['seria', 'feliz'], facts: ['miedo'] }], puzzles: ['H01'] });
});

it('sube sprites a la carpeta del personaje sin repetir nombre en otro formato', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    expect((await at('sprite', 'ana/feliz.png', { method: 'PUT', body: png })).status).toBe(200);
    expect((await content()).sprites).toEqual(['ana/feliz']);
    expect((await at('sprite', 'ana/feliz.webp', { method: 'PUT', body: png })).status).toBe(409);
    expect((await at('sprite', 'ana/gala/feliz.png', { method: 'PUT', body: png })).status).toBe(200);
    for (const name of ['../a.png', 'a.png', 'a//c.png', 'a/../../c.png', 'ana/../../x.png']) expect((await at('sprite', name, { method: 'PUT', body: png })).status).toBe(400);
});

it('crea carpetas de sprites, y las lista aunque estén vacías', async () => {
    const create = async (path) => (await at('sprite-folder', path, { method: 'PUT' })).status;
    expect(await create('luis/uniforme')).toBe(200);
    expect((await content()).spriteFolders).toEqual(expect.arrayContaining(['luis', 'luis/uniforme']));
    expect(await create('Luis')).toBe(409);
    for (const path of ['', '..', '../fuera', 'luis/../../x', '/luis', 'luis/', 'dos palabras']) expect(await create(path)).toBe(400);
});

it('guarda, sustituye y borra voces, y sabe qué líneas las usan', async () => {
    const put = (name, body, headers) => at('voice', name, { method: 'PUT', body, headers });
    const mp3 = Buffer.from('ID3 toma uno'), webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1]);
    expect((await put('ANA_001.mp3', mp3)).status).toBe(200);
    expect((await put('ANA_001.webm', webm)).status).toBe(409);
    expect((await put('ANA_001.webm', mp3, { 'X-Replace': '1' })).status).toBe(400); // la buena sigue ahí
    expect((await content()).voices).toEqual(['ANA_001.mp3']);
    expect((await put('ANA_001.webm', webm, { 'X-Replace': '1' })).status).toBe(200);
    await writeFile(join(folder, 'scripts/cap01/voz.dan'), '# ana:x "no" [009]\nana:seria "Dos\nlíneas \\"así\\"." [001]\nana:seria "Sin voz."');
    const { voices, voiceUses } = await content();
    expect(voices).toEqual(['ANA_001.webm']);
    expect(voiceUses).toEqual([{ scene: 'cap01/voz', actor: 'ana', vo: '001' }]);
    for (const name of ['../x.mp3', 'a b.mp3', 'a.exe', '']) {
        expect((await put(name, mp3)).status).toBe(400);
        expect((await at('voice', name, { method: 'DELETE' })).status).toBe(400);
    }
    expect((await at('voice', 'ANA_001.webm', { method: 'DELETE' })).status).toBe(200);
    expect((await at('voice', 'ANA_001.webm', { method: 'DELETE' })).status).toBe(404);
});

it('lista las marcas de los guiones y guarda las portadas', async () => {
    const file = join(folder, 'scripts/cap01/marcas.dan');
    await writeFile(file, 'set flag.fin = bueno\n    set flag.n = 1.0\nset flag.fin = bueno\n# set flag.no = true\npuzzle P01 pass:"a" fail:"b"');
    const { flags } = await (await fetch(`${base}/content`)).json();
    // Otras pruebas dejan sus propias escenas en la carpeta.
    expect(flags.filter(({ key }) => ['fin', 'n', 'no', 'P01_result'].includes(key))).toEqual([
        { key: 'fin', value: 'bueno' }, { key: 'n', value: '1' }, { key: 'P01_result', value: 'true' }, { key: 'P01_result', value: 'false' },
    ]);
    await writeFile(file, '');

    const put = (list, version) => fetch(`${base}/titles`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    expect(await (await fetch(`${base}/titles`)).json()).toEqual({ text: '[]', version: null });
    expect((await put([{ id: 'a', name: 'A' }], null)).status).toBe(200);
    expect((await put([{ id: 'a', name: '' }], null)).status).toBe(400);
    expect(JSON.parse(await readFile(join(folder, 'title.json'), 'utf8'))).toEqual([{ id: 'a', name: 'A' }]);
});

it('da todos los guiones y acertijos para el mapa de ramas', async () => {
    const { scenes, puzzles } = await (await fetch(`${base}/scripts`)).json();
    expect(scenes.length).toBeGreaterThan(0);
    expect(scenes.every(({ scene, text }) => typeof scene === 'string' && typeof text === 'string')).toBe(true);
    expect(Array.isArray(puzzles)).toBe(true);
});

it('guarda los momentos de la historia', async () => {
    const put = (list) => fetch(`${base}/story`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version: null }) });
    expect(await (await fetch(`${base}/story`)).json()).toEqual({ text: '[]', version: null });
    expect((await put([{ id: 'a' }])).status).toBe(400);
    expect((await put([{ id: 'a', title: 'A' }])).status).toBe(200);
});

it('guarda los finales y rechaza reglas que el motor no entiende', async () => {
    const put = (list) => fetch(`${base}/endings`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version: null }) });
    for (const bad of [[{ id: 'a' }], [{ id: 'a', name: 'A', when: {} }], [{ id: 'a', name: 'A', when: [{ type: 'GOTO' }] }]]) expect((await put(bad)).status).toBe(400);
    expect((await put([{ id: 'a', name: 'A', when: [{ type: 'IF_SCORE', op: '>=', value: '5' }] }])).status).toBe(200);
});

it('guarda la galería, sube ilustraciones y dice qué escena desbloquea cada una', async () => {
    const put = (list, version) => fetch(`${base}/gallery`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    expect(await (await fetch(`${base}/gallery`)).json()).toEqual({ text: '[]', version: null });
    const { version } = await (await put([{ id: 'final', title: 'El final' }], null)).json();
    for (const bad of [{}, [{ id: 'a b', title: 'x' }], [{ id: 'a' }]]) expect((await put(bad, version)).status).toBe(400);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
    expect(await (await at('cg', 'final.png', { method: 'PUT', body: png })).json()).toEqual({ src: 'cg/final.png' });
    expect((await at('cg', 'final.webp', { method: 'PUT', body: png })).status).toBe(409);
    expect((await at('cg', '../final.png', { method: 'PUT', body: png })).status).toBe(400);

    await writeFile(join(folder, 'scripts/cap01/cg.dan'), '# unlock no\nunlock final\nif flag.a == 1\n  unlock final title:"Fin"\nendif');
    const { images, unlocks } = await content();
    expect(images).toContain('cg/final.png');
    expect(unlocks).toEqual([{ scene: 'cap01/cg', cg: 'final' }]);
});

it('borra una escena solo si nadie la cambió', async () => {
    const { version } = await (await save('cap08/fuera', { text: 'wait 1s', version: null })).json();
    const drop = (path, known) => at('scene', path, { method: 'DELETE', body: JSON.stringify({ version: known }) });
    expect((await drop('cap08/fuera', 'otra')).status).toBe(409);
    expect((await drop('../secreto', null)).status).toBe(400);
    expect((await drop('cap08/fuera', version)).status).toBe(200);
    expect((await drop('cap08/fuera', null)).status).toBe(404);
});

it('guarda el nombre, el orden y el estado de las escenas', async () => {
    const put = (list, version = null) => fetch(`${base}/scenes`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(list), version }) });
    expect(await (await fetch(`${base}/scenes`)).json()).toEqual({ text: '[]', version: null });
    for (const bad of [{}, [{ scene: '../a' }], [{ scene: 'a', status: 'x' }], [{ scene: 'a', title: 1 }], [{ scene: 'a' }, { scene: 'a' }]]) expect((await put(bad)).status).toBe(400);
    expect((await put([{ scene: 'cap01/a', title: 'El bosque', status: 'ready' }])).status).toBe(200);
});

it('renombra una escena en todo lo que la usa y recuerda su nombre antiguo', async () => {
    const root = await mkdtemp(join(tmpdir(), 'taller-'));
    const files = { 'public/scripts/cap01/a.dan': 'wait 1s\r\ngoto cap01/a', 'public/scripts/cap01/b.dan': 'narrate "cap01/a"\ngoto cap01/a',
        'public/title.json': '[{"id":"t","name":"T","when":{"scene":"cap01/a"}},{"id":"u","name":"U"}]', 'public/story.json': '[{"id":"s","title":"S","when":{"scene":"cap01/a"}}]',
        'public/endings.json': '[{"id":"e","name":"E","scene":"cap01/a"}]', 'public/scenes.json': '[{"scene":"cap01/b"},{"scene":"cap01/a","title":"A"}]',
        'src/novel.ts': "x = { startScene: 'cap01/a' }" };
    for (const [name, text] of Object.entries(files)) {
        await mkdir(join(root, name, '..'), { recursive: true });
        await writeFile(join(root, name), text);
    }
    const handler = createHandler(join(root, 'public'));
    const own = createServer((request, response) => handler(request, response, () => response.end()));
    await new Promise((done) => own.listen(0, '127.0.0.1', done));
    const call = (path, method, body) => fetch(`http://127.0.0.1:${own.address().port}/__taller${path}`, { method, body: body && JSON.stringify(body) });
    const rename = async (from, to, version) => call(`/scene-name?path=${from}`, 'PUT', { to, version: version ?? (await (await call(`/scene?path=${from}`)).json()).version });
    const text = (name) => readFile(join(root, name), 'utf8');
    try {
        for (const bad of ['../x', 'cap 1/x', 'cap-1/x', '', 'CAP01/B']) expect((await rename('cap01/a', bad)).status).toBe(400);
        expect((await rename('cap01/a', 'cap02/z', 'otra')).status).toBe(409);
        expect(await text('public/scripts/cap01/a.dan')).toBe(files['public/scripts/cap01/a.dan']);

        expect((await rename('cap01/a', 'cap02/z')).status).toBe(200);
        expect(await text('public/scripts/cap02/z.dan')).toBe('wait 1s\r\ngoto cap02/z');
        expect(await text('public/scripts/cap01/b.dan')).toBe('narrate "cap01/a"\ngoto cap02/z');
        expect((await (await call('/content')).json())).toMatchObject({ scenes: ['cap01/b', 'cap02/z'], moved: { 'cap01/a': 'cap02/z' } });
        for (const name of ['title', 'story', 'endings', 'scenes']) {
            const saved = await text(`public/${name}.json`);
            expect(saved).toContain('"cap02/z"');
            expect(saved).not.toContain('cap01/a');
        }
        expect(await text('src/novel.ts')).toBe("x = { startScene: 'cap02/z' }");

        // El nombre antiguo es de las partidas guardadas: otra escena no puede quedárselo, pero sí volver.
        expect((await call('/scene?path=cap01/a', 'PUT', { text: '', version: null })).status).toBe(400);
        expect((await rename('cap01/b', 'cap01/a')).status).toBe(400);
        expect((await rename('cap02/z', 'cap01/a')).status).toBe(200);
        expect(JSON.parse(await text('public/moved.json'))).toEqual({ 'cap02/z': 'cap01/a' });
    } finally {
        own.close();
        await rm(root, { recursive: true });
    }
}, 20_000); // muchos archivos: con el disco ocupado tarda

it('guarda los idiomas y sus traducciones, y nada fuera de su carpeta', async () => {
    const put = (path, data) => fetch(`${base}/${path}`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(data), version: null }) });
    const source = { id: 'es', name: 'Español' };
    expect(await (await fetch(`${base}/languages`)).json()).toEqual({ text: 'null', version: null });
    expect((await put('languages', { source, languages: [source] })).status).toBe(400);
    expect((await put('languages', { source, languages: [{ id: 'pt-BR', name: 'Português' }] })).status).toBe(200);
    expect(await (await fetch(`${base}/lang?path=en`)).json()).toEqual({ text: '{}', version: null });
    expect((await put('lang?path=en', { Hola: 3 })).status).toBe(400);
    expect((await put(`lang?path=${encodeURIComponent('../title')}`, {})).status).toBe(400);
    expect((await put('lang?path=en', { Hola: 'Hi' })).status).toBe(200);
    expect(JSON.parse(await readFile(join(folder, 'lang/en.json'), 'utf8'))).toEqual({ Hola: 'Hi' });
});

it('guarda la interfaz, y renombrar una escena llega a sus paneles', async () => {
    const put = (data) => fetch(`${base}/interface`, { method: 'PUT', body: JSON.stringify({ text: JSON.stringify(data), version: null }) });
    expect(await (await fetch(`${base}/interface`)).json()).toEqual({ text: '{}', version: null });
    for (const wrong of [[], { css: 3 }, { menus: { title: [{}] } }, { panels: [{ id: 'a', title: 'A' }] }, { panels: [{ id: '../a', title: 'A', blocks: [] }] }]) {
        expect((await put(wrong)).status).toBe(400);
    }
    await writeFile(join(folder, 'scripts/cap01/pista.dan'), 'wait 1s');
    const when = { scene: 'cap01/pista' };
    expect((await put({ css: 'a{}', panels: [{ id: 'a', title: 'A', when, blocks: [{ type: 'text', text: 'x', when }] }] })).status).toBe(200);
    const { version } = await (await open('cap01/pista')).json();
    const renamed = await fetch(`${base}/scene-name?path=cap01/pista`, { method: 'PUT', body: JSON.stringify({ to: 'cap01/huella', version }) });
    expect(renamed.status).toBe(200);
    const saved = JSON.parse(await readFile(join(folder, 'interface.json'), 'utf8'));
    expect(saved).toMatchObject({ css: 'a{}', panels: [{ when: { scene: 'cap01/huella' }, blocks: [{ when: { scene: 'cap01/huella' } }] }] });
});
