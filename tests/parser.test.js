// tests/parser.test.js
//
// Tests unitarios del Parser de Koedan (sin Engine).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { KParser } from '../src/core/parser/Parser.ts';

const parser = new KParser();
/** @type {(script: string) => any[]} — los tests leen campos de tipos concretos */
const parse  = (script) => parser.parse(script);

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

// ─────────────────────────────────────────────────────────────────────────────
// DRM-035 — Comillas escapadas
// ─────────────────────────────────────────────────────────────────────────────

describe('DRM-035 — comillas escapadas', () => {

    it('diálogo con \\" conserva las comillas en el texto', () => {
        const [line] = parse('valeria:neutral "Dijo \\"Aldric\\" en voz baja."');
        expect(line.type).toBe('DIALOGUE');
        expect(line.text).toBe('Dijo "Aldric" en voz baja.');
    });

    it('narración con \\" conserva las comillas en el texto', () => {
        const [line] = parse('narrate "El cartel decía \\"Prohibido el paso\\"."');
        expect(line.type).toBe('NARRATE');
        expect(line.text).toBe('El cartel decía "Prohibido el paso".');
    });

    it('\\\\ produce una barra invertida literal', () => {
        const [line] = parse('narrate "Ruta: C:\\\\mansion"');
        expect(line.text).toBe('Ruta: C:\\mansion');
    });

    it('el número de voz sigue funcionando tras comillas escapadas', () => {
        const [line] = parse('valeria:neutral "Lee \\"esto\\"." [001]');
        expect(line.text).toBe('Lee "esto".');
        expect(line.vo).toBe('001');
    });

    it('puzzle: pass y fail aceptan comillas escapadas', () => {
        const [line] = parse('puzzle P01 pass:"Era \\"siete\\"." fail:"No era \\"tres\\"."');
        expect(line.type).toBe('PUZZLE');
        expect(line.passText).toBe('Era "siete".');
        expect(line.failText).toBe('No era "tres".');
    });

    it('unlock: title acepta comillas escapadas', () => {
        const [line] = parse('unlock cg_01 title:"La \\"sala\\" roja"');
        expect(line.type).toBe('UNLOCK');
        expect(line.title).toBe('La "sala" roja');
    });

    it('los textos sin escapes no cambian', () => {
        const [line] = parse('valeria:triste "Está bien. A tu ritmo." [002]');
        expect(line.text).toBe('Está bien. A tu ritmo.');
        expect(line.vo).toBe('002');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// DRM-035 — Texto en varias líneas
// ─────────────────────────────────────────────────────────────────────────────

describe('DRM-035 — texto en varias líneas', () => {

    it('una comilla abierta continúa en las líneas siguientes, unidas por un espacio', () => {
        const [line] = parse([
            'narrate "La mansión llevaba décadas',
            '    abandonada, y aun así',
            '    alguien encendía las velas."',
        ].join('\n'));

        expect(line.type).toBe('NARRATE');
        expect(line.text).toBe('La mansión llevaba décadas abandonada, y aun así alguien encendía las velas.');
        expect(line.line).toBe(0); // la instrucción apunta a la línea donde empieza
    });

    it('diálogo multilínea con número de voz en la última línea', () => {
        const [line] = parse([
            'valeria:neutral "Aldric. Ese nombre',
            'aparece en todos los marcos." [001]',
        ].join('\n'));

        expect(line.type).toBe('DIALOGUE');
        expect(line.text).toBe('Aldric. Ese nombre aparece en todos los marcos.');
        expect(line.vo).toBe('001');
    });

    it('una línea que empieza con # dentro de un texto abierto es texto, no comentario', () => {
        const [line] = parse([
            'narrate "En la puerta había un número:',
            '#13, pintado a mano."',
        ].join('\n'));

        expect(line.text).toBe('En la puerta había un número: #13, pintado a mano.');
    });

    it('las instrucciones siguientes conservan su número de línea', () => {
        const instructions = parse([
            'narrate "Primera parte',
            'y segunda parte."',
            'narrate "Siguiente."',
        ].join('\n'));

        expect(instructions).toHaveLength(2);
        expect(instructions[1].line).toBe(2);
        expect(instructions[1].text).toBe('Siguiente.');
    });

    it('una comilla escapada no abre ni cierra un texto multilínea', () => {
        const [line] = parse([
            'narrate "Dijo \\"espera\\" y',
            'se fue."',
        ].join('\n'));

        expect(line.text).toBe('Dijo "espera" y se fue.');
    });

    it('comilla sin cerrar hasta el final: error con la línea de inicio', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const instructions = parse([
            'narrate "Uno."',
            'narrate "Este texto nunca se cierra',
            'y sigue',
        ].join('\n'));

        expect(instructions).toHaveLength(2);
        expect(instructions[1].type).toBe('UNKNOWN');
        expect(instructions[1].line).toBe(1);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('línea 2'));
    });

    it('funciona con saltos de línea de Windows (CRLF)', () => {
        const [line] = parse('narrate "Parte uno\r\nparte dos."\r\n');
        expect(line.text).toBe('Parte uno parte dos.');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// DRM-079 — if score
// ─────────────────────────────────────────────────────────────────────────────

describe('DRM-079 — if score', () => {

    it('if score >= N se compila a COND_JUMP con la condición IF_SCORE', () => {
        const [jump] = parse('if score >= 100\nnarrate "Sí."\nendif');
        expect(jump.type).toBe('COND_JUMP');
        expect(jump.condition.type).toBe('IF_SCORE');
        expect(jump.condition.op).toBe('>=');
        expect(jump.condition.value).toBe('100');
    });

    it('if flag.score sigue siendo un flag, no el puntaje', () => {
        const [jump] = parse('if flag.score == 3\nnarrate "Sí."\nendif');
        expect(jump.condition.type).toBe('IF_FLAG');
        expect(jump.condition.key).toBe('score');
    });
});
