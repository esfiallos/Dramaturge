// src/core/conditions.ts — ¿se cumple una condición en esta partida? La usan `if`, `option` y los finales.

import type { ComparisonOp, Condition, Rule, Test, TestLeaf } from './parser/Instruction.ts';
import type { GameState } from './State.ts';

export type { Rule };

/** Convierte un valor a su tipo nativo para comparar. */
function coerceToNativeType(rawValue: unknown): unknown {
    if (rawValue === 'true')  return true;
    if (rawValue === 'false') return false;
    if (rawValue === '')      return '';
    const asNumber = Number(rawValue);
    return Number.isNaN(asNumber) ? rawValue : asNumber;
}

function compare(left: unknown, op: ComparisonOp, right: unknown): boolean {
    switch (op) {
        case '==': return left == right;
        case '!=': return left != right;
        case '>':  return Number(left) >  Number(right);
        case '<':  return Number(left) <  Number(right);
        case '>=': return Number(left) >= Number(right);
        case '<=': return Number(left) <= Number(right);
        default: {
            const unknownOp: never = op;
            console.warn(`[Condición] Operador desconocido: "${unknownOp as string}"`);
            return false;
        }
    }
}

export function ruleHolds(rule: Rule, state: Pick<GameState, 'getFlag' | 'hasItem' | 'score'>): boolean {
    switch (rule.type) {
        case 'IF_INVENTORY': return state.hasItem(rule.item);
        case 'IF_FLAG':      return compare(coerceToNativeType(state.getFlag(rule.key, null)), rule.op, coerceToNativeType(rule.value));
        case 'IF_SCORE':     return compare(state.score, rule.op, Number(rule.value));
        default: {
            // Si se añade un tipo a Rule sin evaluarlo aquí, no compila.
            const unhandled: never = rule;
            console.warn(`[Condición] Tipo desconocido: "${(unhandled as Rule).type}"`);
            return false;
        }
    }
}

type Known = Pick<GameState, 'getFlag' | 'hasItem' | 'score' | 'coins'>;

export function testHolds(test: Test, state: Known): boolean {
    switch (test.type) {
        case 'AND':      return test.tests.every((part) => testHolds(part, state));
        case 'OR':       return test.tests.some((part) => testHolds(part, state));
        case 'NOT':      return !testHolds(test.test, state);
        case 'FLAG_ON':  return Boolean(state.getFlag(test.key, false));
        case 'IF_COINS': return compare(state.coins, test.op, Number(test.value));
        default:         return ruleHolds(test, state);
    }
}

/** La de un guion. Mal escrita no se cumple nunca. */
export const conditionHolds = (condition: Condition, state: Known): boolean =>
    (condition.type === 'IF_TEST' ? condition.test !== null && testHolds(condition.test, state) : ruleHolds(condition, state));

/** Las piezas de una condición, sin repetir su estructura. */
export function leavesOf(test: Test): TestLeaf[] {
    if (test.type === 'AND' || test.type === 'OR') return test.tests.flatMap(leavesOf);
    if (test.type === 'NOT') return leavesOf(test.test);
    return [test as TestLeaf];
}

/** Una condición en palabras; `leaf` dice cada pieza. */
export function testText(test: Test, leaf: (leaf: TestLeaf) => string): string {
    const part = (inner: Test) => (inner.type === 'AND' || inner.type === 'OR' ? `(${testText(inner, leaf)})` : testText(inner, leaf));
    switch (test.type) {
        case 'AND': return test.tests.map(part).join(' y ');
        case 'OR':  return test.tests.map(part).join(' o ');
        case 'NOT': return `no ${part(test.test)}`;
        default:    return leaf(test);
    }
}
