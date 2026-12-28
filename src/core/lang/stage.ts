// src/core/lang/stage.ts — quién está en escena en cada punto del guion.
//
// Se sigue el guion por todos sus caminos: tras una condición está en escena
// quien haya entrado por alguno. Así solo falta quien no puede estar.

import type { Statement } from '../parser/Parser.ts';

/**
 * Personajes en escena antes de cada instrucción. Hay un elemento más: cómo queda al final.
 *
 * @param carried Quienes pueden seguir en pantalla desde la escena anterior.
 */
export function stageBefore(statements: Statement[], carried: readonly string[] = []): ReadonlySet<string>[] {
    let present: ReadonlySet<string> = new Set(carried);
    const moments = [present];
    /** Por cada `if` abierto: cómo se llegó y cómo acabó su primera rama. */
    const open: { start: ReadonlySet<string>; then?: ReadonlySet<string> }[] = [];

    for (const { instruction } of statements) {
        const { type } = instruction;
        if (type === 'SPRITE_SHOW') present = new Set([...present, instruction.actor]);
        else if (type === 'SPRITE_HIDE') present = new Set([...present].filter((id) => id !== instruction.actor));
        else if (type.startsWith('IF_')) open.push({ start: present });
        else if (type === 'ELSE' && open.length) {
            open.at(-1)!.then = present;
            present = open.at(-1)!.start;
        } else if (type === 'ENDIF' && open.length) {
            const { start, then } = open.pop()!;
            present = new Set([...(then ?? start), ...present]);
        }
        moments.push(present);
    }
    return moments;
}

/** A quién necesita ver en escena la instrucción. Hablar no lo exige: se puede hablar sin estar a la vista. */
export function needsOnStage({ instruction }: Statement, actors: readonly string[]): string | null {
    if (instruction.type === 'SPRITE_HIDE' || instruction.type === 'SPRITE_MOVE') return instruction.actor;
    if (instruction.type === 'CAMERA_ZOOM' && instruction.target && actors.includes(instruction.target)) return instruction.target;
    return null;
}
