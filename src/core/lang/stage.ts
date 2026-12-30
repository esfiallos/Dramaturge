// src/core/lang/stage.ts — quién está en escena en cada punto del guion.
//
// Se sigue el guion por todos sus caminos: tras una condición o una elección está en escena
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
    /** Por cada bloque abierto: cómo se llegó y cómo acabó cada rama anterior. */
    const open: { start: ReadonlySet<string>; ends: ReadonlySet<string>[]; hasBranch: boolean; hasElse?: boolean }[] = [];

    for (const { instruction } of statements) {
        const { type } = instruction;
        if (type === 'SPRITE_SHOW') present = new Set([...present, instruction.actor]);
        else if (type === 'SPRITE_HIDE') present = new Set([...present].filter((id) => id !== instruction.actor));
        else if (type.startsWith('IF_')) open.push({ start: present, ends: [], hasBranch: true });
        else if (type === 'CHOICE') open.push({ start: present, ends: [], hasBranch: false });
        else if ((type === 'ELSE' || type === 'ELIF' || type === 'OPTION') && open.length) {
            const block = open.at(-1)!;
            if (type === 'ELSE') block.hasElse = true;
            if (block.hasBranch) block.ends.push(present);
            block.hasBranch = true;
            present = block.start;
        } else if ((type === 'ENDIF' || type === 'ENDCHOICE') && open.length) {
            const { start, ends, hasElse } = open.pop()!;
            // Un `if` sin `else` puede no cumplirse.
            if (type === 'ENDIF' && !hasElse) ends.push(start);
            present = new Set([...ends.flatMap((end) => [...end]), ...present]);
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
