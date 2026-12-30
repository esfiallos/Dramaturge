// src/core/content.ts — lo que el motor lee de la novela y de la partida.
//
// Los personajes y los lugares son archivos del proyecto: `public/characters.json`,
// que se edita en /dev/characters.html, y `public/places.json`, en /dev/places.html.
// Igual los objetos: `public/items.json`, en /dev/items.html.

import { t } from './i18n.ts';
import { mapCharacter, mapItem, mapPlace } from './texts.ts';
import { db, type DramaturgeDB } from './database/db.ts';
import type { EndingData } from './endings.ts';
import type { CgData } from './gallery.ts';
import type { ItemData } from './items.ts';
import type { CharacterData } from './models/Character.ts';

/** Lugar que se puede presentar con `card place`. */
export interface PlaceData {
    id: string;
    name: string;
    /** Frase bajo el nombre. */
    caption?: string;
    /** Sus fondos, sin extensión. Solo los usa el taller, para clasificarlos. */
    backgrounds?: string[];
}

/** De dónde salen los datos que necesita el motor. */
export interface GameContent {
    characters: { get(id: string): Promise<CharacterData | undefined> };
    places: { get(id: string): Promise<PlaceData | undefined> };
    /** Catálogo de objetos. */
    items: { get(id: string): Promise<ItemData | undefined> };
    /** Catálogo de ilustraciones. */
    cgs: { get(id: string): Promise<CgData | undefined> };
    /** Finales, en el orden en que se miran. */
    endings: { all(): Promise<EndingData[]> };
    gallery: Pick<DramaturgeDB['gallery'], 'get' | 'put'>;
}

const readFile = async (file: string) => {
    const response = await fetch(`${import.meta.env.BASE_URL}${file}`);
    if (!response.ok) throw new Error(`No se pudo leer public/${file}.`);
    return response.json();
};

/** Lista que se lee una vez. Si falla, la próxima petición lo vuelve a intentar. */
function table<T extends { id: string }>(load: () => Promise<T[]>) {
    let items: Promise<T[]> | null = null;
    const all = async (): Promise<T[]> => {
        items ??= load();
        try {
            return await items;
        } catch (error) {
            items = null;
            console.error('[Contenido]', error);
            return [];
        }
    };
    return { all, get: async (id: string): Promise<T | undefined> => (await all()).find((item) => item.id === id) };
}

export function createContent(): GameContent {
    return {
        characters: table<CharacterData>(async () => (await readFile('characters.json')).map((character: CharacterData) => mapCharacter(character, t))),
        places:     table<PlaceData>(async () => (await readFile('places.json')).map((place: PlaceData) => mapPlace(place, t))),
        items:      table<ItemData>(async () => (await readFile('items.json')).map((item: ItemData) => mapItem(item, t))),
        cgs:        table<CgData>(() => readFile('gallery.json')),
        endings:    table<EndingData>(() => readFile('endings.json')),
        gallery:    db.gallery,
    };
}
