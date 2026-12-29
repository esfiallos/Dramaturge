import { describe, expect, it, vi } from 'vitest';
import { addOption, insertCommand, moveOption, optionsOf, outline, remove, type Edit } from '../dev/editor/editing.ts';
import { Dramaturge } from '../src/core/Engine.ts';
import type { ChoiceQuestion } from '../src/core/EngineHooks.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { formatInstruction, formatScript, valuesOf } from '../src/core/lang/format.ts';
import { stageBefore } from '../src/core/lang/stage.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser, type ChoiceInstruction } from '../src/core/parser/Parser.ts';

const SCRIPT = `narrate "¿Qué haces?"
choice
    option "Confiar"
        set flag.confia = true
        narrate "Confías."
    option "Abrir" if inventory.has llave
        narrate "Abres."
    option "Irte"
        if flag.miedo == true
            narrate "Corres."
        endif
endchoice
narrate "Sigue."
`;
const parser = new KParser();
const problems = (source: string) => parser.analyze(source).diagnostics.map(({ line, message }) => `${line}: ${message}`);
const apply = (source: string, edit: Edit) => source.slice(0, edit.from) + edit.insert + source.slice(edit.to);

describe('choice en el lenguaje', () => {
    it('compila cada opción a su salto y la salida tras endchoice', () => {
        const { instructions, diagnostics } = parser.analyze(SCRIPT);
        expect(diagnostics).toEqual([]);
        const choice = instructions[1] as ChoiceInstruction;
        expect(choice.options.map(({ text, targetIndex }) => [text, instructions[targetIndex].type])).toEqual([
            ['Confiar', 'SET_FLAG'], ['Abrir', 'NARRATE'], ['Irte', 'COND_JUMP']]);
        expect(choice.options[1].condition).toMatchObject({ type: 'IF_INVENTORY', item: 'llave' });
        const end = instructions.length - 1;
        expect(choice.targetIndex).toBe(end);
        expect(instructions.flatMap((i) => (i.type === 'JUMP' ? [i.targetIndex] : []))).toEqual([end, end]);
    });
    it('se anida', () => {
        const { instructions, diagnostics } = parser.analyze('choice\noption "a"\nchoice\noption "b"\nwait 1s\nendchoice\noption "c"\nendchoice');
        expect(diagnostics).toEqual([]);
        const [outer, inner] = instructions.filter((i) => i.type === 'CHOICE');
        expect([outer.options.length, inner.options.length]).toEqual([2, 1]);
    });
    it('explica lo que está mal, sin dejar saltos sin resolver', () => {
        expect(problems('option "a"')[0]).toContain('fuera de una elección');
        expect(problems('endchoice')[0]).toContain('sin un `choice`');
        expect(problems('choice\nendchoice')[0]).toContain('no tiene opciones');
        expect(problems('choice\nwait 1s\noption "a"\nendchoice')[0]).toContain('2: Esto no ocurrirá nunca');
        expect(problems('choice\noption "a" if flag.x\nendchoice').join()).toContain('`option` no tiene el formato');
        for (const source of ['choice\noption "a"\nwait 1s', 'choice\noption "a"\nif flag.a == 1\noption "b"\nendchoice']) {
            const { instructions, diagnostics } = parser.analyze(source);
            expect(diagnostics).toHaveLength(1);
            expect(JSON.stringify(instructions)).not.toContain('"targetIndex":-1');
        }
    });
    it('conserva su forma al ordenar el código', () => {
        expect(formatScript(SCRIPT, outline(SCRIPT))).toBe(SCRIPT);
        for (const line of ['option "a" if flag.x == true', 'option "a \\"b\\"" if score >= 50', 'option "a" if inventory.has llave']) {
            expect(formatInstruction('OPTION', valuesOf(outline(line)[0].instruction))).toBe(line);
        }
        expect(formatInstruction('OPTION', { text: 'a', if: 'score' })).toBe('option "a" if score >= 50');
    });
    it('sigue quién está en escena por todas las opciones', () => {
        const before = stageBefore(outline('show ana:x at left\nchoice\noption "a"\nhide ana\nshow leo:x at left\noption "b"\nhide ana\nendchoice\nwait 1s'));
        expect([...before[6]]).toEqual(['ana']);
        expect([...before.at(-1)!]).toEqual(['leo']);
    });
    it('«Probar desde aquí» toma la primera opción, o aquella en la que se empieza', () => {
        const source = 'choice\noption "a"\nset flag.x = 1\noption "b"\nset flag.x = 2\nwait 1s\nendchoice\nwait 2s';
        expect(startAt(outline(source), 7)).toEqual({ prologue: 'set flag.x = 1', line: 7 });
        expect(startAt(outline(source), 5)).toEqual({ prologue: 'set flag.x = 2', line: 5 });
    });
});

