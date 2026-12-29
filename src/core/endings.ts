// src/core/endings.ts — qué final toca. Los finales son `public/endings.json` y se editan en /dev/endings.html.

import { ruleHolds, type Rule } from './conditions.ts';
import type { GalleryItem } from './gallery.ts';

export interface EndingData {
    /** El que nombra `ending verdadero`. */
    id: string;
    /** El jugador lo lee al terminar. */
    name: string;
    /** Escena que lo cuenta, sin `.dan`. Sin ella, la historia sigue en el mismo guion. */
    scene?: string;
    /** Hacen falta todas. Ausente = siempre. */
    when?: Rule[];
    /** En la galería, desde `public/assets/`. */
    image?: string;
    /** En la galería, mientras no se consigue. */
    hint?: string;
    /** En la galería, al verlo. */
    text?: string;
}

/** El primero de la lista que se cumple, o null si ninguno. */
export function pickEnding(endings: EndingData[], state: Parameters<typeof ruleHolds>[1]): EndingData | null {
    return endings.find(({ when = [] }) => when.every((rule) => ruleHolds(rule, state))) ?? null;
}

/** Los finales como huecos de la galería, en el orden del taller. */
export const endingItems = (endings: EndingData[], reached: ReadonlySet<string>): GalleryItem[] =>
    endings.map(({ id, name, image, hint = '', text = '' }) => {
        const unlocked = reached.has(id);
        return { id, title: name, hint, text, note: '', unlocked, sources: unlocked && image ? [`${import.meta.env.BASE_URL}assets/${image}`] : [] };
    });

const STORAGE_KEY = 'dramaturge.endings';

/** Finales a los que se ha llegado, en cualquier partida. */
export function loadReached(): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
    } catch {
        return new Set(); // Almacenamiento bloqueado o dañado.
    }
}

export function saveReached(reached: ReadonlySet<string>): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...reached]));
    } catch {
        // Sin almacenamiento, dura solo esta sesión.
    }
}
