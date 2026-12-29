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

// ─────────────────────────────────────────────────────────────────────────────
// Puesta en escena: tiempos, move, camera y parallel
// ─────────────────────────────────────────────────────────────────────────────

describe('Puesta en escena', () => {
    const analyze = (script) => new KParser().analyze(script);
    const one = (line) => {
        const { instructions, diagnostics } = analyze(line);
        expect(diagnostics).toEqual([]);
        expect(instructions).toHaveLength(1);
        const { line: _line, ...fields } = instructions[0];
        return JSON.parse(JSON.stringify(fields)); // sin los campos undefined
    };

    it.each([
        ['show valeria:neutral at left', { type: 'SPRITE_SHOW', actor: 'valeria', pose: 'neutral', slot: 'left' }],
        ['show valeria:neutral at 0.7 slide right 0.6s nowait', { type: 'SPRITE_SHOW', actor: 'valeria', pose: 'neutral', slot: '0.7', effect: 'slide', side: 'right', time: '0.6s', nowait: true }],
        ['show valeria:neutral at left nowait', { type: 'SPRITE_SHOW', actor: 'valeria', pose: 'neutral', slot: 'left', nowait: true }],
        ['hide miki fade 500ms', { type: 'SPRITE_HIDE', actor: 'miki', effect: 'fade', time: '500ms' }],
        ['move valeria to center 0.8s ease-in-out', { type: 'SPRITE_MOVE', actor: 'valeria', slot: 'center', time: '0.8s', ease: 'ease-in-out' }],
        ['move valeria to 0.4 scale 1.2 flip front 0.6s', { type: 'SPRITE_MOVE', actor: 'valeria', slot: '0.4', scale: '1.2', flip: true, order: 'front', time: '0.6s' }],
        ['move valeria flip', { type: 'SPRITE_MOVE', actor: 'valeria', flip: true }],
        ['camera zoom 1.3 at valeria 1.2s', { type: 'CAMERA_ZOOM', zoom: '1.3', target: 'valeria', time: '1.2s' }],
        ['camera zoom 1 0.5s', { type: 'CAMERA_ZOOM', zoom: '1', time: '0.5s' }],
        ['camera pan to 0.3 0.5 1s', { type: 'CAMERA_PAN', x: '0.3', y: '0.5', time: '1s' }],
        ['camera roll -4 0.8s ease-out', { type: 'CAMERA_ROLL', degrees: '-4', time: '0.8s', ease: 'ease-out' }],
        ['camera shake 0.4s 0.8 nowait', { type: 'CAMERA_SHAKE', time: '0.4s', intensity: '0.8', nowait: true }],
        ['camera reset', { type: 'CAMERA_RESET' }],
        ['bg.set forest fade 2s nowait', { type: 'BG_CHANGE', target: 'forest', effect: 'fade', time: '2s', nowait: true }],
        ['bg.set forest iris at valeria 1s', { type: 'BG_CHANGE', target: 'forest', effect: 'iris', at: 'valeria', time: '1s' }],
        ['bg.set forest wipe right nowait', { type: 'BG_CHANGE', target: 'forest', effect: 'wipe', side: 'right', nowait: true }],
        ['goto cap02/a', { type: 'GOTO', target: 'cap02/a' }],
        ['goto cap02/a fade:white 2s', { type: 'GOTO', target: 'cap02/a', effect: 'white', time: '2s' }],
        ['goto cap02/a iris at 0.3 1.2s', { type: 'GOTO', target: 'cap02/a', effect: 'iris', at: '0.3', time: '1.2s' }],
        ['goto cap02/a burn at miki', { type: 'GOTO', target: 'cap02/a', effect: 'burn', at: 'miki' }],
        ['bg.set forest fade:2s', { type: 'BG_CHANGE', target: 'forest', effect: 'fade', time: '2s' }],
        ['bg.set forest fade 2', { type: 'BG_CHANGE', target: 'forest', effect: 'fade', time: '2' }],
    ])('%s', (line, expected) => {
        expect(one(line)).toEqual(expected);
    });

    it('parallel reúne sus acciones y no desplaza los saltos de un if', () => {
        const { instructions, diagnostics } = analyze([
            'if flag.a == true', '    parallel', '        show miki:neutral at right slide right', '        camera zoom 1.1',
            '        audio.se play[trueno]', '    end', 'endif', 'narrate "Fin."',
        ].join('\n'));
        expect(diagnostics).toEqual([]);
        expect(instructions.map(({ type }) => type)).toEqual(['COND_JUMP', 'PARALLEL', 'NARRATE']);
        expect(instructions[0]).toMatchObject({ targetIndex: 2 });
        expect(instructions[1]).toMatchObject({ children: [{ type: 'SPRITE_SHOW' }, { type: 'CAMERA_ZOOM' }, { type: 'AUDIO' }] });
    });

    it('un diálogo dentro de parallel avisa y no se pierde', () => {
        const { instructions, diagnostics } = analyze('parallel\ncamera reset\nnarrate "Hola."\nend');
        expect(diagnostics).toHaveLength(1);
        expect(diagnostics[0]).toMatchObject({ line: 3, severity: 'error' });
        expect(instructions.map(({ type }) => type)).toEqual(['PARALLEL', 'NARRATE']);
    });

    it('avisa de parallel sin end y de end suelto', () => {
        expect(analyze('parallel\ncamera reset').diagnostics[0].message).toContain('no tiene `end`');
        expect(analyze('end').diagnostics[0].message).toContain('sin un `parallel`');
    });

    it('lo que sobra al final de una línea se señala', () => {
        const [warning] = analyze('show valeria:neutral at left fade rapidísimo').diagnostics;
        expect(warning).toMatchObject({ line: 1, column: 35, severity: 'warning' });
        expect(analyze('narrate "Hola." # nota').diagnostics).toEqual([]);
    });
});
