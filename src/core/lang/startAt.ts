// src/core/lang/startAt.ts — «Probar desde aquí»: qué hay que preparar para empezar a mitad de una escena.

import type { Statement } from '../parser/Parser.ts';
import { formatInstruction, valuesOf, type Values, type WritableType } from './format.ts';

/** Lo que deja huella en escena o en la partida. Lo demás no hace falta repetirlo. */
const LASTING = new Set<string>([
    'PAWN_LOAD', 'SPRITE_SHOW', 'SPRITE_HIDE', 'SPRITE_MOVE', 'BG_CHANGE', 'BG_MOTION', 'FX_VIGNETTE', 'FRAME', 'MOOD',
    'CARD', 'REVEAL', // abren la ficha; al preparar la escena la tarjeta no se ve
    'CAMERA_ZOOM', 'CAMERA_PAN', 'CAMERA_ROLL', 'CAMERA_RESET',
    'SET_FLAG', 'INVENTORY_ADD', 'INVENTORY_REMOVE',
]);

const isIf = (type: string) => type.startsWith('IF_');

/**
 * Guion que deja la escena como estaría en `line`, y la línea por la que seguir.
 * De las condiciones anteriores se supone que se cumplieron; si se empieza
 * dentro de un `else`, que no se cumplió esa.
 */
export function startAt(statements: Statement[], line: number): { prologue: string; line: number } {
    let index = statements.findIndex(({ endLine, instruction }) =>
        endLine >= line && !['COMMENT', 'ELSE', 'ENDIF', 'END'].includes(instruction.type));
    if (index === -1) return { prologue: '', line: 0 };

    // Dentro de un `parallel` se empieza por el bloque entero.
    for (let i = index; i >= 0 && statements[i].instruction.type !== 'END'; i--) {
        if (statements[i].instruction.type === 'PARALLEL') { index = i; break; }
    }
    const target = statements[index];

    const before = branchTaken(statements, index);
    const prologue: { type: WritableType; values: Values }[] = [];
    for (const { instruction } of before) {
        const { type } = instruction;
        if (type === 'DIALOGUE') {
            // Al hablar cambia la pose: se recuerda en su última entrada.
            const entrance = prologue.findLast((item) => item.type === 'SPRITE_SHOW' && item.values.actor === instruction.actor);
            if (entrance) entrance.values.pose = instruction.pose;
        } else if (LASTING.has(type) || (type === 'AUDIO' && instruction.audioType === 'bgm')) {
            prologue.push({ type: type as WritableType, values: valuesOf(instruction) });
        }
    }
    return {
        prologue: prologue.map(({ type, values }) => formatInstruction(type, values)).join('\n'),
        line: target.line,
    };
}

/** Instrucciones anteriores a `index`, sin las ramas que no se recorren para llegar. */
function branchTaken(statements: Statement[], index: number): Statement[] {
    const taken: Statement[] = [];
    /** Por cada `if` abierto, cuántas instrucciones había antes de él. */
    const open: { start: number; elseBranch: Statement[] | null }[] = [];

    for (const statement of statements.slice(0, index)) {
        const { type } = statement.instruction;
        if (isIf(type)) {
            open.push({ start: taken.length, elseBranch: null });
        } else if (type === 'ELSE' && open.length) {
            // Se guarda la primera rama; vuelve si el bloque se cierra antes del destino.
            open.at(-1)!.elseBranch = taken.splice(open.at(-1)!.start);
        } else if (type === 'ENDIF' && open.length) {
            const { start, elseBranch } = open.pop()!;
            if (elseBranch) taken.splice(start, taken.length, ...elseBranch);
        } else {
            taken.push(statement);
        }
    }
    return taken;
}
