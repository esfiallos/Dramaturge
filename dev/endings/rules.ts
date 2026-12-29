// dev/endings/rules.ts — reglas de los finales del taller: qué se puede pedir y cómo se dice. Puro: sin DOM ni red.

import type { Rule } from '../../src/core/conditions.ts';
import { pickEnding, type EndingData } from '../../src/core/endings.ts';
import type { ComparisonOp } from '../../src/core/parser/Instruction.ts';
import { conditionText, COUNTERS, factOf, type Fact } from '../branches/map.ts';

export const OPERATORS: [ComparisonOp, string][] = [
    ['==', 'es'], ['!=', 'no es'], ['>=', 'es al menos'], ['<=', 'es como mucho'], ['>', 'es más de'], ['<', 'es menos de'],
];

const RESULT = /^flag:(\w+)_result$/;

/** Un dato, en palabras. `id` como en el mapa de ramas: `score`, `flag:x`, `item:x`. */
export function factLabel(id: string): string {
    if (id === 'score') return 'Puntaje';
    if (id === 'flag:puzzles_solved') return 'Acertijos resueltos';
    if (id === 'flag:puzzles_failed') return 'Acertijos fallados';
    const puzzle = RESULT.exec(id)?.[1];
    if (puzzle) return `Acierta el acertijo ${puzzle}`;
    const [kind, name] = id.split(':');
    return kind === 'item' ? `Lleva ${name}` : name;
}
export const valueLabel = (value: string) => ({ true: 'Sí', false: 'No' })[value] ?? value;

/** Datos por los que se puede preguntar: el puntaje, los contadores y lo que ponen los guiones. */
export function askable(facts: Fact[]): { id: string; values: string[] }[] {
    const own = facts.filter(({ id, sets }) => id !== 'score' && sets.length && !COUNTERS.includes(id.slice(5)));
    return [{ id: 'score', values: [] }, ...COUNTERS.map((key) => ({ id: `flag:${key}`, values: [] })), ...own.map(({ id, values }) => ({ id, values }))];
}

/** Solo números: se compara con más o menos, no se elige de una lista. */
export const isNumeric = (values: string[]) => values.every((value) => !Number.isNaN(Number(value)));

/** Regla nueva sobre un dato. */
export function ruleFor(id: string, values: string[]): Rule {
    const [kind, name] = id.split(':');
    if (kind === 'score') return { type: 'IF_SCORE', op: '>=', value: '50' };
    if (kind === 'item') return { type: 'IF_INVENTORY', item: name };
    return { type: 'IF_FLAG', key: name, op: values.length ? '==' : '>=', value: values[0] ?? '1' };
}

/** Cuándo sale, en una línea. */
export function whenText({ when = [] }: EndingData): string {
    const text = when.map(conditionText).join(' y ');
    return text ? `Si ${text}` : 'Si no sale ninguno anterior';
}

/** Datos que mira alguna regla, sin repetir. */
export const watched = (endings: EndingData[]) => [...new Set(endings.flatMap(({ when = [] }) => when.map(factOf)))];

/** El final que saldría con esos datos. Un objeto se lleva si su valor es `true`. */
export function tryEnding(endings: EndingData[], facts: Record<string, string>): EndingData | null {
    return pickEnding(endings, {
        score: Number(facts.score) || 0,
        getFlag: ((key: string) => facts[`flag:${key}`] || null) as Parameters<typeof pickEnding>[1]['getFlag'],
        hasItem: (item) => facts[`item:${item}`] === 'true',
    });
}
