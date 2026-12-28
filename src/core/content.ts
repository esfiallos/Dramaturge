// src/core/content.ts — lo que el motor lee de la novela y de la partida.
//
// Los personajes son un archivo del proyecto, `public/characters.json`, que se
// edita en /dev/characters.html. La tabla `characters` de la DB ya no se usa.

import { db, type DramaturgeDB } from './database/db.ts';
import type { CharacterData } from './models/Character.ts';

/** De dónde salen los datos que necesita el motor. */
export interface GameContent {
    characters: { get(id: string): Promise<CharacterData | undefined> };
    gallery: Pick<DramaturgeDB['gallery'], 'get' | 'put'>;
}

async function fetchCharacters(): Promise<CharacterData[]> {
    const response = await fetch(`${import.meta.env.BASE_URL}characters.json`);
    if (!response.ok) throw new Error('No se pudo leer public/characters.json.');
    return response.json();
}

/** Lee los personajes una vez. Si falla, la próxima petición lo vuelve a intentar. */
export function createContent(load = fetchCharacters): GameContent {
    let characters: Promise<CharacterData[]> | null = null;
    return {
        characters: {
            async get(id) {
                characters ??= load();
                try {
                    return (await characters).find((character) => character.id === id);
                } catch (error) {
                    characters = null;
                    console.error('[Personajes]', error);
                    return undefined;
                }
            },
        },
        gallery: db.gallery,
    };
}
