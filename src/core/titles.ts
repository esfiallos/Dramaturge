// src/core/titles.ts — qué portada toca según lo que se ha vivido de la historia.
//
// Las portadas son `public/title.json` y se editan en /dev/title.html.

/** Una portada. Lo que no indica sale de `src/novel.ts` y del dibujo del motor. */
export interface TitleVersion {
    id: string;
    /** Cómo se llama en el taller. El jugador no lo ve. */
    name: string;
    title?: string;
    subtitle?: string;
    /** Imagen de fondo, desde `public/assets/`: `bg/forest.jpg`. */
    image?: string;
    sprite?: { character: string; pose: string };
    /** Música, sin extensión. */
    music?: string;
    /** Cuándo aparece. Si pide escena y marca, hacen falta las dos. Ausente = siempre. */
    when?: TitleCondition;
}

export interface TitleCondition {
    /** Escena a la que se ha llegado, sin `.dan`. */
    scene?: string;
    /** Marca que ha tenido ese valor en alguna partida. */
    flag?: { key: string; value: string };
}

/** Lo vivido por el jugador entre todas sus partidas. */
export interface TitleProgress {
    reached(scene: string): boolean;
    had(flag: string, value: string): boolean;
}

export const conditionMet = (when: TitleCondition | undefined, progress: TitleProgress): boolean =>
    (!when?.scene || progress.reached(when.scene)) && (!when?.flag || progress.had(when.flag.key, when.flag.value));

/** La última de la lista cuya condición se cumple, o null si no hay ninguna. */
export function pickTitle(versions: TitleVersion[], progress: TitleProgress): TitleVersion | null {
    return versions.findLast(({ when }) => conditionMet(when, progress)) ?? null;
}

/** Portadas de la novela. Si el archivo falla, el juego sigue con la del motor. */
export async function loadTitles(): Promise<TitleVersion[]> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}title.json`);
        if (!response.ok) throw new Error('No se pudo leer public/title.json.');
        return await response.json();
    } catch (error) {
        console.error('[Portada]', error);
        return [];
    }
}
