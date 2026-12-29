import { describe, expect, it } from 'vitest';
import { COMMANDS, commandFor, newCommandText } from '../src/core/lang/commands.ts';
import { checkContent, type ProjectContent } from '../src/core/lang/content.ts';
import { formatInstruction, formatScript, valuesOf } from '../src/core/lang/format.ts';
import { KParser } from '../src/core/parser/Parser.ts';

const parser = new KParser();
const format = (source: string) => formatScript(source, parser.outline(source));
/** Lo que se ejecuta, sin números de línea. */
const compiled = (source: string) =>
    JSON.parse(JSON.stringify(parser.parse(source), (key, value) => (key === 'line' ? undefined
        : value?.type === 'FX_SHAKE' ? { type: 'CAMERA_SHAKE', time: value.duration } : value))); // misma acción, forma antigua

const SCRIPTS = Object.entries(import.meta.glob<string>('../public/scripts/**/*.dan', { query: '?raw', import: 'default', eager: true }))
    .map(([file, source]) => ({ file: file.split('/scripts/')[1], source: source.replace(/\r\n/g, '\n') }));

describe('outline', () => {
    it('da el lugar exacto de la instrucción y de sus campos', () => {
        const source = '# nota\n\n    show valeria:triste at left slide right 0.7s\n';
        const [note, show] = parser.outline(source);
        expect(note.instruction).toMatchObject({ type: 'COMMENT', text: 'nota' });
        expect(source.slice(show.from, show.to)).toBe('show valeria:triste at left slide right 0.7s');
        const field = (name: string) => source.slice(show.fields[name].from, show.fields[name].to);
        expect(['actor', 'pose', 'slot', 'side', 'time'].map(field)).toEqual(['valeria', 'triste', 'left', 'right', '0.7s']);
    });

    it('localiza el texto de varias líneas, con comillas escapadas', () => {
        const source = 'narrate "Dijo \\"no\\"\n    y se fue."\nwait 1s';
        const [narrate, wait] = parser.outline(source);
        expect(source.slice(narrate.fields.text.from, narrate.fields.text.to)).toBe('Dijo \\"no\\"\n    y se fue.');
        expect([narrate.line, narrate.endLine, wait.line]).toEqual([0, 1, 2]);
    });

    it('indica la profundidad de los bloques', () => {
        const source = 'if flag.a == true\nwait 1s\nparallel\nwait 1s\nend\nelse\nwait 1s\nendif\nwait 1s';
        expect(parser.outline(source).map(({ depth }) => depth)).toEqual([0, 1, 1, 2, 1, 0, 1, 0, 0]);
    });

    it('no se rompe con un guion a medio escribir', () => {
        for (const source of ['', 'narrate "', 'valeria:', 'endif\nend', 'narrate "a\nb', '"']) {
            expect(() => parser.outline(source)).not.toThrow();
        }
    });
});

describe('formatScript', () => {
    it.each(SCRIPTS)('$file conserva su significado y es estable', ({ source }) => {
        const formatted = format(source);
        expect(compiled(formatted)).toEqual(compiled(source));
        expect(format(formatted)).toBe(formatted);
        expect(formatted.split('\n')).toHaveLength(source.split('\n').length);
    });

    it('no toca notas, textos largos ni lo que no entiende', () => {
        const source = '#sin espacio\nshoow valeria\nnarrate "a\n   b"';
        expect(format(source)).toBe(source);
    });

    it('normaliza duraciones y sangría', () => {
        expect(format('if score >= 3\nwait 500ms\nendif')).toBe('if score >= 3\n    wait 0.5s\nendif');
    });
});

describe('catálogo', () => {
    const FILL: Record<string, string> = { actor: 'valeria', pose: 'neutral', target: 'forest', param: 'track', puzzleId: 'P01', names: 'valeria', fact: 'secreto', place: 'mansion', cgId: 'reunion' };
    const filled = (values: Record<string, string | undefined>) =>
        Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value || FILL[key] || 'Hola "tú"']));
    const names = { actor: (id: string) => id, puzzle: (id: string) => id, scene: (id: string) => id, place: (id: string) => id, fact: (_: string, id: string) => id, cg: (id: string) => id, ending: (id: string) => id };

    it.each(COMMANDS.map((command) => ({ id: command.id, command })))('$id se inserta como Koedan válido', ({ command }) => {
        if (!command.closing && ['ELSE', 'ENDIF', 'END', 'OPTION', 'ENDCHOICE'].includes(command.type)) return;
        const source = newCommandText(command, filled(command.initial));
        expect(parser.analyze(source).diagnostics).toEqual([]);
        const [first] = parser.outline(source);
        expect(commandFor(first.instruction)).toBe(command);
        expect(command.summary(valuesOf(first.instruction), names)).not.toMatch(/undefined|NaN/);
    });

    it.each(COMMANDS.map((command) => ({ id: command.id, command })))('$id acepta todas sus opciones', ({ command }) => {
        for (const field of command.fields) {
            for (const { value } of field.options ?? []) {
                const base = { ...filled(command.initial), ...(field.key === 'side' && { effect: ['background', 'goto'].includes(command.id) ? 'wipe' : 'slide' }), ...(command.id === 'option' && { if: 'flag' }), [field.key]: value };
                const line = formatInstruction(command.type, base);
                const [statement] = parser.outline(line);
                expect(valuesOf(statement.instruction)[field.key], line).toBe(value);
            }
        }
    });

    it('cubre todas las instrucciones de los guiones', () => {
        for (const { source } of SCRIPTS) {
            for (const { instruction } of parser.outline(source)) expect(commandFor(instruction), instruction.type).not.toBeNull();
        }
    });
});

describe('checkContent', () => {
    const content: ProjectContent = {
        actors: [{ id: 'valeria', name: 'Valeria', poses: ['neutral'] }], puzzles: [], scenes: ['cap01/scene_01'],
        backgrounds: ['forest'], music: ['track_01'], sounds: [],
    };
    const check = (source: string) => checkContent(source, parser.outline(source), content);

    it('señala lo que no existe, en su columna', () => {
        const [problem] = check('wait 1s\n  bg.set forrest');
        expect(problem).toMatchObject({ line: 2, column: 10, endColumn: 17, severity: 'warning' });
        expect(problem.suggestion).toContain('forest');
    });
    it('acepta lo que existe', () => {
        expect(check('bg.set forest\nshow valeria:neutral at left\ncamera zoom 1.2 at 0.4\ngoto cap01/scene_01')).toEqual([]);
    });
    it('comprueba tarjetas, lugares y datos', () => {
        const known = { ...content, places: [{ id: 'faro', name: 'El faro' }], actors: [{ ...content.actors[0], facts: [{ id: 'miedo', label: 'Su miedo' }] }] };
        const problems = (source: string) => checkContent(source, parser.outline(source), known);
        expect(problems('card valeria\ncard place faro\nreveal valeria.miedo')).toEqual([]);
        expect(problems('card miki\ncard place fara\nreveal valeria.mied').map(({ line }) => line)).toEqual([1, 2, 3]);
    });
    it('distingue personaje y pose', () => {
        expect(check('valeria:rara "a"\nmiki:neutral "b"')).toHaveLength(2);
    });
});
