// src/core/conditions.ts — ¿se cumple una condición en esta partida? La usan `if`, `option` y los finales.

import type { ComparisonOp, Condition } from './parser/Instruction.ts';
import type { GameState } from './State.ts';

type WithoutLine<T> = T extends unknown ? Omit<T, 'line'> : never;
/** Una condición, venga de un guion o de `endings.json`. */
export type Rule = WithoutLine<Condition>;

/** Convierte un valor a su tipo nativo para comparar. */
function coerceToNativeType(rawValue: unknown): unknown {
    if (rawValue === 'true')  return true;
    if (rawValue === 'false') return false;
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
            // Si se añade un tipo a Condition sin evaluarlo aquí, no compila.
            const unhandled: never = rule;
            console.warn(`[Condición] Tipo desconocido: "${(unhandled as Rule).type}"`);
            return false;
        }
    }
}
