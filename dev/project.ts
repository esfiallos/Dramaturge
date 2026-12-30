// dev/project.ts — lo que hay en el proyecto: personajes, acertijos, escenas y recursos.

import type { PlaceData } from '../src/core/content.ts';
import type { EndingData } from '../src/core/endings.ts';
import type { CgData } from '../src/core/gallery.ts';
import type { InterfaceData } from '../src/core/interface.ts';
import type { ProjectContent } from '../src/core/lang/content.ts';
import type { ItemData } from '../src/core/items.ts';
import type { CharacterData } from '../src/core/models/Character.ts';
import type { StoryMoment } from '../src/core/story.ts';
import type { TitleVersion } from '../src/core/titles.ts';
import { type Languages, NO_LANGUAGES } from '../src/ui/language.ts';
import { mergeScenes, type SceneInfo } from './scenes/rules.ts';

const API = '/__taller';

export interface Project extends ProjectContent {
    /** Prefijo de los archivos de voz de cada personaje. */
    voicePrefixes: Record<string, string>;
    characters: CharacterData[];
    /** Las escenas con su nombre y estado, en orden. */
    sceneList: SceneInfo[];
    places: PlaceData[];
    items: ItemData[];
    /** Ilustraciones de la galería. */
    cgs: CgData[];
    endings: EndingData[];
    /** Escenas que desbloquean cada ilustración. */
    unlocks: { scene: string; cg: string }[];
    /** Archivos de voz, con extensión. */
    voices: string[];
    /** Qué voz nombra cada diálogo de las escenas guardadas. */
    voiceUses: { scene: string; actor: string; vo: string }[];
    /** Escenas a las que se llega sin fundido: quien estaba en pantalla sigue ahí. */
    continued: string[];
    /** Imágenes de personaje, sin extensión: `valeria/feliz`. */
    sprites: string[];
    /** Carpetas de `public/assets/sprites/`, también las vacías: `valeria/uniforme`. */
    spriteFolders: string[];
    /** Imágenes que puede usar un acertijo, desde `public/assets/`. */
    images: string[];
    /** Escenas que cambiaron de nombre: de la ruta antigua a la de ahora. */
    moved: Record<string, string>;
    /** Marcas que ponen las escenas, con cada valor: `{ key: 'miki_confio', value: 'true' }`. */
    flags: { key: string; value: string }[];
}

