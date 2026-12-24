// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// dev/server/projectFiles.js — plugin de Vite, solo en `npm run dev`:
// el editor lista, abre y guarda escenas directamente en public/scripts/.

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

export const API = '/__taller';
const MAX_BYTES = 2_000_000;

/** Carpetas y archivo con letras, números, `_` y `-`. Sin puntos: no hay forma de subir de carpeta. */
const SCENE_PATH = /^[\w-]+(?:\/[\w-]+)*$/;

class RequestError extends Error {
    constructor(status, message, data = {}) {
        super(message);
        this.status = status;
        this.data = data;
    }
}

const versionOf = (text) => createHash('sha1').update(text).digest('hex');
const isMissing = (error) => error.code === 'ENOENT' || error.code === 'ENOTDIR';

/** Archivos de una carpeta con esas extensiones, sin extensión y con `/`. */
async function list(folder, extensions) {
    const names = await readdir(folder, { recursive: true }).catch(() => []);
    const found = names
        .map((name) => name.split(sep).join('/'))
        .filter((name) => extensions.some((extension) => name.toLowerCase().endsWith(extension)))
        .map((name) => name.replace(/\.\w+$/, ''));
    return [...new Set(found)].sort();
}

async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new RequestError(413, 'La escena es demasiado grande.');
        chunks.push(chunk);
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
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
    const root = resolve(publicDir, 'scripts');

    async function sceneFile(path) {
        if (!SCENE_PATH.test(path ?? '')) {
            throw new RequestError(400, 'Nombre no válido: usa letras, números, guiones y / para las carpetas.');
        }
        const file = join(root, `${path}.dan`);
        // Un enlace simbólico tampoco puede sacar el archivo de la carpeta.
        for (const candidate of [file, dirname(file)]) {
            const real = await realpath(candidate).catch(() => null);
            if (real && !real.startsWith(await realpath(root))) throw new RequestError(400, 'Ruta fuera de public/scripts.');
        }
        return file;
    }

    const read = (file) => readFile(file, 'utf8').catch((error) => {
        if (isMissing(error)) return null;
        throw error;
    });

    const routes = {
        'GET /content': async () => ({
            scenes:      await list(root, ['.dan']),
            backgrounds: await list(join(publicDir, 'assets/bg'), ['.webp', '.png', '.jpg', '.jpeg']),
            music:       await list(join(publicDir, 'assets/audio/bgm'), ['.mp3', '.ogg', '.wav', '.webm', '.m4a']),
            sounds:      await list(join(publicDir, 'assets/audio/se'), ['.mp3', '.ogg', '.wav', '.webm', '.m4a']),
        }),

        'GET /scene': async (path) => {
            const text = await read(await sceneFile(path));
            if (text === null) throw new RequestError(404, `No existe ${path}.dan`);
            return { text: text.replace(/\r\n/g, '\n'), version: versionOf(text) };
        },

        /** `version`: la que se abrió; null para una escena nueva. */
        'PUT /scene': async (path, request) => {
            const file = await sceneFile(path);
            const { text, version } = await readBody(request);
            if (typeof text !== 'string') throw new RequestError(400, 'Falta el texto de la escena.');

            const current = await read(file);
            const currentVersion = current === null ? null : versionOf(current);
            if (currentVersion !== (version ?? null)) {
                throw new RequestError(409, 'El archivo cambió en el disco.', { version: currentVersion });
            }
            const usesCrlf = current?.includes('\r\n');
            const normalized = text.replace(/\r\n/g, '\n');
            const output = usesCrlf ? normalized.replace(/\n/g, '\r\n') : normalized;
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, output, 'utf8');
            return { version: versionOf(output) };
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
