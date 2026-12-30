// tests/logic.test.ts — cuentas, condiciones con and/or/not, elif y valores en el texto (DRM-033, 034).

import { describe, expect, it } from 'vitest';
import { conditionHolds, testHolds } from '../src/core/conditions.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { stageBefore } from '../src/core/lang/stage.ts';
import { formatScript } from '../src/core/lang/format.ts';
import { parseTest } from '../src/core/parser/conditionParser.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { GameState } from '../src/core/State.ts';
import { valuesIn, withValues } from '../src/core/values.ts';
import { plainText } from '../src/core/markup.ts';
import { addCase, outline } from '../dev/editor/editing.ts';
import { buildMap } from '../dev/branches/map.ts';

const parser = new KParser();
const state = new GameState({ flags: { si: true, no: false, tres: 3, cero: 0, nombre: 'Aldric Voss', vacio: '' }, inventory: ['llave'], score: 50, coins: 2 });
const holds = (when: string) => testHolds(parseTest(when).test!, state);
const messages = (source: string) => parser.analyze(source).diagnostics.map(({ message }) => message);

describe('condiciones', () => {
    it.each([
        ['flag.si', true], ['flag.no', false], ['flag.cero', false], ['flag.vacio', false], ['flag.nada', false],
        ['not flag.nada', true], ['not not flag.si', true],
        ['flag.si and flag.no', false], ['flag.si or flag.no', true],
        // `and` antes que `or`; `not` antes que ambos.
        ['flag.si or flag.si and flag.no', true], ['(flag.si or flag.si) and flag.no', false],
        ['not flag.no and flag.no', false], ['not (flag.no and flag.no)', true],
        ['flag.tres >= 3 and score == 50', true], ['coins > 2', false], ['coins <= 2', true],
        ['inventory.has llave and not inventory.has mapa', true],
        ['flag.nombre == "Aldric Voss"', true], ['flag.nombre != ""', true], ['flag.nada != ""', false],
    ])('%s → %s', (when, expected) => { expect(holds(when)).toBe(expected); });

    it.each([
        ['flag.a = 1', '`==`'], ['flag.a && flag.b', '`and`'], ['flag.a y flag.b', '`and`'], ['flag.a and', 'flag.nombre'], ['(flag.a', '`)`'],
        ['flag.a)', 'Bórralo'], ['score', 'score >= 10'], ['score > muchos', 'score >= 10'], ['confianza > 2', '`flag.confianza`'], ['flag.a ==', 'flag.a =='], ['inventory.has', 'inventory.has llave'],
    ])('%s explica qué falla', (when, hint) => {
        const { test, problem } = parseTest(when);
        expect(test).toBeNull();
        expect(problem!.suggestion).toContain(hint);
    });

    it('una mal escrita señala el sitio, no se cumple y no descuadra el bloque', () => {
        const { instructions, diagnostics } = parser.analyze('if flag.a = 1\n    wait 1s\nendif');
        expect(diagnostics).toMatchObject([{ line: 1, column: 11, endColumn: 12 }]);
        expect(instructions[0]).toMatchObject({ type: 'COND_JUMP', targetIndex: 2 });
        expect(instructions[0].type === 'COND_JUMP' && conditionHolds(instructions[0].condition, state)).toBe(false);
    });

    it('las de siempre siguen siendo las mismas instrucciones', () => {
        expect(parser.analyze('if flag.a == true # nota\nendif').instructions[0]).toMatchObject({ condition: { type: 'IF_FLAG', key: 'a', op: '==', value: 'true' } });
    });

    it('la opción de una elección admite lo mismo', () => {
        const [choice] = parser.analyze('choice\noption "a" if coins >= 2 and not flag.no # nota\noption "b"\nendchoice').instructions;
        expect(choice).toMatchObject({ options: [{ condition: { type: 'IF_TEST', when: 'coins >= 2 and not flag.no' } }, { text: 'b' }] });
    });
});