export class ProjectError extends Error {
    constructor(message: string, readonly status: number, readonly data: { version?: string | null } = {}) {
        super(message);
    }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${API}${path}`, options);
    const data = await response.json().catch(() => ({ message: 'El servidor de desarrollo no responde.' }));
    if (!response.ok) throw new ProjectError(data.message, response.status, data);
    return data;
}

export async function loadProject(): Promise<Project> {
    const [files, { characters }, { places }, { items }, { cgs }, { endings }, { scenes }] = await Promise.all([
        request<Omit<Project, 'actors' | 'voicePrefixes' | 'characters' | 'places' | 'items' | 'cgs' | 'endings' | 'sceneList'>>('/content'),
        openCharacters(),
        openPlaces(),
        openItems(),
        openGallery(),
        openEndings(),
        openSceneList(),
    ]);
    const sceneList = mergeScenes(files.scenes, scenes);
    return {
        ...files,
        sceneList,
        scenes: sceneList.map(({ scene }) => scene),
        characters,
        places,
        items,
        cgs,
        endings,
        actors: characters.map(({ id, name, poses, facts }) => ({
            id, name, facts, poses: (poses ?? []).flatMap((pose) => (pose?.alias && pose.file ? [pose.alias] : [])),
        })),
        voicePrefixes: Object.fromEntries(characters.map(({ id, voicePrefix }) => [id, voicePrefix ?? ''])),
    };
}

/** Texto de todos los guiones y acertijos. */
export const loadScripts = () => request<{ scenes: { scene: string; text: string }[]; puzzles: { id: string; text: string }[] }>('/scripts');

export interface ProjectFile { text: string; version: string }

const at = (kind: string, path: string) => `/${kind}?path=${encodeURIComponent(path)}`;
const json = (method: string, body: object): RequestInit =>
    ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const openScene = (path: string) => request<ProjectFile>(at('scene', path));

/** `version`: la que se abrió, o null si es nueva. Falla con 409 si el archivo cambió. */
export const saveScene = (path: string, text: string, version: string | null) =>
    request<{ version: string }>(at('scene', path), json('PUT', { text, version }));

/** Cambia el nombre del archivo y todo lo que lo nombra. */
export const renameScene = (path: string, to: string, version: string) => request(at('scene-name', path), json('PUT', { to, version }));
export const deleteScene = (path: string, version: string) => request(at('scene', path), json('DELETE', { version }));
/** `public/scenes.json`: puede faltar alguna escena, o nombrar una que ya no está. Ver `mergeScenes`. */
export async function openSceneList(): Promise<{ scenes: SceneInfo[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/scenes');
    return { scenes: JSON.parse(text), version };
}
export const saveSceneList = (scenes: SceneInfo[], version: string | null) =>
    request<{ version: string }>('/scenes', json('PUT', { text: `${JSON.stringify(scenes, null, 4)}\n`, version }));

export const openPuzzle = (id: string) => request<ProjectFile>(at('puzzle', id));
export const savePuzzle = (id: string, text: string, version: string | null) =>
    request<{ version: string }>(at('puzzle', id), json('PUT', { text, version }));
export const deletePuzzle = (id: string, version: string) => request(at('puzzle', id), json('DELETE', { version }));
/** Escenas que usan el acertijo. */
export const puzzleUses = async (id: string) => (await request<{ scenes: string[] }>(at('puzzle-uses', id))).scenes;

export interface CharacterFile { characters: CharacterData[]; version: string | null }

/** `public/characters.json`. */
export async function openCharacters(): Promise<CharacterFile> {
    const { text, version } = await request<{ text: string; version: string | null }>('/characters');
    return { characters: JSON.parse(text), version };
}
export const saveCharacters = (characters: CharacterData[], version: string | null) =>
    request<{ version: string }>('/characters', json('PUT', { text: `${JSON.stringify(characters, null, 4)}\n`, version }));
/** `public/places.json`. */
export async function openPlaces(): Promise<{ places: PlaceData[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/places');
    return { places: JSON.parse(text), version };
}
export const savePlaces = (places: PlaceData[], version: string | null) =>
    request<{ version: string }>('/places', json('PUT', { text: `${JSON.stringify(places, null, 4)}\n`, version }));
/** Escenas que presentan el lugar. */
export const placeUses = async (id: string) => (await request<{ scenes: string[] }>(at('place-uses', id))).scenes;
/** `public/items.json`. */
export async function openItems(): Promise<{ items: ItemData[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/items');
    return { items: JSON.parse(text), version };
}
export const saveItems = (items: ItemData[], version: string | null) =>
    request<{ version: string }>('/items', json('PUT', { text: `${JSON.stringify(items, null, 4)}\n`, version }));
/** Escenas y acertijos que nombran el objeto. */
export const itemUses = (id: string) => request<{ scenes: string[]; puzzles: string[] }>(at('item-uses', id));
export const uploadItem = async (name: string, file: Blob) =>
    (await request<{ src: string }>(at('item-image', name), { method: 'PUT', body: file })).src;
/** `public/title.json`. */
export async function openTitles(): Promise<{ titles: TitleVersion[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/titles');
    return { titles: JSON.parse(text), version };
}
export const saveTitles = (titles: TitleVersion[], version: string | null) =>
    request<{ version: string }>('/titles', json('PUT', { text: `${JSON.stringify(titles, null, 4)}\n`, version }));
/** `public/gallery.json`. */
export async function openGallery(): Promise<{ cgs: CgData[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/gallery');
    return { cgs: JSON.parse(text), version };
}
export const saveGallery = (cgs: CgData[], version: string | null) =>
    request<{ version: string }>('/gallery', json('PUT', { text: `${JSON.stringify(cgs, null, 4)}\n`, version }));
/** `public/story.json`. */
export async function openStory(): Promise<{ moments: StoryMoment[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/story');
    return { moments: JSON.parse(text), version };
}
export const saveStory = (moments: StoryMoment[], version: string | null) =>
    request<{ version: string }>('/story', json('PUT', { text: `${JSON.stringify(moments, null, 4)}\n`, version }));
/** `public/endings.json`. */
export async function openEndings(): Promise<{ endings: EndingData[]; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/endings');
    return { endings: JSON.parse(text), version };
}
export const saveEndings = (endings: EndingData[], version: string | null) =>
    request<{ version: string }>('/endings', json('PUT', { text: `${JSON.stringify(endings, null, 4)}\n`, version }));
/** `public/interface.json`: aspecto, menús y paneles propios. */
export async function openInterface(): Promise<{ ui: InterfaceData; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/interface');
    return { ui: JSON.parse(text), version };
}
export const saveInterface = (ui: InterfaceData, version: string | null) =>
    request<{ version: string }>('/interface', json('PUT', { text: `${JSON.stringify(ui, null, 4)}\n`, version }));
/** Sube una imagen a `public/assets/ui/` y devuelve su ruta desde `public/assets/`. */
export const uploadUiImage = async (name: string, file: Blob) =>
    (await request<{ src: string }>(at('ui-image', name), { method: 'PUT', body: file })).src;
/** `public/languages.json`: a qué idiomas se ha traducido la novela. */
export async function openLanguages(): Promise<{ file: Languages; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>('/languages');
    return { file: JSON.parse(text) ?? NO_LANGUAGES, version };
}
export const saveLanguages = (file: Languages, version: string | null) =>
    request<{ version: string }>('/languages', json('PUT', { text: `${JSON.stringify(file, null, 4)}\n`, version }));
/** `public/lang/<id>.json`: cada texto con su traducción. */
export async function openTexts(id: string): Promise<{ texts: Record<string, string>; version: string | null }> {
    const { text, version } = await request<{ text: string; version: string | null }>(at('lang', id));
    return { texts: JSON.parse(text), version };
}
export const saveTexts = (id: string, texts: Record<string, string>, version: string | null) =>
    request<{ version: string }>(at('lang', id), json('PUT', { text: `${JSON.stringify(texts, null, 4)}\n`, version }));
/** Sube una ilustración a `public/assets/cg/` y devuelve su ruta desde `public/assets/`. */
export const uploadCg = async (name: string, file: Blob) =>
    (await request<{ src: string }>(at('cg', name), { method: 'PUT', body: file })).src;
/** Dónde se nombra a un personaje. */
export const characterUses = (id: string) =>
    request<{ scenes: { scene: string; poses: string[]; facts: string[] }[]; puzzles: string[] }>(at('character-uses', id));
/** Crea una carpeta en `public/assets/sprites/`. */
export const createSpriteFolder = (path: string) => request(at('sprite-folder', path), { method: 'PUT' });
/** Sube una imagen a `public/assets/sprites/<carpeta>/`. */
export const uploadSprite = (path: string, file: Blob) => request(at('sprite', path), { method: 'PUT', body: file });

/** Guarda una grabación en `public/assets/audio/voice/`. */
export const uploadVoice = (name: string, file: Blob, replace = false) =>
    request(at('voice', name), { method: 'PUT', body: file, headers: replace ? { 'X-Replace': '1' } : {} });
export const deleteVoice = (name: string) => request(at('voice', name), { method: 'DELETE' });

/** Sube una imagen a `public/assets/puzzles/` y devuelve su ruta desde `public/assets/`. */
export const uploadImage = async (name: string, file: File) =>
    (await request<{ src: string }>(at('image', name), { method: 'PUT', body: file })).src;
