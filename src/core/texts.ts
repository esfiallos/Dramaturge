// src/core/texts.ts — qué campos de los datos de la novela son texto para el jugador.
// Lo usa el juego, para traducirlos al cargarlos, y el taller, para listarlos.

import type { PlaceData } from './content.ts';
import type { InterfaceData, PanelBlock } from './interface.ts';
import type { EndingData } from './endings.ts';
import type { CgData } from './gallery.ts';
import type { ItemData } from './items.ts';
import type { CharacterData } from './models/Character.ts';
import type { StoryMoment } from './story.ts';
import type { TitleVersion } from './titles.ts';

/** Recibe cada texto y devuelve el que lo sustituye. */
export type TextMap = (text: string) => string;

/** Copia con esos campos cambiados. Los que faltan o están vacíos siguen igual. */
function edit<T extends object>(item: T, keys: (keyof T)[], map: TextMap): T {
    const copy = { ...item };
    for (const key of keys) if (typeof copy[key] === 'string' && copy[key]) copy[key] = map(copy[key] as string) as T[keyof T];
    return copy;
}

export const mapCharacter = (character: CharacterData, map: TextMap): CharacterData => ({
    ...edit(character, ['name', 'role', 'about'], map),
    ...(character.facts && { facts: character.facts.map((fact) => edit(fact, ['label', 'text'], map)) }),
});
export const mapPlace  = (place: PlaceData, map: TextMap): PlaceData => edit(place, ['name', 'caption'], map);
export const mapItem   = (item: ItemData, map: TextMap): ItemData => edit(item, ['name', 'text'], map);
export const mapTitle  = (title: TitleVersion, map: TextMap): TitleVersion => edit(title, ['title', 'subtitle'], map);
export const mapEnding = (ending: EndingData, map: TextMap): EndingData => edit(ending, ['name', 'hint', 'text'], map);
export const mapCg     = (cg: CgData, map: TextMap): CgData => edit(cg, ['title', 'hint', 'text', 'note'], map);
/** Los textos que ha escrito la novela; los botones del motor se traducen aparte. */
export const mapInterface = (ui: InterfaceData, map: TextMap): InterfaceData => ({
    ...ui,
    ...(ui.points && { points: edit(ui.points, ['one', 'many'], map) }),
    ...(ui.coins && { coins: edit(ui.coins, ['one', 'many'], map) }),
    ...(ui.menus && { menus: Object.fromEntries(Object.entries(ui.menus).map(([name, items]) => [name, items.map((item) => edit(item, ['label'], map))])) }),
    ...(ui.panels && { panels: ui.panels.map((panel) => ({
        ...edit(panel, ['title'], map),
        blocks: panel.blocks.map((block) => edit<PanelBlock & { alt?: string; text?: string }>(block, ['text', 'alt'], map) as PanelBlock),
    })) }),
});
export const mapMoment = (moment: StoryMoment, map: TextMap): StoryMoment => edit(moment, ['title', 'text'], map);
