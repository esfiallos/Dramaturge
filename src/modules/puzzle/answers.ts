// src/modules/puzzle/answers.ts — ¿es correcta la respuesta?

import { ALPHABET, plain } from './ciphers.ts';
import { customAnswers } from './plugins.ts';
import type { AnswerOf, AnswerSpec, PuzzleAnswer } from './types.ts';

/** Ignora mayúsculas, tildes, signos de los extremos y espacios de más. */
export const normalize = (text: unknown) => plain(String(text)).replace(/\s+/g, ' ').replace(/^[\s¿?¡!.,;:"«»]+|[\s¿?¡!.,;:"«»]+$/g, '');

/** `1.200` no es mil doscientos: el punto y la coma son decimales. */
export const toNumber = (text: string) => (/^-?\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : NaN);

const sameTexts = (given: unknown, expected: string[]) => Array.isArray(given) && given.length === expected.length
    && expected.every((text, i) => normalize(given[i]) === normalize(text));

export const isBlank = (cell: string) => cell.startsWith('?');
export const blanksOf = ({ cells }: AnswerOf<'grid'>) => cells.flat().filter(isBlank).map((cell) => cell.slice(1));

export const wheelSymbols = ({ wheels, symbols }: AnswerOf<'lock'>): string[] =>
    wheels === 'digits' ? [...'0123456789'] : wheels === 'letters' ? ALPHABET : [...new Set([...(symbols ?? '').replace(/[\s\uFE0F]/g, '')])];

export function isCorrect(spec: AnswerSpec, answer: PuzzleAnswer): boolean {
    if (answer === null) return false;
    switch (spec.type) {
        case 'choice':
            return Array.isArray(answer) && answer.length === spec.correct.length
                && spec.correct.every((index) => (answer as number[]).includes(index));
        case 'text':    return spec.accept.some((accepted) => normalize(accepted) === normalize(answer));
        case 'number':  return toNumber(String(answer)) === toNumber(spec.value);
        case 'letters': return normalize(answer) === normalize(spec.word);
        case 'lock':    return answer === spec.code;
        case 'order':   return sameTexts(answer, spec.items);
        case 'match':   return sameTexts(answer, spec.pairs.map(({ right }) => right));
        case 'grid':    return sameTexts(answer, blanksOf(spec));
        case 'point': {
            const { x, y } = answer as { x: number; y: number };
            return spec.zones.some((zone) => x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h);
        }
        case 'item':    return answer === spec.item;
        default:        return customAnswers.get((spec as AnswerSpec).type)?.isCorrect(spec, answer) ?? false;
    }
}

/** Desordena siempre igual para el mismo contenido, y nunca lo deja como estaba (si se puede). */
export function shuffled<T>(items: readonly T[]): T[] {
    const result = [...items];
    let seed = [...JSON.stringify(items)].reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) >>> 0, 7);
    for (let i = result.length - 1; i > 0; i--) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        const j = (seed >>> 16) % (i + 1);
        [result[i], result[j]] = [result[j], result[i]];
    }
    if (result.every((item, i) => item === items[i])) result.push(result.shift()!);
    return result;
}
