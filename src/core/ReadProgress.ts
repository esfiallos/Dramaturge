// src/core/ReadProgress.ts — qué frases se han leído, en cualquier partida. Lo usan «Saltar», las portadas y el tapiz.
//
// Cada frase se reconoce por lo que dice (`readingIds`, en anchor.ts), no por su sitio: mover líneas no
// olvida nada y una frase corregida vuelve a ser nueva. Cada escena tiene su entrada en `localStorage`.

import { currentFile, type MovedScenes } from './moved.ts';

const PREFIX = 'dramaturge.read:';
/** Lo que se guardaba antes: hasta qué instrucción se llegó en cada escena. */
const OLD_KEY = 'dramaturge.read';

export class ReadProgress {
    readonly #scenes = new Map<string, Set<string>>();
    readonly #storage: Storage | null;
    #old: Record<string, number> = {};

    /** Sin `storage`, dura lo que la sesión. */
    constructor(storage: Storage | null) {
        this.#storage = storage;
        try {
            this.#old = JSON.parse(storage?.getItem(OLD_KEY) ?? '{}') ?? {};
            for (let index = 0; index < (storage?.length ?? 0); index++) {
                const key = storage!.key(index)!;
                if (key.startsWith(PREFIX)) this.#scenes.set(key.slice(PREFIX.length), new Set(storage!.getItem(key)!.split(' ').filter(Boolean)));
            }
        } catch {
            // Almacenamiento bloqueado o dañado: se empieza de cero.
        }
    }

    has(file: string, id: string): boolean {
        return this.#scenes.get(file)?.has(id) ?? false;
    }

    /** ¿Se ha leído algo de esta escena? */
    hasScene(file: string): boolean {
        return (this.#scenes.get(file)?.size ?? 0) > 0 || (this.#old[file] ?? 0) > 0;
    }

    add(file: string, ids: string[]): void {
        const read = this.#scenes.get(file) ?? new Set<string>();
        const before = read.size;
        for (const id of ids) read.add(id);
        if (read.size === before) return;
        this.#scenes.set(file, read);
        this.#store(PREFIX + file, [...read].join(' '));
    }

    /** Pasa lo guardado a la manera antigua a frases, ahora que se conocen las de la escena. */
    convert(file: string, ids: string[]): void {
        const count = this.#old[file];
        if (!count) return;
        this.add(file, ids.slice(0, count));
        delete this.#old[file];
        this.#store(OLD_KEY, JSON.stringify(this.#old));
    }

    /** Lo leído de una escena sigue siendo suyo cuando cambia de nombre. */
    follow(moved: MovedScenes): void {
        for (const [file, read] of [...this.#scenes]) {
            const target = currentFile(moved, file);
            if (target === file) continue;
            this.add(target, [...read]);
            this.#scenes.delete(file);
            this.#store(PREFIX + file, null);
        }
        for (const file of Object.keys(this.#old)) {
            const target = currentFile(moved, file);
            if (target === file) continue;
            this.#old[target] = Math.max(this.#old[target] ?? 0, this.#old[file]);
            delete this.#old[file];
            this.#store(OLD_KEY, JSON.stringify(this.#old));
        }
    }

    #store(key: string, value: string | null): void {
        try {
            if (value === null) this.#storage?.removeItem(key);
            else this.#storage?.setItem(key, value);
        } catch {
            // Sin espacio, dura solo esta sesión.
        }
    }
}

/** Lo guardado en este navegador. */
export function openReadProgress(): ReadProgress {
    try {
        return new ReadProgress(localStorage);
    } catch {
        return new ReadProgress(null);
    }
}
