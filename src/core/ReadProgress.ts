// src/core/ReadProgress.ts
//
// Recuerda hasta dónde se ha leído cada escena, entre partidas, para que
// "Saltar" funcione al releer. Es por índice de instrucción: si el guion cambia,
// la marca es aproximada. La versión definitiva (por ID de línea) es DRM-091.

const STORAGE_KEY = 'dramaturge.read';

export class ReadProgress {
    #marks: Record<string, number> = {};

    constructor() {
        try {
            this.#marks = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
        } catch {
            // Almacenamiento bloqueado o dañado: se empieza de cero.
        }
    }

    get(file: string): number {
        return this.#marks[file] ?? 0;
    }

    set(file: string, readCount: number): void {
        if (readCount <= this.get(file)) return;
        this.#marks[file] = readCount;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.#marks));
        } catch {
            // Sin almacenamiento, el progreso dura solo esta sesión.
        }
    }
}