describe('elif', () => {
    const SCRIPT = 'if flag.a\n    act "1"\nelif flag.b\n    act "2"\nelif flag.c\n    act "3"\nelse\n    act "4"\nendif\nact "fin"';
    const run = (source: string, flags: Record<string, boolean>) => {
        const game = new GameState({ flags });
        const { instructions } = parser.analyze(source);
        const seen: string[] = [];
        for (let at = 0; at < instructions.length;) {
            const step = instructions[at];
            if (step.type === 'JUMP') at = step.targetIndex;
            else if (step.type === 'COND_JUMP') at = conditionHolds(step.condition, game) ? at + 1 : step.targetIndex;
            else { if (step.type === 'ACT') seen.push(step.title); at++; }
        }
        return seen.join();
    };

    it('ocurre el primer caso que se cumple y solo ese', () => {
        expect(run(SCRIPT, { a: true, b: true })).toBe('1,fin');
        expect(run(SCRIPT, { b: true, c: true })).toBe('2,fin');
        expect(run(SCRIPT, { c: true })).toBe('3,fin');
        expect(run(SCRIPT, {})).toBe('4,fin');
        expect(run(SCRIPT.replace('else\n    act "4"\n', ''), {})).toBe('fin');
    });

    it('explica cuando está fuera de sitio y no deja saltos sin resolver', () => {
        expect(messages('elif flag.a')[0]).toContain('sin un `if`');
        expect(messages('if flag.a\nelse\nelif flag.b\nendif')[0]).toContain('después del `else`');
        for (const step of parser.analyze('if flag.a\nwait 1s\nelif flag.b\nwait 1s').instructions) {
            if ('targetIndex' in step) expect(step.targetIndex).toBeGreaterThan(0);
        }
    });

    it('conserva la sangría y tiene en cuenta todos los caminos', () => {
        const all = outline(SCRIPT);
        expect(formatScript(SCRIPT, all)).toBe(SCRIPT);
        const present = stageBefore(outline('show a:x at left\nif flag.a\nhide a\nelif flag.b\nhide a\nendif')).at(-1)!;
        expect([...present]).toEqual(['a']); // puede no cumplirse ninguno
    });

    it('la ficha añade un caso antes del «si no»', () => {
        const source = 'if flag.a\n    if flag.x\n    else\n    endif\nelse\n    wait 1s\nendif';
        const edit = addCase(source, outline(source), outline(source)[0])!;
        const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
        expect(result).toBe('if flag.a\n    if flag.x\n    else\n    endif\nelif flag.nombre\n    \nelse\n    wait 1s\nendif');
        expect(messages(result)).toEqual([]);
    });
});

describe('cuentas y valores', () => {
    it('suma y resta, desde 0 y sin restos de decimales', () => {
        const game = new GameState();
        game.addToFlag('x', 0.1); game.addToFlag('x', 0.2);
        expect(game.getFlag('x')).toBe(0.3);
        game.setFlag('texto', 'hola'); game.addToFlag('texto', -2);
        expect(game.getFlag('texto')).toBe(-2);
    });

    it.each(['set flag.x += 1', 'set score -= 10', 'set coins += 2', 'set flag.nombre = "Aldric Voss"', 'set flag.x = -3',
        'input flag.nombre "¿Quién \\"eres\\"?"', 'input flag.nombre "¿Quién?" default:"Val"', 'if (flag.a or flag.b) and coins > 0'])('%s se entiende y se escribe igual', (source) => {
        expect(messages(source.startsWith('if') ? `${source}\nendif` : source)).toEqual([]);
        expect(formatScript(source, outline(source))).toBe(source);
    });

    it('pone los valores en el texto, y lo que tecleó el jugador no trae estilos', () => {
        const game = new GameState({ flags: { nombre: '{b}Val', n: 0 }, score: 7, coins: 1 });
        const show = (text: string) => plainText(withValues(text, valuesIn(text, game)));
        expect(show('{b}{flag.nombre}{/b}: {score}, {coins}, {flag.n}, «{flag.nadie}» \\{score}')).toBe('{b}Val: 7, 1, 0, «» {score}');
        expect(messages('narrate "{flag.nombre} tiene {coins} y {score}."')).toEqual([]);
        expect(messages('narrate "{monedas}"')).toHaveLength(1);
    });

    it('«Probar desde aquí» repite las cuentas y no vuelve a preguntar', () => {
        const source = 'input flag.nombre "¿Quién?" default:"Val"\nset flag.x += 1\nnarrate "a"';
        expect(startAt(outline(source), 2).prologue).toBe('set flag.nombre = Val\nset flag.x += 1');
    });
});

describe('mapa de ramas', () => {
    const map = (text: string) => buildMap({ start: 'a', scenes: [{ scene: 'a', text }], puzzles: [], titles: [], moments: [], endings: [] });
    const warnings = (text: string) => map(text).warnings.map((warning) => warning.text);

    it('sigue cada caso y no da por imposible lo que puede sumar', () => {
        const source = 'set flag.x = 0\nset flag.x += 1\nif flag.x >= 3 and coins > 1\nelif flag.x == 2\nelse\nendif';
        expect(warnings(source)).toEqual([]);
        const [decision] = map(source).nodes.get('a')!.decisions;
        expect(decision.title).toBe('Si x ≥ 3 y monedas > 1');
        expect(decision.paths.map(({ label }) => label)).toEqual(['Se cumple', 'Si no, pero x = 2', 'Si no']);
    });

    it('avisa solo de la pieza que tiene que cumplirse', () => {
        expect(warnings('if flag.x == 1 and score >= 0\nendif')).toEqual(['Nunca se cumple: ninguna escena pone x.']);
        expect(warnings('if flag.x == 1 or score >= 0\nendif')).toEqual([]);
    });
});
