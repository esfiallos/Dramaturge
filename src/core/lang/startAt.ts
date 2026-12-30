// src/core/lang/startAt.ts — «Probar desde aquí»: qué hay que preparar para empezar a mitad de una escena.

import type { Statement } from '../parser/Parser.ts';
import { formatInstruction, valuesOf, type Values, type WritableType } from './format.ts';

/** Lo que deja huella en escena o en la partida. Lo demás no hace falta repetirlo. */
const LASTING = new Set<string>([
    'PAWN_LOAD', 'SPRITE_SHOW', 'SPRITE_HIDE', 'SPRITE_MOVE', 'BG_CHANGE', 'BG_MOTION', 'CG_SHOW', 'CG_HIDE', 'FILTER', 'FX_VIGNETTE', 'FRAME', 'MOOD', 'WEATHER', 'TEXT_MODE',
    'CARD', 'REVEAL', // abren la ficha; al preparar la escena la tarjeta no se ve
    'CAMERA_ZOOM', 'CAMERA_PAN', 'CAMERA_ROLL', 'CAMERA_RESET',
    'AUDIO_STOP', 'ACT', 'SET_FLAG', 'ADD_VALUE', 'INVENTORY_ADD', 'INVENTORY_REMOVE', 'COINS',
]);

const isIf = (type: string) => type.startsWith('IF_');

/**
 * Guion que deja la escena como estaría en `line`, y la línea por la que seguir.
 * De las condiciones anteriores se supone que se cumplieron; si se empieza
 * dentro de un `else`, que no se cumplió esa. De las elecciones, que se tomó la
 * primera opción, o aquella en la que se empieza.
 */
export function startAt(statements: Statement[], line: number): { prologue: string; line: number } {
    let index = statements.findIndex(({ endLine, instruction }) =>
        endLine >= line && !['COMMENT', 'ELSE', 'ELIF', 'ENDIF', 'END', 'OPTION', 'ENDCHOICE', 'ENDDUEL'].includes(instruction.type));
    if (index === -1) return { prologue: '', line: 0 };

    // Dentro de un `parallel` se empieza por el bloque entero.
    for (let i = index; i >= 0 && statements[i].instruction.type !== 'END'; i--) {
        if (statements[i].instruction.type === 'PARALLEL') { index = i; break; }
    }
    // Un duelo, igual: siempre desde el principio.
    const duel = duelAround(statements, index);
    if (duel !== -1) index = duel;
    const target = statements[index];

    const before = branchTaken(statements, index);
    const prologue: { type: WritableType; values: Values }[] = [];
    for (const { instruction, line: at } of before) {
        const { type } = instruction;
        // Los gestos de un duelo se quedan en él.
        if (type === 'DIALOGUE' && duelAround(statements, statements.findIndex((s) => s.line === at)) !== -1) continue;
        if (type === 'DIALOGUE') {
            // Al hablar cambia la pose: se recuerda en su última entrada.
            const entrance = prologue.findLast((item) => item.type === 'SPRITE_SHOW' && item.values.actor === instruction.actor);
            if (entrance) entrance.values.pose = instruction.pose;
        } else if (type === 'INPUT') {
            // No se pregunta otra vez: vale su respuesta por defecto.
            prologue.push({ type: 'SET_FLAG', values: { key: instruction.key, value: instruction.fallback ?? '…' } });
        } else if (LASTING.has(type) || (type === 'AUDIO' && (instruction.audioType === 'bgm' || instruction.action === 'loop'))) {
            prologue.push({ type: type as WritableType, values: valuesOf(instruction) });
        }
    }
    return {
        prologue: prologue.map(({ type, values }) => formatInstruction(type, values)).join('\n'),
        line: target.line,
    };
}

/** Posición del duelo que contiene la línea `index`; -1 si está fuera de todos. */
export function duelAround(statements: Statement[], index: number): number {
    const at = statements.findLastIndex(({ instruction: { type } }, i) => i < index && (type === 'DUEL' || type === 'ENDDUEL'));
    return statements[at]?.instruction.type === 'DUEL' && statements[index]?.instruction.type !== 'ENDDUEL' ? at : -1;
}

/** Instrucciones anteriores a `index`, sin las ramas que no se recorren para llegar. */
function branchTaken(statements: Statement[], index: number): Statement[] {
    const taken: Statement[] = [];
    /** Por cada bloque abierto: cuántas instrucciones había antes de él y su primera rama, si ya va por otra. */
    const open: { start: number; first: Statement[] | null; hasBranch: boolean }[] = [];

    for (const statement of statements.slice(0, index)) {
        const { type } = statement.instruction;
        if (isIf(type)) {
            open.push({ start: taken.length, first: null, hasBranch: true });
        } else if (type === 'CHOICE') {
            open.push({ start: taken.length, first: null, hasBranch: false });
        } else if ((type === 'ELSE' || type === 'ELIF' || type === 'OPTION') && open.length) {
            // Se guarda la primera rama; vuelve si el bloque se cierra antes del destino.
            const block = open.at(-1)!;
            const branch = taken.splice(block.start);
            if (block.hasBranch) block.first ??= branch;
            block.hasBranch = true;
        } else if ((type === 'ENDIF' || type === 'ENDCHOICE') && open.length) {
            const { start, first } = open.pop()!;
            if (first) taken.splice(start, taken.length, ...first);
        } else {
            taken.push(statement);
        }
    }
    return taken;
}
