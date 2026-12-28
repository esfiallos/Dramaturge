// dev/characters/rules.ts — qué hace válido a un personaje, y los datos que se deducen solos.
// Funciones puras, con tests en tests/characters.test.ts.

import type { CharacterData } from '../../src/core/models/Character.ts';
import { SLOT_X } from '../../src/core/stagePosition.ts';
import type { Project } from '../project.ts';
import { toName } from '../shared/drop.ts';

export const SPRITES = '/assets/sprites/';

export interface PoseDraft { alias: string; file: string }
/** `field`: `name`, `id`, `folder`, `voicePrefix`, `poses` o `poses.0`. */
export interface Problem { field: string; message: string }

type Known = Pick<Project, 'characters' | 'voices' | 'sprites'>;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const withoutExtension = (file: string) => file.replace(/\.(webp|png|jpe?g)$/i, '');

export const folderOf = (basePath: string) =>
    basePath.startsWith(SPRITES) ? basePath.slice(SPRITES.length).replace(/\/$/, '') : basePath;
export const pathOf = (folder: string) => (folder.startsWith('/') ? folder : `${SPRITES}${folder}/`);

/** Nombres de imagen de una carpeta, sin extensión. */
export const imagesIn = (folder: string, sprites: string[]) =>
    sprites.filter((path) => path.startsWith(`${folder}/`)).map((path) => path.slice(folder.length + 1));
/** Por qué no se puede crear esa carpeta, o null. */
export function folderProblem(path: string, known: string[]): string | null {
    if (!/^[\w-]+(\/[\w-]+)*$/.test(path)) return 'Usa letras sin tilde, números, guiones y / para las subcarpetas. Ejemplo: valeria/uniforme';
    const existing = known.find((folder) => same(folder, path));
    return existing ? `Ya existe la carpeta ${existing}: elígela en la lista.` : null;
}

export const takesWith = (prefix: string, voices: string[]) =>
    (prefix ? voices.filter((name) => new RegExp(`^${prefix}[^_]+\\.\\w+$`, 'i').test(name)) : []);

/** ID y prefijo de voces a partir del nombre, sin repetir los que ya hay. */
export function derive(name: string, others: CharacterData[]): { id: string; voicePrefix: string } {
    const id = toName(name).toLowerCase().replace(/^_+|_+$/g, '');
    const letters = id.replace(/[^a-z0-9]/g, '').toUpperCase();
    const taken = (prefix: string) => others.some(({ voicePrefix }) => same(voicePrefix ?? '', prefix));
    // VAL_, y si está ocupado VALE_, VALER_… y al final VAL2_.
    for (let length = 3; length <= Math.max(letters.length, 3); length++) {
        const prefix = `${letters.slice(0, length)}_`;
        if (letters && !taken(prefix)) return { id, voicePrefix: prefix };
    }
    let count = 2;
    while (taken(`${letters.slice(0, 3)}${count}_`)) count++;
    return { id, voicePrefix: letters && `${letters.slice(0, 3)}${count}_` };
}

/** Nombre de pose a partir del archivo: `v_feliz` y `valeria-feliz` → `feliz`. */
export function aliasFor(file: string, id: string, taken: string[]): string {
    const clean = toName(withoutExtension(file).replace(/[-/]/g, '_')).toLowerCase();
    const short = clean.startsWith(`${id}_`) ? clean.slice(id.length + 1) : clean.replace(/^[a-z]_(?=.)/, '');
    let alias = short;
    for (let count = 2; taken.includes(alias); count++) alias = `${short}_${count}`;
    return alias;
}

/** `original`: cómo estaba guardado, si ya existía. */
export function problemsOf(draft: CharacterData, original: CharacterData | null, { characters, voices, sprites }: Known): Problem[] {
    const problems: Problem[] = [];
    const add = (field: string, message: string) => problems.push({ field, message });
    const others = characters.filter(({ id }) => id !== original?.id);
    const { id, name, voicePrefix } = draft;

    if (!name) add('name', 'Escribe el nombre del personaje.');
    if (!/^\w+$/.test(id)) add('id', 'Solo letras sin tilde, números y guion bajo.');
    else if (id in SLOT_X) add('id', `«${id}» es un sitio del escenario: elige otro.`);
    else if (others.some((other) => same(other.id, id))) add('id', 'Ya hay un personaje con este ID.');

    if (!/^\w+$/.test(voicePrefix)) add('voicePrefix', 'Solo letras sin tilde, números y guion bajo.');
    else {
        const owner = others.find((other) => same(other.voicePrefix ?? '', voicePrefix));
        if (owner) add('voicePrefix', `Ya lo usa ${owner.name}: sus voces se mezclarían.`);
    }
    const takes = original ? takesWith(original.voicePrefix, voices).length : 0;
    if (takes && voicePrefix !== original!.voicePrefix) {
        add('voicePrefix', `Hay ${takes === 1 ? '1 grabación' : `${takes} grabaciones`} con ${original!.voicePrefix}: si lo cambias, dejarían de sonar.`);
    }

    if (!/^\/.*\/$/.test(draft.basePath)) add('folder', 'Elige una carpeta.');
    const folder = folderOf(draft.basePath);
    const images = imagesIn(folder, sprites);
    if (draft.poses.length === 0) add('poses', 'Añade al menos una pose: sin ninguna, no puede salir en escena.');
    draft.poses.forEach((pose, index) => {
        const { alias, file } = pose as PoseDraft;
        const field = `poses.${index}`;
        if (!alias) add(field, 'Ponle un nombre a esta pose.');
        else if (!/^\w+$/.test(alias)) add(field, 'El nombre solo puede tener letras sin tilde, números y guion bajo.');
        else if (draft.poses.findIndex((other) => other!.alias === alias) < index) add(field, `Ya hay otra pose «${alias}».`);
        else if (!file) add(field, 'Elige su imagen.');
        else if (!folder.startsWith('/') && !images.includes(withoutExtension(file))) add(field, `No existe la imagen «${file}» en la carpeta ${folder}.`);
    });
    return problems;
}
