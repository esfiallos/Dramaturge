// Cómo quiere leer el jugador. Vale para todas sus partidas.

import { TEXT_SPEEDS, type TextSpeed } from '../modules/Typewriter.ts';

/** Cuánto crece el texto de la historia. */
export const TEXT_SIZES = { normal: 1, large: 1.2, huge: 1.4 };
export type TextSize = keyof typeof TEXT_SIZES;

/** A qué ritmo corre el tiempo de los duelos: la mitad es el doble de tiempo, y 0, sin límite. */
export const DUEL_PACES = { normal: 1, double: .5, none: 0 };
export type DuelTime = keyof typeof DUEL_PACES;

/** Lo guardado, si sigue siendo una de las opciones. */
function load<T extends string>(key: string, options: Record<T, unknown>, fallback: T): T {
    try {
        const saved = localStorage.getItem(key);
        if (saved && Object.hasOwn(options, saved)) return saved as T;
    } catch {
        // Almacenamiento bloqueado: lo normal.
    }
    return fallback;
}

function save(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Sin almacenamiento, dura solo esta sesión.
    }
}

export const loadTextSpeed = (): TextSpeed => load('dramaturge.textSpeed', TEXT_SPEEDS, 'normal');
export const saveTextSpeed = (speed: TextSpeed): void => save('dramaturge.textSpeed', speed);
export const loadDuelTime = (): DuelTime => load('dramaturge.duelTime', DUEL_PACES, 'normal');
export const saveDuelTime = (time: DuelTime): void => save('dramaturge.duelTime', time);
export const loadTextSize = (): TextSize => load('dramaturge.textSize', TEXT_SIZES, 'normal');
export const saveTextSize = (size: TextSize): void => save('dramaturge.textSize', size);
