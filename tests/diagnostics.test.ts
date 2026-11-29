// tests/diagnostics.test.ts
//
// DRM-030 — Diagnósticos del parser: errores en español con línea,
// columna y sugerencia.

import { describe, it, expect } from 'vitest';
import { KParser } from '../src/core/parser/Parser.ts';
import { closestKeyword, editDistance } from '../src/core/parser/Diagnostics.ts';

const analyze = (script: string) => new KParser().analyze(script);

describe('DRM-030 — analyze()', () => {

    it('un script correcto no tiene diagnósticos', () => {
        const { instructions, diagnostics } = analyze([
            'pawn valeria',
            'valeria:neutral "Hola."',
            'if score >= 10',
            '    narrate "Bien."',
            'else',
            '    narrate "Mal."',
            'endif',
        ].join('\n'));

        expect(diagnostics).toEqual([]);
        // pawn, diálogo, COND_JUMP, narrate, JUMP, narrate
        expect(instructions).toHaveLength(6);
    });

    it('instrucción mal escrita: sugiere la palabra clave más parecida', () => {
        const { diagnostics } = analyze('narrate "Uno."\n    narate "Dos."');

        expect(diagnostics).toEqual([{
            line: 2, column: 5, endColumn: 11, severity: 'error',
            message: 'Instrucción desconocida `narate`.',
            suggestion: '¿Quisiste decir `narrate`?',
        }]);
    });

    it('palabra clave correcta con formato incorrecto: muestra la forma esperada', () => {
        const { diagnostics: [diagnostic] } = analyze('show valeria at center');

        expect(diagnostic.message).toBe('La instrucción `show` no tiene el formato esperado.');
        expect(diagnostic.suggestion).toContain('show actor:pose at left|center|right');
    });

    it('diálogo sin comillas: explica la forma del diálogo', () => {
        const { diagnostics: [diagnostic] } = analyze('valeria:triste Vine sola.');

        expect(diagnostic.message).toBe('Diálogo mal formado.');
        expect(diagnostic.suggestion).toContain('entre comillas');
    });

    it('algo que no se parece a nada: remite a la referencia', () => {
        const { diagnostics: [diagnostic] } = analyze('xyzzy plugh');

        expect(diagnostic.message).toContain('`xyzzy` no es una instrucción');
        expect(diagnostic.suggestion).toContain('KOEDAN.md');
    });

    it('comillas sin cerrar: marca la columna de la comilla de apertura', () => {
        const { diagnostics } = analyze('narrate "Uno."\n  narrate "Nunca se cierra\ny sigue');

        expect(diagnostics).toHaveLength(1);
        expect(diagnostics[0]).toMatchObject({ line: 2, column: 11, severity: 'error' });
        expect(diagnostics[0].message).toContain('Comillas sin cerrar');
    });

    it('if sin endif: error en la línea del if', () => {
        const { diagnostics } = analyze('narrate "a"\nif flag.x == true\nnarrate "b"');

        expect(diagnostics).toEqual([expect.objectContaining({
            line: 2, message: 'Este `if` no tiene `endif`.',
        })]);
    });

    it('else y endif sueltos, y else repetido', () => {
        const { diagnostics } = analyze([
            'else',                    // 1
            'endif',                   // 2
            'if flag.x == true',       // 3
            'narrate "a"',             // 4
            'else',                    // 5
            'narrate "b"',             // 6
            'else',                    // 7
            'narrate "c"',             // 8
            'endif',                   // 9
        ].join('\n'));

        expect(diagnostics.map(d => [d.line, d.message])).toEqual([
            [1, '`else` sin un `if` abierto.'],
            [2, '`endif` sin un `if` abierto.'],
            [7, 'Este `if` ya tiene un `else`.'],
        ]);
    });

    it('las líneas en blanco del principio cuentan para la numeración', () => {
        const { diagnostics, instructions } = analyze('\n\nnarate "x"');

        expect(diagnostics[0].line).toBe(3);
        expect(instructions[0].line).toBe(2);
    });

    it('los diagnósticos salen ordenados por línea', () => {
        const { diagnostics } = analyze('if flag.x == true\nnarate "a"\nfoo');
        expect(diagnostics.map(d => d.line)).toEqual([1, 2, 3]);
    });

    it('analyze() no escribe en consola', () => {
        const calls: unknown[] = [];
        const original = { log: console.log, warn: console.warn, error: console.error };
        console.log = console.warn = console.error = (...args: unknown[]) => { calls.push(args); };
        try {
            analyze('narate "x"\nif flag.y == 1');
        } finally {
            Object.assign(console, original);
        }
        expect(calls).toEqual([]);
    });
});

describe('DRM-030 — distancia de edición', () => {

    it.each([
        ['narrate', 'narrate', 0],
        ['narate',  'narrate', 1],
        ['shwo',    'show',    2],
        ['',        'goto',    4],
    ])('editDistance(%s, %s) = %i', (a, b, expected) => {
        expect(editDistance(a, b)).toBe(expected);
    });

    it.each([
        ['narate', 'narrate'],
        ['Narrate', 'narrate'],
        ['shw',    'show'],
        ['endiff', 'endif'],
        ['bg.st',  'bg.set'],
        ['pawnn',  'pawn'],
        ['valeria', null],
    ])('closestKeyword(%s) → %s', (word, expected) => {
        expect(closestKeyword(word)).toBe(expected);
    });
});
