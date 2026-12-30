// tests/extensions.test.ts — acertijos y comandos propios, y los ejemplos de src/extensions/.

// @ts-expect-error — el proyecto no incluye los tipos de Node.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../src/extensions/index.ts';
import { lampsAfter } from '../src/extensions/interruptores.ts';
import { checkContent } from '../src/core/lang/content.ts';
import { formatInstruction, formatScript } from '../src/core/lang/format.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { registerCommand, splitArgs, storyCommand } from '../src/core/storyCommands.ts';
import { isCorrect } from '../src/modules/puzzle/answers.ts';
import { ANSWERS, PIECES } from '../src/modules/puzzle/catalog.ts';
import { registerAnswer, registerPiece } from '../src/modules/puzzle/plugins.ts';
import { mapPuzzle } from '../src/modules/puzzle/texts.ts';
import type { AnswerSpec, PuzzleFile } from '../src/modules/puzzle/types.ts';
import { validatePuzzle } from '../src/modules/puzzle/validate.ts';

const puzzle = (answer: object, pieces: object[] = []) => ({ title: 'T', text: 'E', pieces, answer }) as unknown as PuzzleFile;

describe('Acertijos propios', () => {
    registerPiece<{ type: string; caption: string }>('sello', {
        label: 'Sello', help: '', fields: [], create: () => ({ type: 'sello', caption: '' }),
        check: ({ caption }, report) => { if (!caption) report('Falta el rótulo.', 'warning'); },
        texts: (piece, map) => ({ ...piece, caption: map(piece.caption) }),
        draw: () => null as never,
    });
    registerAnswer<{ type: string; total: number }, number>('suma', {
        label: 'Suma', help: '', fields: [], create: () => ({ type: 'suma', total: 1 }),
        check: ({ total }, report) => { if (!total) report('Falta el total.'); },
        isCorrect: ({ total }, answer) => answer === total,
        draw: () => null as never,
    });

    it('entran en el catálogo del editor y no pisan a los del motor', () => {
        expect(PIECES).toHaveProperty('sello');
        expect(ANSWERS).toHaveProperty('suma');
        expect(() => registerAnswer('choice', ANSWERS.choice as never)).toThrow('choice');
        expect(() => registerPiece('sello', PIECES['sello' as 'text'] as never)).toThrow('sello');
    });
    it('se revisan, se corrigen y se traducen con lo que ellos dicen', () => {
        expect(validatePuzzle(puzzle({ type: 'suma', total: 0 }, [{ type: 'sello', caption: '' }]))).toEqual([
            { severity: 'warning', at: 'pieces.0', message: 'Falta el rótulo.' }, { severity: 'error', at: 'answer', message: 'Falta el total.' }]);
        const spec = { type: 'suma', total: 4 } as unknown as AnswerSpec;
        expect([4, 5, null].map((answer) => isCorrect(spec, answer as never))).toEqual([true, false, false]);
        expect(mapPuzzle(puzzle(spec, [{ type: 'sello', caption: 'rey' }]), (text) => text.toUpperCase()).pieces).toEqual([{ type: 'sello', caption: 'REY' }]);
    });
    it('un tipo sin registrar es un error claro', () => {
        expect(validatePuzzle(puzzle({ type: 'olvidado' })).map(({ at }) => at)).toEqual(['answer']);
        expect(isCorrect({ type: 'olvidado' } as never, 'x')).toBe(false);
    });
});

describe('Ejemplo: interruptores', () => {
    const { answer } = JSON.parse(readFileSync('public/puzzles/E06.json', 'utf8'));
    const errors = (change: object) => validatePuzzle(puzzle({ ...answer, ...change })).map(({ message }) => message);

    it('cada pulsación cambia sus luces y dos se anulan', () => {
        expect(lampsAfter(answer, [])).toEqual([false, false, true, false]);
        expect(lampsAfter(answer, [0])).toEqual([true, true, true, false]);
        expect(lampsAfter(answer, [0, 0])).toEqual(lampsAfter(answer, []));
    });
    it('avisa si no tiene solución o ya está resuelto', () => {
        expect(errors({})).toEqual([]);
        expect(errors({ switches: ['1, 2'] })[0]).toContain('No tiene solución');
        expect(errors({ start: '1 2 3 4' })[0]).toContain('Ya empieza');
        expect(errors({ switches: ['9'] })[0]).toContain('no existe');
    });
});

describe('Comandos propios', () => {
    const parser = new KParser();
    const first = (line: string) => parser.analyze(line).instructions[0];

    it('se leen con sus datos, y lo que va entre comillas es uno solo', () => {
        expect(first('run latido')).toMatchObject({ type: 'CUSTOM', name: 'latido' });
        expect(first('run latido 3 "#a83 \\"b\\"" # rojo')).toMatchObject({ args: '3 "#a83 \\"b\\""' });
        expect(splitArgs('3 "#a83 \\"b\\"" fin')).toEqual(['3', '#a83 "b"', 'fin']);
        expect(splitArgs()).toEqual([]);
        for (const source of ['run', 'run 3', 'run latido "sin cerrar']) expect(parser.analyze(source).diagnostics.length, source).toBeGreaterThan(0);
    });
    it('el editor los escribe igual y avisa del que no existe', () => {
        const source = 'run latido   3 "#a83"\nrun latidos';
        const outline = parser.outline(source);
        expect(formatScript(source, outline)).toBe('run latido 3 "#a83"\nrun latidos');
        expect(formatInstruction('CUSTOM', { name: 'latido', args: '3\n"#a83"\n' })).toBe('run latido 3 "#a83"'); // la ficha deja pulsar Enter
        const problems = checkContent(source, outline, { actors: [], puzzles: [], scenes: [], backgrounds: [], music: [], sounds: [] });
        expect(problems).toMatchObject([{ line: 2, column: 5, suggestion: '¿Quisiste decir `latido`?' }]);
    });
    it('no admite nombres repetidos ni que el guion no pueda escribir', () => {
        const command = { label: '', help: '', run() {} };
        expect(() => registerCommand('latido', command)).toThrow('ya existe');
        expect(() => registerCommand('dos palabras', command)).toThrow();
        expect(storyCommand('dos palabras')).toBeUndefined();
    });
});
