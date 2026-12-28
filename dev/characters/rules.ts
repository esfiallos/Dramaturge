// dev/characters/rules.ts — qué hace válido a un personaje, y los datos que se deducen solos.
// Funciones puras, con tests en tests/characters.test.ts.

import type { CharacterData, CharacterFact } from '../../src/core/models/Character.ts';
import { SLOT_X } from '../../src/core/stagePosition.ts';
import type { Project } from '../project.ts';
import { toName } from '../shared/drop.ts';

export const SPRITES = '/assets/sprites/';

export interface PoseDraft { alias: string; file: string }
/** `field`: `name`, `id`, `voicePrefix`, `poses`, `poses.0` o `facts.0`. */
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

/** Estilos de un personaje: las subcarpetas de la suya. `valeria/uniforme` → `uniforme`. */
export const stylesIn = (folder: string, folders: string[]) => imagesIn(folder, folders);
/** Estilo de una imagen: `uniforme/feliz` → `uniforme`. Vacío: la carpeta del personaje. */
export const styleOf = (file: string) => file.slice(0, Math.max(file.lastIndexOf('/'), 0));
/** Nombre de carpeta para un estilo: `De gala` → `de_gala`. */
export const styleName = (text: string) => toName(text, /[^\w-]/g).toLowerCase();
/** Por qué no se puede crear ese estilo, o null. */
export function styleProblem(text: string, styles: string[]): string | null {
    const name = styleName(text);
    if (!name) return 'Escribe un nombre, con alguna letra o número.';
    return styles.some((style) => same(style, name)) ? 'Ya tiene un estilo con ese nombre.' : null;
}

/** De quién es ya esa carpeta, una de dentro o la que la contiene. */
export function ownerOf(folder: string, others: CharacterData[]): CharacterData | undefined {
    const inside = (a: string, b: string) => `${a}/`.toLowerCase().startsWith(`${b}/`.toLowerCase());
    return others.find(({ basePath }) => inside(folder, folderOf(basePath)) || inside(folderOf(basePath), folder));
}

export const takesWith = (prefix: string, voices: string[]) =>
    (prefix ? voices.filter((name) => new RegExp(`^${prefix}[^_]+\\.\\w+$`, 'i').test(name)) : []);

/** ID de guion a partir de un nombre, sin repetir. */
export function idFrom(name: string, taken: string[]): string {
    const base = toName(name).toLowerCase().replace(/^_+|_+$/g, '');
    let id = base;
    for (let count = 2; base && taken.includes(id); count++) id = `${base}_${count}`;
    return id;
}

/** Lo que se guarda de la ficha: sin campos vacíos. */
export function dossierOf(role: string, about: string, facts: CharacterFact[]): Pick<CharacterData, 'role' | 'about' | 'facts'> {
    const written = facts.map(({ id, label, text, secret }) => 
        ({ id, label: label.trim(), text: text.trim(), ...(secret && { secret }) }));
    return {
        ...(role.trim() && { role: role.trim() }), ...(about.trim() && { about: about.trim() }), ...(written.length && { facts: written }),
    };
}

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
    else if (!original) {
        // La carpeta de uno nuevo sale de su ID: no puede ser la de otro.
        const owner = ownerOf(folderOf(draft.basePath), others);
        if (owner) add('id', `La carpeta ${folderOf(draft.basePath)} ya es de ${owner.name}: elige otro ID.`);
    }

    if (!/^\w+$/.test(voicePrefix)) add('voicePrefix', 'Solo letras sin tilde, números y guion bajo.');
    else {
        const owner = others.find((other) => same(other.voicePrefix ?? '', voicePrefix));
        if (owner) add('voicePrefix', `Ya lo usa ${owner.name}: sus voces se mezclarían.`);
    }
    const takes = original ? takesWith(original.voicePrefix, voices).length : 0;
    if (takes && voicePrefix !== original!.voicePrefix) {
        add('voicePrefix', `Hay ${takes === 1 ? '1 grabación' : `${takes} grabaciones`} con ${original!.voicePrefix}: si lo cambias, dejarían de sonar.`);
    }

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
    draft.facts?.forEach(({ id, label, text }, index) => {
        if (!label || !id) add(`facts.${index}`, 'Ponle un nombre a este dato.');
        else if (!text) add(`facts.${index}`, 'Escribe lo que leerá el jugador.');
    });
    return problems;
}
