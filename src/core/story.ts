// src/core/story.ts — el tapiz de la historia: momentos que se tejen al vivirlos.
//
// Los momentos son `public/story.json` y se editan en /dev/story.html.

import { conditionMet, type TitleCondition, type TitleProgress } from './titles.ts';

export type MomentSize = 'small' | 'medium' | 'large';
export type MomentPlace = 'left' | 'center' | 'right';
export type EmblemName = 'tree' | 'moon' | 'house' | 'key' | 'eye' | 'star' | 'flame' | 'boat';

/** Un momento importante de la historia. */
export interface StoryMoment {
    id: string;
    title: string;
    /** Lo que se lee al abrirlo. */
    text?: string;
    /** Imagen, desde `public/assets/`. Sin ella se teje el emblema. */
    image?: string;
    emblem?: EmblemName;
    /** Ancho en el tapiz: un tercio, la mitad (por defecto) o entero. */
    size?: MomentSize;
    /** Sitio en su fila. Sin él, a continuación del anterior. */
    place?: MomentPlace;
    /** Cuándo se teje. Ausente = desde el principio. */
    when?: TitleCondition;
}

/** Un momento tal como lo ve el jugador. Sin tejer no lleva nada que adelante la historia. */
export interface TapestryPiece {
    id: string;
    size: MomentSize;
    place: MomentPlace | null;
    woven: boolean;
    /** Se acaba de conseguir: se teje delante del jugador. */
    fresh: boolean;
    title: string;
    text: string;
    image: string | null;
    emblem: EmblemName;
}

export function tapestry(moments: StoryMoment[], progress: TitleProgress, seen: ReadonlySet<string>): TapestryPiece[] {
    return moments.map(({ id, title, text = '', image, emblem = 'star', size = 'medium', place = null, when }) => {
        const woven = conditionMet(when, progress);
        return {
            id, size, place, woven, fresh: woven && !seen.has(id), emblem: woven ? emblem : 'star',
            title: woven ? title : '', text: woven ? text : '', image: woven && image ? image : null,
        };
    });
}

const STORAGE_KEY = 'dramaturge.woven';

/** Momentos que el jugador ya ha visto tejerse, entre partidas. */
export function loadSeen(): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
    } catch {
        return new Set(); // Almacenamiento bloqueado o dañado: se vuelven a tejer.
    }
}

export function saveSeen(seen: ReadonlySet<string>): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...seen]));
    } catch {
        // Sin almacenamiento, dura solo esta sesión.
    }
}

/** Si el archivo falla, el juego sigue sin tapiz. */
export async function loadStory(): Promise<StoryMoment[]> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}story.json`);
        if (!response.ok) throw new Error('No se pudo leer public/story.json.');
        return await response.json();
    } catch (error) {
        console.error('[Historia]', error);
        return [];
    }
}
