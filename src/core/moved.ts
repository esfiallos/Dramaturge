// src/core/moved.ts — escenas que cambiaron de nombre: `public/moved.json` lo escribe el taller al renombrar.
// Las partidas y lo leído recuerdan el nombre de entonces.

/** De la ruta antigua a la de ahora, sin `.dan`. */
export type MovedScenes = Record<string, string>;

/** El archivo de ahora de `cap01/scene_01.dan`. */
export function currentFile(moved: MovedScenes, file: string): string {
    const scene = file.replace(/\.dan$/, '');
    return Object.hasOwn(moved, scene) ? `${moved[scene]}.dan` : file;
}

/** Sin archivo o con uno roto, ninguna. */
export async function loadMoved(): Promise<MovedScenes> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}moved.json`);
        if (!response.ok) throw new Error('No se pudo leer public/moved.json.');
        return await response.json();
    } catch (error) {
        console.error('[Escenas]', error);
        return {};
    }
}
