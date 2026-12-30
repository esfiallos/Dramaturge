// dev/languages/rules.ts — qué textos tiene la novela y cómo va cada traducción. Puro: sin DOM ni red.

import type { PlaceData } from '../../src/core/content.ts';
import type { EndingData } from '../../src/core/endings.ts';
import type { CgData } from '../../src/core/gallery.ts';
import { type ItemData, itemLabel } from '../../src/core/items.ts';
import type { CharacterData } from '../../src/core/models/Character.ts';
import { KParser } from '../../src/core/parser/Parser.ts';
import type { StoryMoment } from '../../src/core/story.ts';
import type { InterfaceData } from '../../src/core/interface.ts';
import { mapCg, mapCharacter, mapEnding, mapInterface, mapItem, mapMoment, mapPlace, mapTitle, type TextMap } from '../../src/core/texts.ts';
import type { TitleVersion } from '../../src/core/titles.ts';
import { mapPuzzle } from '../../src/modules/puzzle/texts.ts';
import type { PuzzleFile } from '../../src/modules/puzzle/types.ts';
import { sceneLabel } from '../../src/ui/sceneLabel.ts';

export type Texts = Record<string, string>;

/** Un texto por traducir. `note`: quién lo dice o dónde sale. */
export interface TextEntry { text: string; note: string }
export interface TextGroup { id: string; name: string; kind: 'story' | 'data' | 'engine'; entries: TextEntry[] }

export interface TextSources {
    scenes: { scene: string; name: string; text: string }[];
    puzzles: { id: string; text: string }[];
    characters: CharacterData[];
    places: PlaceData[];
    items: ItemData[];
    titles: TitleVersion[];
    cgs: CgData[];
    moments: StoryMoment[];
    endings: EndingData[];
    /** Botones y paneles propios. */
    ui: InterfaceData;
    /** Título y subtítulo de `src/novel.ts`. */
    novel: string[];
    /** Los de la interfaz del motor. */
    engine: string[];
}

/** Sin letras no hay nada que traducir: `…`, `1204`. */
const translatable = (text: string) => /\p{L}/u.test(text);

/** Los textos de un guion, en orden. */
export function sceneTexts(script: string, names: Record<string, string>, items: ItemData[] = []): TextEntry[] {
    return new KParser().outline(script.replace(/\r\n/g, '\n')).flatMap(({ instruction }): TextEntry[] => {
        switch (instruction.type) {
            case 'DIALOGUE': return [{ text: instruction.text, note: names[instruction.actor] ?? instruction.actor }];
            case 'NARRATE':  return [{ text: instruction.text, note: 'Narración' }];
            case 'OPTION':   return [{ text: instruction.text, note: 'Opción' }];
            case 'ROUND':    return [{ text: instruction.text, note: 'Duelo' }];
            case 'DUEL_OPTION': return [{ text: instruction.text, note: 'Respuesta en un duelo' }];
            case 'INPUT':    return [{ text: instruction.text, note: 'Pregunta' }, ...(instruction.fallback ? [{ text: instruction.fallback, note: 'Respuesta por defecto' }] : [])];
            case 'PUZZLE':   return [{ text: instruction.passText, note: 'Acertijo resuelto' }, { text: instruction.failText, note: 'Acertijo sin resolver' }];
            case 'ACT':      return [{ text: instruction.title, note: 'Título del acto' }];
            case 'INVENTORY_ADD': return items.some(({ id }) => id === instruction.item) ? [] : [{ text: itemLabel(instruction.item), note: 'Objeto' }];
            default: return [];
        }
    });
}

/** Lo que `walk` encuentra, con la misma nota para todo. */
function collect(note: string, walk: (map: TextMap) => unknown): TextEntry[] {
    const entries: TextEntry[] = [];
    walk((text) => { entries.push({ text, note }); return text; });
    return entries;
}