describe('choice en el editor', () => {
    const [, choice] = outline(SCRIPT);
    it('se inserta lista para escribir', () => {
        const command = COMMANDS.find(({ id }) => id === 'choice')!;
        const content = { actors: [], puzzles: [], scenes: [], backgrounds: [], music: [], sounds: [] };
        expect(problems(apply('', insertCommand('', [], 0, command, content)))).toEqual([]);
    });
    it('añade una opción al final, o detrás de otra', () => {
        const last = apply(SCRIPT, addOption(SCRIPT, outline(SCRIPT), choice));
        expect(problems(last)).toEqual([]);
        const texts = (source: string) => { const all = outline(source); return optionsOf(all, all[1]).map(({ instruction }) => valuesOf(instruction).text); };
        expect(texts(last)).toEqual(['Confiar', 'Abrir', 'Irte', 'Nueva opción']);
        const all = outline(SCRIPT);
        expect(texts(apply(SCRIPT, addOption(SCRIPT, all, optionsOf(all, all[1])[0])))).toEqual(['Confiar', 'Nueva opción', 'Abrir', 'Irte']);
    });
    it('mueve y quita una opción con lo que lleva dentro', () => {
        const all = outline(SCRIPT);
        const moved = apply(SCRIPT, moveOption(SCRIPT, all, all[1], 0, 1)!);
        expect(moved.split('\n').slice(2, 7).map((line) => line.trim())).toEqual(['option "Abrir" if inventory.has llave', 'narrate "Abres."', 'option "Confiar"', 'set flag.confia = true', 'narrate "Confías."']);
        expect(moveOption(SCRIPT, all, all[1], 2, 1)).toBeNull();
        const less = apply(SCRIPT, remove(SCRIPT, all, optionsOf(all, all[1])[0]));
        expect(less).not.toContain('Confías');
        expect(problems(less)).toEqual([]);
    });
    it('al quitar la elección queda lo de dentro', () => {
        const rest = apply(SCRIPT, remove(SCRIPT, outline(SCRIPT), choice));
        expect(problems(rest)).toEqual([]);
        expect(rest).toContain('Confías');
        expect(rest).not.toContain('option');
    });
});

describe('choice en el juego', () => {
    function play(script: string) {
        const shown: string[] = [];
        const renderer = new Proxy({} as Record<string, unknown>, {
            get: (target, name: string) => target[name] ??= name === 'isSkipLocked' ? false
                : name === 'typewriter' ? vi.fn(async (_name: string, text: string, done: () => void) => { shown.push(text); done(); })
                    : vi.fn(async () => undefined),
        });
        const audio = new Proxy({} as Record<string, unknown>, { get: (target, name: string) => target[name] ??= vi.fn(async () => undefined) });
        const save = vi.fn(async () => undefined);
        const empty = { get: async () => undefined, put: async () => undefined };
        const engine = new Dramaturge({ characters: empty, places: empty, gallery: empty } as never, renderer as never, audio as never, null, { save } as never);
        const asked: ChoiceQuestion[] = [];
        let answer!: (index: number) => void;
        engine.choiceResolver = (question) => { asked.push(question); return new Promise((resolve) => { answer = resolve; }); };
        const settle = () => new Promise((resolve) => setTimeout(resolve));
        return {
            engine, shown, asked, save,
            start: async () => { await engine.loadScript(parser.analyze(script).instructions); await engine.next(); },
            next: async () => { void engine.next(); await settle(); },
            pick: async (index: number) => { answer(index); await settle(); },
        };
    }

    it('ofrece solo las opciones posibles, con la pregunta, y sigue por la elegida', async () => {
        const game = play(SCRIPT);
        await game.start();
        await game.next();
        expect(game.asked).toEqual([{ prompt: '¿Qué haces?', options: ['Confiar', 'Irte'] }]);
        await game.next(); // un clic de más no salta la elección
        expect(game.shown).toEqual(['¿Qué haces?']);
        await game.pick(0);
        expect(game.shown.at(-1)).toBe('Confías.');
        expect(game.engine.state.getFlag('confia')).toBe(true);
        await game.next();
        expect(game.shown).toEqual(['¿Qué haces?', 'Confías.', 'Sigue.']);
        expect(game.engine.backlog[1]).toEqual({ speaker: null, text: 'Confiar', chosen: true });
    });
    it('la posición elegida es la de lo que se ofreció, no la del guion', async () => {
        const game = play(SCRIPT.replace('if flag.miedo == true', 'if flag.miedo != true'));
        await game.start();
        await game.next();
        await game.pick(1);
        expect(game.shown.at(-1)).toBe('Corres.');
    });
    it('sin opciones posibles, continúa', async () => {
        const game = play('choice\noption "a" if inventory.has nada\nnarrate "No."\nendchoice\nnarrate "Sí."');
        await game.start();
        expect([game.asked, game.shown]).toEqual([[], ['Sí.']]);
    });
    it('al cargar se vuelve a la frase que hacía la pregunta', async () => {
        const game = play(`narrate "Antes."\n${SCRIPT}`);
        await game.start();
        await game.next();
        await game.next();
        expect(game.asked).toHaveLength(1);
        await game.engine.saveToSlot('slot_1');
        expect(game.save).toHaveBeenCalledTimes(1);
        expect(game.engine.state.currentIndex).toBe(1);
    });
    it('el salto de texto se detiene', async () => {
        const game = play(SCRIPT);
        await game.start();
        vi.spyOn(game.engine.readLines, 'has').mockReturnValue(true);
        const stopped = vi.fn();
        game.engine.triggerSkipMode(stopped);
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(stopped).toHaveBeenCalled();
        expect(game.engine.skipMode).toBe(false);
        expect(game.asked).toHaveLength(1);
    });
    it('salir a mitad de una elección no continúa la partida vieja', async () => {
        const game = play(SCRIPT);
        await game.start();
        await game.next();
        game.engine.reset();
        await game.pick(0);
        expect(game.shown).toEqual(['¿Qué haces?']);
        expect(game.engine.state.getFlag('confia')).toBeNull();
    });
});
