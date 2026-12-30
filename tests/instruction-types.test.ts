// tests/instruction-types.test.ts
//
// DRM-012 — Garantías de tipos de las instrucciones.
// Las comprobaciones importantes ocurren en `npm run typecheck`:
// cada `@ts-expect-error` falla el typecheck si el error esperado desaparece.

import { describe, it, expect } from 'vitest';
import { KParser } from '../src/core/parser/Parser.ts';
import type {
    Instruction,
    InstructionHandlers,
    InstructionType,
} from '../src/core/parser/Instruction.ts';

/** Todos los tipos de instrucción que puede producir el parser. */
const ALL_TYPES: Record<InstructionType, true> = {
    PAWN_LOAD: true, SPRITE_SHOW: true, SPRITE_HIDE: true, SPRITE_MOVE: true,
    CAMERA_ZOOM: true, CAMERA_PAN: true, CAMERA_ROLL: true, CAMERA_SHAKE: true, CAMERA_RESET: true,
    PARALLEL: true,
    DIALOGUE: true, NARRATE: true,
    BG_CHANGE: true, BG_MOTION: true, CG_SHOW: true, CG_HIDE: true, FILTER: true, VIDEO: true, CUSTOM: true, FRAME: true, AUDIO: true, AUDIO_STOP: true, ADD_VALUE: true, INPUT: true,
    CARD: true, CARD_PLACE: true, REVEAL: true,
    WAIT: true, PUZZLE: true, CHOICE: true, DUEL: true, GOTO: true, ACT: true, ENDING: true,
    FX_SHAKE: true, FX_FLASH: true, FX_VIGNETTE: true, FX_SPLAT: true, MOOD: true, WEATHER: true, TEXT_MODE: true, NVL_CLEAR: true,
    SET_FLAG: true, INVENTORY_ADD: true, INVENTORY_REMOVE: true, COINS: true, UNLOCK: true,
    COND_JUMP: true, JUMP: true, UNKNOWN: true,
};

describe('DRM-012 — instrucciones tipadas', () => {

    it('un mapa de handlers incompleto no compila', () => {
        // @ts-expect-error — falta el handler de UNKNOWN (y de los demás)
        const incomplete: InstructionHandlers<void> = {
            DIALOGUE: () => {},
        };
        expect(incomplete).toBeDefined();
    });

    it('cada handler recibe la instrucción concreta de su tipo', () => {
        const textOf: Pick<InstructionHandlers<string>, 'DIALOGUE' | 'GOTO'> = {
            DIALOGUE: (instruction) => instruction.text,
            // @ts-expect-error — GOTO no tiene `text`
            GOTO: (instruction) => instruction.text,
        };
        expect(textOf).toBeDefined();
    });

    it('el parser solo produce tipos de la unión Instruction', () => {
        const script = [
            'pawn valeria',
            'show valeria:neutral at center fade',
            'move valeria to left',
            'camera zoom 1.2', 'camera pan to 0.3 0.5', 'camera roll 4', 'camera shake 0.4s', 'camera reset',
            'parallel', 'end',
            'valeria:neutral "Hola." [001]',
            'narrate "Texto."',
            'bg.set forest fade 2s',
            'bg.motion drift', 'cg show reunion', 'cg hide', 'filter sepia', 'run latido', 'video intro',
            'frame lace', 'card valeria', 'card place mansion 3s', 'reveal valeria.secreto',
            'audio.bgm play[track_01] 0.4', 'audio.bgm stop 2s',
            'wait 1s',
            'puzzle P01 pass:"Sí." fail:"No."',
            'choice', 'option "Sí"', 'endchoice',
            'duel valeria vs miki', 'round "¡Va!"', 'option "Saltar" ok', 'option "Correr"', 'endduel',
            'fx shake 0.4s',
            'fx flash white 0.3s',
            'fx vignette on',
            'fx splat ink', 'mood joy', 'weather rain', 'mode nvl', 'nvl clear',
            'set flag.x = 1',
            'set flag.x += 1', 'input flag.nombre "¿Quién?"',
            'set inventory.add llave',
            'set inventory.remove llave',
            'coins +1',
            'unlock cg_01',
            'if score >= 1',
            'hide valeria',
            'else',
            'narrate "Otro."',
            'endif',
            'esto no es koedan',
            'act "Acto I"', 'ending',
            'goto cap02/scene_01',
        ].join('\n');

        const instructions: Instruction[] = new KParser().parse(script);
        const producedTypes = new Set(instructions.map(i => i.type));

        for (const type of producedTypes) {
            expect(ALL_TYPES[type]).toBe(true);
        }
        expect(producedTypes.size).toBe(Object.keys(ALL_TYPES).length);
    });
});