/** Todo lo que se puede traducir, por secciones. Cada texto sale una vez: la primera. */
export function collectTexts(sources: TextSources): TextGroup[] {
    const names = Object.fromEntries(sources.characters.map(({ id, name }) => [id, name]));
    const puzzle = ({ id, text }: { id: string; text: string }): TextEntry[] => {
        try { return collect('Acertijo', (map) => mapPuzzle(JSON.parse(text) as PuzzleFile, map)); } catch { return []; /* roto: lo avisa su editor */ }
    };
    const groups: TextGroup[] = [
        ...sources.scenes.map(({ scene, name, text }): TextGroup => ({ id: `scene:${scene}`, name, kind: 'story', entries: sceneTexts(text, names, sources.items) })),
        ...sources.puzzles.map((item): TextGroup => ({ id: `puzzle:${item.id}`, name: `Acertijo ${item.id}`, kind: 'story', entries: puzzle(item) })),
        { id: 'characters', name: 'Personajes', kind: 'data', entries: sources.characters.flatMap((item) => collect(item.name, (map) => mapCharacter(item, map))) },
        { id: 'places', name: 'Lugares', kind: 'data', entries: sources.places.flatMap((item) => collect('Lugar', (map) => mapPlace(item, map))) },
        { id: 'items', name: 'Objetos', kind: 'data', entries: sources.items.flatMap((item) => collect('Objeto', (map) => mapItem(item, map))) },
        { id: 'title', name: 'Portadas', kind: 'data', entries: [
            ...sources.novel.map((text) => ({ text, note: 'Título de la novela' })),
            ...sources.titles.flatMap((item) => collect(`Portada ${item.name}`, (map) => mapTitle(item, map))),
        ] },
        { id: 'gallery', name: 'Galería', kind: 'data', entries: sources.cgs.flatMap((item) => collect('Ilustración', (map) => mapCg(item, map))) },
        { id: 'story', name: 'Historia', kind: 'data', entries: sources.moments.flatMap((item) => collect('Momento', (map) => mapMoment(item, map))) },
        { id: 'endings', name: 'Finales', kind: 'data', entries: sources.endings.flatMap((ending) => collect('Final', (map) => mapEnding(ending, map))) },
        { id: 'interface', name: 'Paneles y botones propios', kind: 'data', entries: collect('Interfaz de la novela', (map) => mapInterface(sources.ui, map)) },
        { id: 'places-names', name: 'Nombres de escenas', kind: 'data', entries: sources.scenes
            .flatMap(({ scene }) => scene.split('/')).filter((part) => !/^(cap|scene)_?0*\d+$/.test(part))
            .map((part) => ({ text: sceneLabel(part), note: 'Se ve en la barra del juego' })) },
        { id: 'engine', name: 'Menús y botones', kind: 'engine', entries: sources.engine.map((text) => ({ text, note: 'Interfaz' })) },
    ];
    const seen = new Set<string>();
    return groups
        .map((group) => ({ ...group, entries: group.entries.filter(({ text }) => translatable(text) && !seen.has(text) && seen.add(text)) }))
        .filter(({ entries }) => entries.length);
}

/** Cuántos textos están traducidos. `base`: los que ya trae el motor. */
export function progress(entries: TextEntry[], texts: Texts, base: Texts = {}): { done: number; total: number } {
    return { done: entries.filter(({ text }) => texts[text] || base[text]).length, total: entries.length };
}

/** Traducciones de textos que la novela ya no tiene: cambiaron o se borraron. */
export function unusedTexts(groups: TextGroup[], texts: Texts): string[] {
    const used = new Set(groups.flatMap(({ entries }) => entries.map(({ text }) => text)));
    return Object.keys(texts).filter((text) => !used.has(text));
}

/** El archivo que se guarda: en el orden de la historia, sin huecos, y lo que ya no se usa al final. */
export function sortTexts(groups: TextGroup[], texts: Texts): Texts {
    const order = [...groups.flatMap(({ entries }) => entries.map(({ text }) => text)), ...unusedTexts(groups, texts)];
    return Object.fromEntries(order.filter((text) => texts[text]).map((text) => [text, texts[text]]));
}

/** Llaves que se perdieron o se escribieron distintas: estilos (`{rojo}`) y huecos (`{name}`). */
export function textProblem(source: string, translation: string): string | null {
    if (!translation) return null;
    const marks = (text: string): string[] => text.match(/\{\/?\w+\}/g) ?? [];
    const rest = marks(translation);
    const missing = marks(source).filter((mark) => {
        const at = rest.indexOf(mark);
        if (at >= 0) rest.splice(at, 1);
        return at < 0;
    });
    if (missing.length) return `Falta ${missing.join(' ')}: se escribe igual que en el original.`;
    return rest.length ? `Sobra ${rest.join(' ')}: no está en el original.` : null;
}
