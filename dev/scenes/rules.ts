// dev/scenes/rules.ts — reglas del organizador de escenas: nombre, orden, estado y quién usa cada una. Puro: sin DOM ni red.

import type { EndingData } from '../../src/core/endings.ts';
import { KParser } from '../../src/core/parser/Parser.ts';
import type { StoryMoment } from '../../src/core/story.ts';
import type { TitleVersion } from '../../src/core/titles.ts';
import { idFrom } from '../characters/rules.ts';
import { sceneLabel } from '../../src/ui/sceneLabel.ts';

export type SceneStatus = 'draft' | 'review' | 'ready';
export const STATUSES: [SceneStatus, string][] = [['draft', 'Borrador'], ['review', 'Por revisar'], ['ready', 'Lista']];
export const statusLabel = (status: SceneStatus = 'draft') => STATUSES.find(([id]) => id === status)![1];

/** Lo que se guarda en `public/scenes.json`. El orden de la lista es el de las escenas dentro de su capítulo. */
export interface SceneInfo {
    /** Ruta sin extensión: `cap01/scene_01`. */
    scene: string;
    /** Nombre para el taller. El jugador no lo ve. */
    title?: string;
    /** Sin estado, es un borrador. */
    status?: SceneStatus;
}

export const folderOf = (scene: string) => scene.split('/').slice(0, -1).join('/');
export const folderLabel = (folder: string) => (folder ? sceneLabel(folder) : 'Sin capítulo');

/** Las escenas que hay de verdad, con sus datos: primero las ordenadas a mano y detrás las nuevas. */
export function mergeScenes(files: string[], saved: SceneInfo[]): SceneInfo[] {
    const known = saved.filter(({ scene }, index) => files.includes(scene) && saved.findIndex((other) => other.scene === scene) === index);
    const names = new Set(known.map(({ scene }) => scene));
    const all = [...known, ...files.filter((scene) => !names.has(scene)).map((scene) => ({ scene }))];
    return groupScenes(all).flatMap(({ scenes }) => scenes);
}

/** Por capítulos: `cap2` va antes que `cap10`, y las escenas sueltas al final. */
export function groupScenes(scenes: SceneInfo[]): { folder: string; label: string; scenes: SceneInfo[] }[] {
    const folders = [...new Set(scenes.map(({ scene }) => folderOf(scene)))]
        .sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b, 'es', { numeric: true }));
    return folders.map((folder) => ({ folder, label: folderLabel(folder), scenes: scenes.filter(({ scene }) => folderOf(scene) === folder) }));
}

/** El nombre dentro de su capítulo. */
export const shortName = ({ scene, title }: SceneInfo) => title || sceneLabel(scene.split('/').at(-1));

/** El nombre entero de una escena, exista o no: `Capítulo 1 · El bosque`. */
export function sceneName(scenes: SceneInfo[], path: string): string {
    const title = scenes.find(({ scene }) => scene === path)?.title;
    if (!title) return sceneLabel(path);
    const folder = folderOf(path);
    return folder ? `${folderLabel(folder)} · ${title}` : title;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Las que contienen todas las palabras, en el nombre o en la ruta. Primero, las que empiezan por lo escrito. */
export function findScenes(scenes: SceneInfo[], query: string): SceneInfo[] {
    const wanted = plain(query).trim();
    if (!wanted) return scenes;
    const words = wanted.split(/\s+/);
    const rank = (info: SceneInfo) => (plain(shortName(info)).startsWith(wanted) ? 0 : plain(shortName(info)).includes(wanted) ? 1 : 2);
    return scenes
        .filter((info) => { const text = plain(`${sceneName(scenes, info.scene)} ${info.scene}`); return words.every((word) => text.includes(word)); })
        .sort((a, b) => rank(a) - rank(b));
}

/** Cambia los datos de una escena. Un campo vacío no se guarda. */
export function editScene(scenes: SceneInfo[], path: string, changes: Partial<Omit<SceneInfo, 'scene'>>): SceneInfo[] {
    return scenes.map((info) => (info.scene === path
        ? Object.fromEntries(Object.entries({ ...info, ...changes }).filter(([, value]) => value)) as unknown as SceneInfo : info));
}

/** Sube (-1) o baja (1) una escena dentro de su capítulo. */
export function moveScene(scenes: SceneInfo[], path: string, step: -1 | 1): SceneInfo[] {
    const siblings = scenes.filter(({ scene }) => folderOf(scene) === folderOf(path));
    const other = siblings[siblings.findIndex(({ scene }) => scene === path) + step];
    const from = scenes.findIndex(({ scene }) => scene === path);
    if (!other || from < 0) return scenes;
    const next = [...scenes];
    [next[from], next[scenes.indexOf(other)]] = [other, next[from]];
    return next;
}

/** Carpetas que un `goto` sabe leer: sin guiones. */
export const FOLDER = /^\w+(\/\w+)*$/;

/** Archivo para ese nombre dentro de la carpeta, sin pisar otro. Vacío si el nombre no tiene letras ni números. */
export function pathFor(name: string, folder: string, taken: string[]): string {
    const prefix = folder ? `${folder}/` : '';
    const id = idFrom(name, taken.filter((path) => folderOf(path) === folder).map((path) => path.slice(prefix.length).toLowerCase()));
    return id && `${prefix}${id}`;
}

/** El guion con sus `goto` a `from` cambiados por `to`. Solo los de verdad: no toca textos ni notas. */
export function renameInScript(text: string, from: string, to: string): string {
    if (!text.includes(from)) return text;
    const lines = text.split('\n');
    for (const { instruction, line } of new KParser().outline(text.replace(/\r\n/g, '\n'))) {
        if (instruction.type === 'GOTO' && instruction.target === from) lines[line] = lines[line].replace(from, to);
    }
    return lines.join('\n');
}

/** Nombres antiguos tras un cambio más: todos llevan al de ahora, y el nuevo deja de ser antiguo. */
export function addMove(moved: Record<string, string>, from: string, to: string): Record<string, string> {
    const next = Object.entries({ ...moved, [from]: to }).map(([old, now]) => [old, now === from ? to : now]);
    return Object.fromEntries(next.filter(([old]) => old !== to));
}

export interface UseSources {
    /** Primera escena de la novela. */
    start: string;
    scripts: { scene: string; text: string }[];
    titles: Pick<TitleVersion, 'name' | 'when'>[];
    moments: Pick<StoryMoment, 'title' | 'when'>[];
    endings: Pick<EndingData, 'name' | 'scene'>[];
}

/** Todo lo que dejaría de funcionar si la escena no estuviera, en palabras. */
export function sceneUses(path: string, { start, scripts, titles, moments, endings }: UseSources): string[] {
    const parser = new KParser();
    return [
        ...(path === start ? ['Es la primera escena de la novela'] : []),
        ...scripts.filter(({ scene }) => scene !== path).flatMap(({ scene, text }) => parser.outline(text)
            .filter(({ instruction }) => instruction.type === 'GOTO' && instruction.target === path)
            .map(({ line }) => `Se llega desde ${scene}, línea ${line + 1}`)),
        ...endings.filter(({ scene }) => scene === path).map(({ name }) => `Cuenta el final «${name}»`),
        ...titles.filter(({ when }) => when?.scene === path).map(({ name }) => `La portada «${name}» sale al llegar a ella`),
        ...moments.filter(({ when }) => when?.scene === path).map(({ title }) => `El momento «${title}» se teje al llegar a ella`),
    ];
}
