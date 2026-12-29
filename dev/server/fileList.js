// @ts-nocheck — corre en Node; el proyecto no incluye sus tipos.
// dev/server/fileList.js — plugin de Vite, solo en el build: escribe dist/files.json con la huella de cada
// archivo. Lo lee el service worker (public/sw.js) para saber qué guardar y qué ha cambiado.

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/** El service worker, la propia lista y la página, que se guarda aparte. */
const SKIPPED = /^(?:sw\.js|files\.json|.*\.html)$/;

/** @param {string} folder @returns {Promise<Record<string, string>>} de la ruta a su huella */
export async function listFiles(folder) {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile())
        .map(({ parentPath, name }) => relative(folder, join(parentPath, name)).split(sep).join('/'))
        .filter((path) => !SKIPPED.test(path)).sort();
    const list = {};
    for (const path of files) list[path] = createHash('sha1').update(await readFile(join(folder, path))).digest('hex').slice(0, 10);
    return list;
}

export function fileList() {
    let folder;
    return {
        name: 'dramaturge-file-list',
        apply: 'build',
        configResolved(config) { folder = join(config.root, config.build.outDir); },
        async closeBundle() {
            await writeFile(join(folder, 'files.json'), JSON.stringify(await listFiles(folder)), 'utf8');
        },
    };
}
