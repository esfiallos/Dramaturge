// src/core/FlagHistory.ts
//
// Recuerda qué valores ha tenido cada marca del guion, entre partidas, para que
// la portada no retroceda al empezar de nuevo. No influye en la historia: las
// condiciones del guion solo miran la partida en curso.

import type { FlagValue } from './State.ts';

const STORAGE_KEY = 'dramaturge.flags';

export class FlagHistory {
    #seen: Record<string, string[]> = {};

    constructor() {
        try {
            this.#seen = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
        } catch {
            // Almacenamiento bloqueado o dañado: se empieza de cero.
        }
    }

    had(key: string, value: string): boolean {
        return this.#seen[key]?.includes(value) ?? false;
    }

    /** Apunta las marcas tal como están ahora en la partida. */
    record(flags: Record<string, FlagValue>): void {
        const news = Object.entries(flags).filter(([key, value]) => !this.had(key, String(value)));
        if (!news.length) return;
        for (const [key, value] of news) (this.#seen[key] ??= []).push(String(value));
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.#seen));
        } catch {
            // Sin almacenamiento, dura solo esta sesión.
        }
    }
}
