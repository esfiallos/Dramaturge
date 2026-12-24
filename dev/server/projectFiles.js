// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// dev/server/projectFiles.js — plugin de Vite, solo en `npm run dev`:
// el editor lista, abre y guarda escenas en public/scripts/, acertijos en public/puzzles/
// y sube imágenes a public/assets/puzzles/.

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export const API = '/__taller';
const MAX_BYTES = 2_000_000;
const MAX_IMAGE_BYTES = 8_000_000;

/** Carpetas y archivo con letras, números, `_` y `-`. Sin puntos: no hay forma de subir de carpeta. */
const SCENE_PATH = /^[\w-]+(?:\/[\w-]+)*$/;

const PUZZLE_ID = /^\w+$/;
const IMAGE_NAME = /^[\w-]+\.(png|jpg|jpeg|webp)$/;
const IMAGES = ['.webp', '.png', '.jpg', '.jpeg'];
const AUDIO = ['.mp3', '.ogg', '.wav', '.webm', '.m4a'];

/** ¿El contenido es de verdad la imagen que dice el nombre? */
function isImage(bytes, extension) {
    if (extension === 'png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (extension === 'webp') return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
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

/** @param {string} publicDir */
export function createHandler(publicDir) {
    const scripts = resolve(publicDir, 'scripts');
    const puzzles = resolve(publicDir, 'puzzles');
    const images  = resolve(publicDir, 'assets/puzzles');

    /** Ruta del archivo, o error si un enlace simbólico lo saca de su carpeta. */
    async function inside(root, name) {
        const file = join(root, name);
        const realRoot = await realpath(root).catch(() => root);
        for (const candidate of [file, dirname(file)]) {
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

    const routes = {
        'GET /content': async () => ({
            scenes:      await list(scripts, ['.dan']),
            backgrounds: await list(join(publicDir, 'assets/bg'), IMAGES),
            music:       await list(join(publicDir, 'assets/audio/bgm'), AUDIO),
            sounds:      await list(join(publicDir, 'assets/audio/se'), AUDIO),
            // Las que puede mostrar un acertijo, desde public/assets/.
            images:      (await Promise.all(['puzzles', 'bg', 'cg'].map(async (folder) =>
                (await list(join(publicDir, 'assets', folder), IMAGES, true)).map((name) => `${folder}/${name}`)))).flat(),
            puzzles:     await Promise.all((await list(puzzles, ['.json'])).filter((id) => PUZZLE_ID.test(id)).map(async (id) => {
                try { return { id, title: String(JSON.parse(await read(join(puzzles, `${id}.json`))).title ?? '') }; }
                catch { return { id, title: '' }; }
            })),
        }),

        'GET /scene': async (path) => open(await sceneFile(path), `${path}.dan`),
        'PUT /scene': async (path, request) => save(await sceneFile(path), request),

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
