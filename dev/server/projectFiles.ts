// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// dev/server/projectFiles.ts — plugin de Vite, solo en `npm run dev`:
// el editor lista, abre y guarda escenas en public/scripts/, acertijos en public/puzzles/
// guarda los personajes, los lugares, los objetos, las portadas, la galería, el tapiz y los finales en public/characters.json, places.json, items.json, title.json, gallery.json, story.json y endings.json, los datos de las escenas en scenes.json y sus nombres antiguos en moved.json, y sube imágenes y voces a public/assets/.

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { addMove, FOLDER, renameInScript } from '../scenes/rules.ts';

export const API = '/__taller';
const MAX_BYTES = 2_000_000;
const MAX_IMAGE_BYTES = 8_000_000;
const MAX_SPRITE_BYTES = 25_000_000;
const MAX_VOICE_BYTES = 50_000_000;

/** Carpetas y archivo con letras, números, `_` y `-`. Sin puntos: no hay forma de subir de carpeta. */
const SCENE_PATH = /^[\w-]+(?:\/[\w-]+)*$/;

const PUZZLE_ID = /^\w+$/;
/** `en`, `pt-BR`. */
const LANGUAGE = /^[a-z]{2,3}(?:-\w{2,8})?$/;
const IMAGE_NAME = /^[\w-]+\.(png|jpg|jpeg|webp)$/;
/** `unlock cg_01` o `cg show cg_01`: la ilustración que consigue el jugador. */
const UNLOCK = /^[ \t]*(?:unlock|cg\s+show)\s+(\w+)/gm;

const SPRITE_NAME = /^(?:[\w-]+\/)+[\w-]+\.(png|jpg|jpeg|webp)$/;
const VOICE_NAME = /^(\w+)\.(mp3|ogg|wav|webm|m4a)$/;
const IMAGES = ['.webp', '.png', '.jpg', '.jpeg'];
const VIDEO = ['.webm', '.mp4'];
const AUDIO = ['.mp3', '.ogg', '.wav', '.webm', '.m4a'];

