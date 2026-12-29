// src/core/anchor.ts — por dónde sigue una partida si el guion cambió desde que se guardó. Puro.
//
// La partida guarda una huella de cada instrucción de su escena. Al cargar se comparan
// con las del guion de ahora: lo que no cambió sirve para situar lo demás.

import type { Instruction } from './parser/Instruction.ts';

/** Datos que cambian sin que cambie lo que ocurre: la posición y la voz. */
const IGNORED = new Set(['line', 'targetIndex', 'vo']);
/** Más comparaciones que estas (dos escenas de 2000 instrucciones sin nada en común) no se hacen. */
const MAX_CELLS = 4_000_000;

/** FNV-1a: corta y rápida. No hace falta que sea segura. */
function hash(text: string): string {
    let value = 0x811c9dc5;
    for (let index = 0; index < text.length; index++) value = Math.imul(value ^ text.charCodeAt(index), 0x01000193);
    return (value >>> 0).toString(36);
}

/** Una frase es la misma aunque su personaje cambie de pose. El tipo va delante, a la vista. */
const markOf = (instruction: Instruction): string => {
    const { type } = instruction;
    const content = type === 'DIALOGUE' ? `${instruction.actor} ${instruction.text}`
        : JSON.stringify(instruction, (key, value) => (IGNORED.has(key) ? undefined : value));
    return `${type}.${hash(content)}`;
};

/** Huellas de una escena, en una sola cadena: es lo que se guarda. */
export const marksOf = (instructions: Instruction[]): string => instructions.map(markOf).join(' ');

/** Con qué se recuerda cada instrucción leída: lo que dice y, si se repite en la escena, qué vez es. */
export function readingIds(marks: string): string[] {
    const times = new Map<string, number>();
    return (marks ? marks.split(' ') : []).map((mark) => {
        const time = (times.get(mark) ?? 0) + 1;
        times.set(mark, time);
        const id = mark.slice(mark.indexOf('.') + 1);
        return time === 1 ? id : `${id}~${time}`;
    });
}

export interface Place {
    index: number;
    /** False si lo que se leía ya no está: es el sitio más cercano. */
    exact: boolean;
}

/** Dónde queda en el guion de ahora la instrucción `index` del guion guardado. Sin huellas, donde estaba. */
export function relocate(savedMarks: string | null | undefined, currentMarks: string, index: number): Place {
    const now = currentMarks ? currentMarks.split(' ') : [];
    const inside = (at: number) => Math.max(0, Math.min(at, now.length));
    if (!savedMarks) return { index: inside(index), exact: index <= now.length };
    if (savedMarks === currentMarks) return { index: inside(index), exact: true };

    const old = savedMarks.split(' ');
    const pairs = align(old, now);
    if (index < old.length && pairs[index] >= 0) return { index: pairs[index], exact: true };

    // Entre lo que no cambió antes y después.
    let before = index - 1;
    while (before >= 0 && pairs[before] < 0) before--;
    let after = index + 1;
    while (after < old.length && pairs[after] < 0) after++;
    const start = before < 0 ? 0 : pairs[before] + 1;
    const end = after < old.length ? pairs[after] : now.length;
    // Se había acabado el guion: sigue por lo que se haya añadido al final.
    if (index >= old.length) return { index: start, exact: before === old.length - 1 };

    const at = Math.min(start + index - before - 1, end);
    // Mismo número de instrucciones y mismo tipo: es la misma, corregida.
    const corrected = end - start === after - before - 1 && typeOf(now[at]) === typeOf(old[index]);
    return { index: at, exact: corrected };
}

const typeOf = (mark: string | undefined) => mark?.split('.')[0];

/** Para cada huella de `old`, su posición en `now`, o -1: la subsecuencia común más larga. */
function align(old: string[], now: string[]): number[] {
    const pairs = new Array<number>(old.length).fill(-1);
    let head = 0;
    while (head < old.length && head < now.length && old[head] === now[head]) pairs[head] = head++;
    let tail = 0;
    while (tail < old.length - head && tail < now.length - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) {
        tail++;
        pairs[old.length - tail] = now.length - tail;
    }
    const rows = old.length - head - tail;
    const columns = now.length - head - tail;
    if (!rows || !columns || rows * columns > MAX_CELLS) return pairs;

    // Números en vez de textos: se comparan millones de veces.
    const ids = new Map<string, number>();
    const idOf = (mark: string) => ids.get(mark) ?? (ids.set(mark, ids.size), ids.size - 1);
    const left = Uint32Array.from(old.slice(head, head + rows), idOf);
    const right = Uint32Array.from(now.slice(head, head + columns), idOf);

    const width = columns + 1;
    const best = new Uint16Array((rows + 1) * width);
    for (let row = rows - 1; row >= 0; row--) {
        for (let column = columns - 1; column >= 0; column--) {
            best[row * width + column] = left[row] === right[column]
                ? best[(row + 1) * width + column + 1] + 1
                : Math.max(best[(row + 1) * width + column], best[row * width + column + 1]);
        }
    }
    for (let row = 0, column = 0; row < rows && column < columns;) {
        if (left[row] === right[column]) pairs[head + row++] = head + column++;
        else if (best[(row + 1) * width + column] >= best[row * width + column + 1]) row++;
        else column++;
    }
    return pairs;
}
