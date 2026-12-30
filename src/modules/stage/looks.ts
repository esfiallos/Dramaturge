// src/modules/stage/looks.ts — qué cantidad de cada filtro pide el guion. Puro: lo pinta lookFilter.ts.

import type { FilterKind } from '../../core/parser/Instruction.ts';

/** Cuánto hay de cada cosa, de 0 a 1, y el color del tinte. */
export interface LookAmounts { desaturate: number; sepia: number; tint: number; glitch: number; r: number; g: number; b: number }

export const NO_LOOK: Readonly<LookAmounts> = { desaturate: 0, sepia: 0, tint: 0, glitch: 0, r: 1, g: 1, b: 1 };

/** Lo que pide el guion: un filtro y, si es un tinte, su color. */
export interface Look { kind: FilterKind; color?: string }

/** `#304080` o `#348`, en fracciones. */
export function colorParts(color: string): Pick<LookAmounts, 'r' | 'g' | 'b'> {
    const digits = color.slice(1);
    const [r, g, b] = (digits.length === 3 ? [...digits].map((digit) => digit + digit) : digits.match(/../g) ?? [])
        .map((pair) => parseInt(pair, 16) / 255);
    return { r, g, b };
}

/** Cantidades a las que hay que llegar. Al quitar un tinte, su color no cambia por el camino. */
export function lookGoal(look: Look | null): Partial<LookAmounts> {
    return {
        desaturate: 0, sepia: 0, tint: 0, glitch: 0,
        ...(look && { [look.kind]: 1 }), ...(look?.kind === 'tint' && look.color && colorParts(look.color)),
    };
}