/** ¿El contenido es de verdad la imagen que dice el nombre? */
function isImage(bytes, extension) {
    if (extension === 'png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (extension === 'webp') return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Lo mismo con el sonido. */
function isAudio(bytes, extension) {
    const text = (from, to) => bytes.toString('latin1', from, to);
    switch (extension) {
        case 'wav':  return text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE';
        case 'ogg':  return text(0, 4) === 'OggS';
        case 'webm': return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
        case 'm4a':  return text(4, 8) === 'ftyp';
        default:     return text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    }
}

/** `goto` sin transición: la escena siguiente conserva lo que hay en pantalla. */
const PLAIN_GOTO = /^[ \t]*goto[ \t]+([\w/]+)[ \t]*(?=[\r\n#]|$)/gm;
/** `actor:pose "texto" [voz]`, también con el texto en varias líneas. */
const VOICED_LINE = /^[ \t]*(\w+):\w+\s+"(?:[^"\\]|\\.)*"[ \t]*\[(\w+)\]/gm;

/** Lo que pone una marca: `set flag.x = 1`, o un acertijo, que deja `<ID>_result`. */
const SET_FLAG = /^[ \t]*set\s+flag\.(\w+)\s*=\s*(\d+(?:\.\d+)?|\w+)/gm;
const USED_PUZZLE = /^[ \t]*puzzle\s+(\w+)/gm;

/** Marcas de las escenas, sin repetir. El valor, como lo guarda la partida: `1.0` es `1`. */
function flagsIn(texts) {
    const found = new Map();
    const add = (key, value) => found.set(`${key}=${value}`, { key, value });
    for (const text of texts) {
        for (const [, key, value] of text.matchAll(SET_FLAG)) add(key, Number.isNaN(Number(value)) ? value : String(Number(value)));
        for (const [, id] of text.matchAll(USED_PUZZLE)) for (const value of ['true', 'false']) add(`${id}_result`, value);
    }
    return [...found.values()];
}

class RequestError extends Error {
    constructor(status, message, data = {}) {
        super(message);
        this.status = status;
        this.data = data;
    }
}

const versionOf = (text) => createHash('sha1').update(text).digest('hex');
const isMissing = (error) => error.code === 'ENOENT' || error.code === 'ENOTDIR';

/** Archivos de una carpeta con esas extensiones, con `/` y, salvo que se pida, sin extensión. */
async function list(folder, extensions, keepExtension = false) {
    const names = await readdir(folder, { recursive: true }).catch(() => []);
    const found = names
        .map((name) => name.split(sep).join('/'))
        .filter((name) => extensions.some((extension) => name.toLowerCase().endsWith(extension)))
        .map((name) => (keepExtension ? name : name.replace(/\.\w+$/, '')));
    return [...new Set(found)].sort();
}

/** Carpetas dentro de otra, a cualquier profundidad y aunque estén vacías. */
async function listFolders(root) {
    const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
    return entries.filter((entry) => entry.isDirectory())
        .map(({ parentPath, name }) => relative(root, join(parentPath, name)).split(sep).join('/')).sort();
}

async function readBytes(request, limit, tooBig) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) throw new RequestError(413, tooBig);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function readBody(request) {
    const bytes = await readBytes(request, MAX_BYTES, 'El archivo es demasiado grande.');
    try {
        return JSON.parse(bytes.toString('utf8'));
    } catch {
        throw new RequestError(400, 'Petición mal formada.');
    }
}

/** Solo el propio editor: una web abierta en otra pestaña no puede leer ni escribir. */
function assertSameOrigin({ headers }) {
    const { origin, host } = headers;
    const site = headers['sec-fetch-site'];
    const foreign = (origin && URL.parse(origin)?.host !== host) || (site && site !== 'same-origin');
    if (foreign) throw new RequestError(403, 'Petición de otro origen.');
}

export function createHandler(publicDir) {
    const scripts = resolve(publicDir, 'scripts');
    const puzzles = resolve(publicDir, 'puzzles');
    const images  = resolve(publicDir, 'assets/puzzles');
    const sprites = resolve(publicDir, 'assets/sprites');
    const cgs     = resolve(publicDir, 'assets/cg');
    const voices  = resolve(publicDir, 'assets/audio/voice');
    const characters = resolve(publicDir, 'characters.json');
    const places     = resolve(publicDir, 'places.json');
    const items      = resolve(publicDir, 'items.json');
    const itemImages = resolve(publicDir, 'assets/items');
    const titles     = resolve(publicDir, 'title.json');
    const gallery    = resolve(publicDir, 'gallery.json');
    const story      = resolve(publicDir, 'story.json');
    const endings    = resolve(publicDir, 'endings.json');
    const sceneInfo  = resolve(publicDir, 'scenes.json');
    const languages  = resolve(publicDir, 'languages.json');
    const langs      = resolve(publicDir, 'lang');
    const interfaceFile = resolve(publicDir, 'interface.json');
    const uiImages   = resolve(publicDir, 'assets/ui');
    const movedFile  = resolve(publicDir, 'moved.json');
    const novel      = resolve(publicDir, '../src/novel.ts');

    /** Ruta del archivo, o error si un enlace simbólico lo saca de su carpeta. */
    async function inside(root, name) {
        const file = join(root, name);
        const realRoot = await realpath(root).catch(() => root);
        for (let candidate = file; candidate.length > root.length; candidate = dirname(candidate)) {
            const real = await realpath(candidate).catch(() => null);
            if (real && real !== realRoot && !real.startsWith(realRoot + sep)) throw new RequestError(400, 'Ruta fuera de su carpeta.');
        }
        return file;
    }

    const sceneFile = (path) => {
        if (!SCENE_PATH.test(path ?? '')) {
            throw new RequestError(400, 'Nombre no válido: usa letras, números, guiones y / para las carpetas.');
        }
        return inside(scripts, `${path}.dan`);
    };
    const puzzleFile = (id) => {
        if (!PUZZLE_ID.test(id ?? '')) throw new RequestError(400, 'ID no válido: usa letras sin tilde, números y _.');
        return inside(puzzles, `${id}.json`);
    };

    const read = (file) => readFile(file, 'utf8').catch((error) => {
        if (isMissing(error)) return null;
        throw error;
    });

    async function open(file, name) {
        const text = await read(file);
        if (text === null) throw new RequestError(404, `No existe ${name}`);
        return { text: text.replace(/\r\n/g, '\n'), version: versionOf(text) };
    }

    /** `version`: la que se abrió; null para un archivo nuevo. */
    async function assertUnchanged(file, version) {
        const current = await read(file);
        const currentVersion = current === null ? null : versionOf(current);
        if (currentVersion !== (version ?? null)) {
            throw new RequestError(409, 'El archivo cambió en el disco.', { version: currentVersion });
        }
        return current;
    }

    async function save(file, request, check = () => {}) {
        const { text, version } = await readBody(request);
        if (typeof text !== 'string') throw new RequestError(400, 'Falta el contenido.');
        check(text);
        const current = await assertUnchanged(file, version);
        const usesCrlf = current?.includes('\r\n');
        const normalized = text.replace(/\r\n/g, '\n');
        const output = usesCrlf ? normalized.replace(/\n/g, '\r\n') : normalized;
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, output, 'utf8');
        return { version: versionOf(output) };
    }

    const assertJson = (text) => {
        try { JSON.parse(text); } catch { throw new RequestError(400, 'El acertijo no es un JSON válido.'); }
    };

    const parse = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
    const isMap = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
    /** `{ source: { id, name }, languages: [{ id, name }] }`. */
    const assertLanguages = (text) => {
        const file = parse(text);
        const all = isMap(file) && Array.isArray(file.languages) ? [file.source, ...file.languages] : [null];
        const valid = all.every((item) => LANGUAGE.test(item?.id ?? '') && typeof item.name === 'string' && item.name !== '');
        if (!valid || new Set(all.map(({ id }) => id)).size < all.length) throw new RequestError(400, 'La lista de idiomas no es válida.');
    };
    /** Cada texto con su traducción. */
    const assertTexts = (text) => {
        const file = parse(text);
        if (!isMap(file) || Object.values(file).some((value) => typeof value !== 'string')) throw new RequestError(400, 'Las traducciones no son válidas.');
    };
    /** `public/interface.json`: menús con botones, paneles con ID propio y CSS. El aspecto lo comprueba la página. */
    const assertInterface = (text) => {
        const file = parse(text);
        const valid = isMap(file) && ['string', 'undefined'].includes(typeof file.css) && isMap(file.theme ?? {})
            && Object.values(file.menus ?? {}).every((items) => Array.isArray(items) && items.every((item) => typeof item?.id === 'string'))
            && Array.isArray(file.panels ?? []);
        if (!valid) throw new RequestError(400, 'La interfaz no es válida.');
        assertList('paneles', ({ title, blocks }) => typeof title === 'string' && title !== '' && Array.isArray(blocks))(JSON.stringify(file.panels ?? []));
    };
    const langFile = (id) => {
        if (!LANGUAGE.test(id ?? '')) throw new RequestError(400, 'Idioma no válido.');
        return inside(langs, `${id}.json`);
    };

    /** Lista de elementos con ID propio. */
    const assertList = (what, isValid) => (text) => {
        let list;
        try { list = JSON.parse(text); } catch { /* se avisa abajo */ }
        const valid = Array.isArray(list) && list.every((item) => PUZZLE_ID.test(item?.id ?? '') && isValid(item));
        if (!valid) throw new RequestError(400, `La lista de ${what} no es válida.`);
        if (new Set(list.map(({ id }) => id)).size < list.length) throw new RequestError(400, `Hay dos ${what} con el mismo ID.`);
    };
    /** Nombre, orden y estado de las escenas: el ID es su ruta. */
    const assertScenes = (text) => {
        let scenes;
        try { scenes = JSON.parse(text); } catch { /* se avisa abajo */ }
        const valid = Array.isArray(scenes) && scenes.every((info) => SCENE_PATH.test(info?.scene ?? '')
            && ['string', 'undefined'].includes(typeof info.title) && [undefined, 'draft', 'review', 'ready'].includes(info.status));
        if (!valid || new Set(scenes.map(({ scene }) => scene)).size < scenes.length) throw new RequestError(400, 'La lista de escenas no es válida.');
    };
    const openList = async (file, empty = '[]') => {
        const text = await read(file);
        return { text: text ?? empty, version: text === null ? null : versionOf(text) };
    };

    /** Escenas que cambiaron de nombre: de la ruta antigua a la de ahora. */
    const readMoved = async () => JSON.parse(await read(movedFile) ?? '{}');
    const writeJson = (file, data) => writeFile(file, `${JSON.stringify(data, null, 4)}\n`, 'utf8');

    /** Cambia el nombre de una escena en todo lo que la usa. Lo viejo se borra lo último: si algo falla, no se pierde nada. */
    async function renameScene(from, to, version) {
        const source = await sceneFile(from);
        if (!FOLDER.test(to ?? '')) throw new RequestError(400, 'Nombre no válido: usa letras sin tilde, números, _ y / para las carpetas.');
        const text = await assertUnchanged(source, version);
        if (text === null) throw new RequestError(404, `No existe ${from}.dan`);
        // Windows no distingue mayúsculas.
        if ((await list(scripts, ['.dan'])).some((scene) => scene.toLowerCase() === to.toLowerCase())) throw new RequestError(400, `Ya existe la escena ${to}.`);
        const moved = await readMoved();
        if (Object.hasOwn(moved, to) && moved[to] !== from) throw new RequestError(400, reserved(to, moved));

        const target = await sceneFile(to);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, renameInScript(text, from, to), { encoding: 'utf8', flag: 'wx' });
        await writeJson(movedFile, addMove(moved, from, to));
        for (const { scene, text: other } of await sceneTexts()) {
            if (scene === from || scene === to) continue;
            const next = renameInScript(other, from, to);
            if (next !== other) await writeFile(join(scripts, `${scene}.dan`), next, 'utf8');
        }
        const swap = (scene) => (scene === from ? to : scene);
        const edits = [
            [titles, (item) => item.when?.scene === from && { ...item, when: { ...item.when, scene: to } }],
            [story, (item) => item.when?.scene === from && { ...item, when: { ...item.when, scene: to } }],
            [endings, (item) => item.scene === from && { ...item, scene: swap(item.scene) }],
            [sceneInfo, (item) => item.scene === from && { ...item, scene: swap(item.scene) }],
        ];
        for (const [file, edit] of edits) {
            const items = JSON.parse(await read(file) ?? '[]');
            if (items.some(edit)) await writeJson(file, items.map((item) => edit(item) || item));
        }
        const ui = await read(interfaceFile);
        if (ui) {
            const move = (item) => (item.when?.scene === from ? { ...item, when: { ...item.when, scene: to } } : item);
            const { panels, ...rest } = JSON.parse(ui);
            if (panels) await writeJson(interfaceFile, { ...rest, panels: panels.map((panel) => ({ ...move(panel), blocks: panel.blocks.map(move) })) });
        }
        await unlink(source);
        const code = await read(novel);
        const start = code?.replace(new RegExp(`(startScene:\\s*['"])${from}(?=['"])`), `$1${to}`);
        if (code !== null && start !== code) await writeFile(novel, start, 'utf8');
    }
    const reserved = (path, moved) => `${path} fue el nombre de ${moved[path]}, y las partidas guardadas lo recuerdan. Elige otro.`;

    async function sceneTexts() {
        const names = await list(scripts, ['.dan']);
        return Promise.all(names.map(async (scene) => ({ scene, text: await read(join(scripts, `${scene}.dan`)) ?? '' })));
    }

    const voiceName = (name) => {
        const match = VOICE_NAME.exec(name ?? '');
        if (!match) throw new RequestError(400, 'Audio no válido: MP3, OGG, WAV, WebM o M4A, con letras sin tilde, números y _ en el nombre.');
        return { base: match[1], extension: match[2] };
    };
    /** Grabaciones con ese nombre, en cualquier formato. */
    const takesOf = async (base) => (await list(voices, AUDIO, true)).filter((name) => name.replace(/\.\w+$/, '') === base);

    /** Guarda una imagen nueva. Sin mirar el formato: el motor no distingue feliz.png de feliz.webp. */
    async function addImage(root, name, valid, request) {
        const extension = valid.exec(name ?? '')?.[1];
        if (!extension) throw new RequestError(400, 'Imagen no válida: PNG, JPG o WebP, con letras, números y guiones en el nombre.');
        const path = name.replace(/\.\w+$/, '');
        if ((await list(root, IMAGES)).includes(path)) throw new RequestError(409, `Ya hay una imagen llamada ${path}.`);
        const file = await inside(root, name);
        const bytes = await readBytes(request, MAX_SPRITE_BYTES, 'La imagen pesa demasiado: como mucho 25 MB.');
        if (!isImage(bytes, extension)) throw new RequestError(400, 'El archivo no es una imagen PNG, JPG o WebP.');
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, bytes, { flag: 'wx' });
    }

    const routes = {
        'GET /content': async () => ({
            continued:   [...new Set((await sceneTexts()).flatMap(({ text }) => [...text.matchAll(PLAIN_GOTO)].map(([, target]) => target)))],
            scenes:      await list(scripts, ['.dan']),
            backgrounds: await list(join(publicDir, 'assets/bg'), IMAGES),
            music:       await list(join(publicDir, 'assets/audio/bgm'), AUDIO),
            sounds:      await list(join(publicDir, 'assets/audio/se'), AUDIO),
            videos:      await list(join(publicDir, 'assets/video'), VIDEO),
            // Las que puede mostrar un acertijo o la interfaz, desde public/assets/.
            images:      (await Promise.all(['puzzles', 'items', 'bg', 'cg', 'ui'].map(async (folder) =>
                (await list(join(publicDir, 'assets', folder), IMAGES, true)).map((name) => `${folder}/${name}`)))).flat(),
            sprites:     await list(sprites, IMAGES),
            spriteFolders: await listFolders(sprites),
            voices:      await list(voices, AUDIO, true),
            /** Qué voz nombra cada diálogo de cada escena. */
            voiceUses:   (await sceneTexts()).flatMap(({ scene, text }) =>
                [...text.matchAll(VOICED_LINE)].map(([, actor, vo]) => ({ scene, actor, vo }))),
            /** Qué ilustración enseña o desbloquea cada escena. */
            unlocks:     (await sceneTexts()).flatMap(({ scene, text }) =>
                [...new Set([...text.matchAll(UNLOCK)].map(([, cg]) => cg))].map((cg) => ({ scene, cg }))),
            moved:       await readMoved(),
            flags:       flagsIn((await sceneTexts()).map(({ text }) => text)),
            puzzles:     await Promise.all((await list(puzzles, ['.json'])).filter((id) => PUZZLE_ID.test(id)).map(async (id) => {
                try {
                    const { title, required } = JSON.parse(await read(join(puzzles, `${id}.json`)));
                    return { id, title: String(title ?? ''), ...(required === true && { required }) };
                } catch { return { id, title: '' }; }
            })),
        }),

        /** Todos los guiones y acertijos, para el mapa de ramas. */
        'GET /scripts': async () => ({
            scenes:  await sceneTexts(),
            puzzles: await Promise.all((await list(puzzles, ['.json'])).map(async (id) => ({ id, text: await read(join(puzzles, `${id}.json`)) ?? '' }))),
        }),

        'GET /scene': async (path) => open(await sceneFile(path), `${path}.dan`),
        'PUT /scene': async (path, request) => {
            const file = await sceneFile(path);
            const moved = await readMoved();
            if (Object.hasOwn(moved, path) && await read(file) === null) throw new RequestError(400, reserved(path, moved));
            return save(file, request);
        },
        'PUT /scene-name': async (path, request) => {
            const { to, version } = await readBody(request);
            await renameScene(path, to, version);
            return {};
        },
        /** Solo el guion. Quién la usaba lo comprueba el taller antes de pedirlo. */
        'DELETE /scene': async (path, request) => {
            const file = await sceneFile(path);
            if (await assertUnchanged(file, (await readBody(request)).version) === null) throw new RequestError(404, `No existe ${path}.dan`);
            await unlink(file);
            // Nadie sigue ya a una escena que no está: sus nombres antiguos quedan libres.
            const moved = await readMoved();
            const kept = Object.entries(moved).filter(([, now]) => now !== path);
            if (kept.length < Object.keys(moved).length) await writeJson(movedFile, Object.fromEntries(kept));
            return {};
        },
        'GET /scenes': () => openList(sceneInfo),
        'PUT /scenes': async (_path, request) => save(sceneInfo, request, assertScenes),

        'GET /puzzle': async (id) => open(await puzzleFile(id), `el acertijo ${id}`),
        'PUT /puzzle': async (id, request) => save(await puzzleFile(id), request, assertJson),
        'DELETE /puzzle': async (id, request) => {
            const file = await puzzleFile(id);
            if (await assertUnchanged(file, (await readBody(request)).version) === null) throw new RequestError(404, `No existe el acertijo ${id}`);
            await unlink(file);
            return {};
        },
        /** Escenas que nombran el acertijo. */
        'GET /puzzle-uses': async (id) => {
            await puzzleFile(id);
            const uses = [];
            for (const scene of await list(scripts, ['.dan'])) {
                if (new RegExp(`^\\s*puzzle\\s+${id}\\s`, 'm').test(await read(join(scripts, `${scene}.dan`)) ?? '')) uses.push(scene);
            }
            return { scenes: uses };
        },

        'GET /characters': () => openList(characters),
        'PUT /characters': async (_path, request) => save(characters, request, assertList('personajes', ({ poses }) => Array.isArray(poses))),
        'GET /places': () => openList(places),
        'PUT /places': async (_path, request) => save(places, request, assertList('lugares', ({ name, backgrounds = [] }) =>
            typeof name === 'string' && name !== '' && Array.isArray(backgrounds) && backgrounds.every((background) => typeof background === 'string'))),
        'GET /items': () => openList(items),
        'PUT /items': async (_path, request) => save(items, request, assertList('objetos', ({ name }) => typeof name === 'string' && name !== '')),
        /** Escenas y acertijos que nombran el objeto. */
        'GET /item-uses': async (id) => {
            if (!PUZZLE_ID.test(id ?? '')) throw new RequestError(400, 'ID no válido.');
            const used = new RegExp(`\\binventory\\.(?:add|remove|has)\\s+${id}(?!\\w)`);
            const named = [];
            for (const puzzle of await list(puzzles, ['.json'])) {
                try {
                    const { answer } = JSON.parse(await read(join(puzzles, `${puzzle}.json`)));
                    if (answer?.type === 'item' && [answer, ...(answer.replies ?? [])].some(({ item }) => item === id)) named.push(puzzle);
                } catch { /* roto: lo avisa su editor */ }
            }
            return { scenes: (await sceneTexts()).filter(({ text }) => used.test(text.replace(/^\s*#.*$/gm, ''))).map(({ scene }) => scene), puzzles: named };
        },
        'PUT /item-image': async (name, request) => {
            await addImage(itemImages, name, IMAGE_NAME, request);
            return { src: `items/${name}` };
        },
        'GET /titles': () => openList(titles),
        'PUT /titles': async (_path, request) => save(titles, request, assertList('portadas', ({ name }) => typeof name === 'string' && name !== '')),
        'GET /gallery': () => openList(gallery),
        'PUT /gallery': async (_path, request) => save(gallery, request, assertList('ilustraciones', ({ title }) => typeof title === 'string' && title !== '')),
        'GET /story': () => openList(story),
        'PUT /story': async (_path, request) => save(story, request, assertList('momentos', ({ title }) => typeof title === 'string' && title !== '')),
        'GET /endings': () => openList(endings),
        'PUT /endings': async (_path, request) => save(endings, request, assertList('finales', ({ name, when = [] }) =>
            typeof name === 'string' && name !== '' && Array.isArray(when) && when.every((rule) => /^IF_(FLAG|SCORE|INVENTORY)$/.test(rule?.type)))),
        'GET /interface': () => openList(interfaceFile, '{}'),
        'PUT /interface': async (_path, request) => save(interfaceFile, request, assertInterface),
        'GET /languages': () => openList(languages, 'null'),
        'PUT /languages': async (_path, request) => save(languages, request, assertLanguages),
        'GET /lang': async (id) => openList(await langFile(id), '{}'),
        'PUT /lang': async (id, request) => save(await langFile(id), request, assertTexts),
        /** Escenas que presentan el lugar. */
        'GET /place-uses': async (id) => {
            if (!PUZZLE_ID.test(id ?? '')) throw new RequestError(400, 'ID no válido.');
            const names = new RegExp(`^\\s*card\\s+place\\s+${id}(?!\\w)`, 'm');
            return { scenes: (await sceneTexts()).filter(({ text }) => names.test(text)).map(({ scene }) => scene) };
        },
        /** Escenas y acertijos que nombran al personaje, y con qué poses. */
        'GET /character-uses': async (id) => {
            if (!PUZZLE_ID.test(id ?? '')) throw new RequestError(400, 'ID no válido.');
            const scenes = [];
            for (const { scene, text } of await sceneTexts()) {
                const code = text.replace(/^\s*#.*$/gm, '').replace(/"(?:[^"\\]|\\.)*"/g, '""');
                if (!new RegExp(`\\b${id}\\b`).test(code)) continue;
                const named = (pattern) => [...new Set([...code.matchAll(new RegExp(pattern, 'gm'))].map(([, name]) => name))];
                scenes.push({ scene, poses: named(`\\b${id}:(\\w+)`), facts: named(`^\\s*reveal\\s+${id}\\.(\\w+)`) });
            }
            const hosted = [];
            for (const puzzle of await list(puzzles, ['.json'])) {
                try { if (JSON.parse(await read(join(puzzles, `${puzzle}.json`))).host?.character === id) hosted.push(puzzle); } catch { /* roto: lo avisa su editor */ }
            }
            return { scenes, puzzles: hosted };
        },

        'PUT /sprite-folder': async (path) => {
            if (!SCENE_PATH.test(path ?? '')) throw new RequestError(400, 'Carpeta no válida: usa letras sin tilde, números, guiones y / para las subcarpetas.');
            const same = (name) => name.toLowerCase() === path.toLowerCase(); // Windows no distingue mayúsculas
            if ((await listFolders(sprites)).some(same)) throw new RequestError(409, `Ya existe la carpeta ${path}.`);
            await mkdir(await inside(sprites, path), { recursive: true });
            return {};
        },
        'PUT /sprite': async (name, request) => {
            await addImage(sprites, name, SPRITE_NAME, request);
            return {};
        },
        'PUT /cg': async (name, request) => {
            await addImage(cgs, name, IMAGE_NAME, request);
            return { src: `cg/${name}` };
        },
        'PUT /ui-image': async (name, request) => {
            await addImage(uiImages, name, IMAGE_NAME, request);
            return { src: `ui/${name}` };
        },

        /** Guarda una grabación. Con `X-Replace: 1` sustituye a la que hubiera, en cualquier formato. */
        'PUT /voice': async (name, request) => {
            const { base, extension } = voiceName(name);
            const file = await inside(voices, name);
            const old = await takesOf(base);
            if (old.length && request.headers['x-replace'] !== '1') throw new RequestError(409, `Ya hay una grabación ${old[0]}.`);
            const bytes = await readBytes(request, MAX_VOICE_BYTES, 'El audio pesa demasiado: como mucho 50 MB.');
            if (!isAudio(bytes, extension)) throw new RequestError(400, `El archivo no es un audio ${extension.toUpperCase()}.`);
            await mkdir(voices, { recursive: true });
            await writeFile(file, bytes);
            for (const take of old) if (take !== name) await unlink(join(voices, take));
            return {};
        },
        'DELETE /voice': async (name) => {
            voiceName(name);
            await unlink(await inside(voices, name)).catch((error) => {
                throw isMissing(error) ? new RequestError(404, `No existe ${name}.`) : error;
            });
            return {};
        },

        'PUT /image': async (name, request) => {
            const extension = IMAGE_NAME.exec(name ?? '')?.[1];
            if (!extension) throw new RequestError(400, 'Imagen no válida: PNG, JPG o WebP, con letras, números y guiones en el nombre.');
            const file = await inside(images, name);
            const bytes = await readBytes(request, MAX_IMAGE_BYTES, 'La imagen pesa demasiado: como mucho 8 MB.');
            if (!isImage(bytes, extension)) throw new RequestError(400, 'El archivo no es una imagen PNG, JPG o WebP.');
            await mkdir(images, { recursive: true });
            await writeFile(file, bytes, { flag: 'wx' }).catch((error) => {
                throw error.code === 'EEXIST' ? new RequestError(409, `Ya hay una imagen llamada ${name}.`) : error;
            });
            return { src: `puzzles/${name}` };
        },
    };

    return async (request, response, next) => {
        const url = new URL(request.url, 'http://localhost');
        if (!url.pathname.startsWith(`${API}/`)) return next();
        const send = (status, data) => {
            response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            response.end(JSON.stringify(data));
        };
        try {
            assertSameOrigin(request);
            const route = routes[`${request.method} ${url.pathname.slice(API.length)}`];
            if (!route) throw new RequestError(404, 'No existe.');
            send(200, await route(url.searchParams.get('path'), request));
        } catch (error) {
            if (!(error instanceof RequestError)) console.error('[taller]', error);
            send(error.status ?? 500, { message: error.message, ...error.data });
        }
    };
}

export function projectFiles() {
    return {
        name: 'dramaturge-project-files',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use(createHandler(server.config.publicDir));
        },
    };
}
