// Duelos: el comando, su ritmo y cómo se escriben en el editor.

import { describe, expect, it, vi } from 'vitest';
import { addToDuel, insertCommand, remove } from '../dev/editor/editing.ts';
import { Dramaturge } from '../src/core/Engine.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { Duel, type DuelQuestion, type DuelRoundView } from '../src/modules/Duel.ts';

const parser = new KParser();
const SCRIPT = [
    'duel valeria:triste vs detective 4s',
    '    round "¡A tu izquierda!"',
    '        option "Esquivar" ok',
    '        option "Bloquear"',
    '    round detective:idea "¡Por arriba!" 2.5s',
    '        option "Saltar"',
    '        option "Agacharse" ok',
    '        option "Correr"',
    'endduel',
    'narrate "Sigue."',
].join('\n');
const messages = (script: string) => parser.analyze(script).diagnostics.map(({ line, message }) => `${line}: ${message}`);

describe('duel en el guion', () => {
    it('se pliega en una sola instrucción', () => {
        const { instructions, diagnostics } = parser.analyze(SCRIPT);
        expect(diagnostics).toEqual([]);
        expect(instructions.map(({ type }) => type)).toEqual(['DUEL', 'NARRATE']);
        expect(instructions[0]).toEqual({
            type: 'DUEL', line: 0, left: 'valeria', leftPose: 'triste', right: 'detective', time: '4s',
            rounds: [
                { text: '¡A tu izquierda!', options: [{ text: 'Esquivar', ok: true }, { text: 'Bloquear' }] },
                { actor: 'detective', pose: 'idea', text: '¡Por arriba!', time: '2.5s', options: [{ text: 'Saltar' }, { text: 'Agacharse', ok: true }, { text: 'Correr' }] },
            ],
        });
    });

    it('avisa de lo que no se puede jugar', () => {
        expect(messages('duel a vs b\nendduel')[0]).toContain('no tiene rondas');
        expect(messages(SCRIPT.replace(' ok', ''))[0]).toContain('2: Esta ronda no se puede ganar');
        expect(messages('duel a vs b\nround "Va"\noption "Sí" ok\nendduel')[0]).toContain('solo tiene una opción');
        expect(messages('round "Va"')[0]).toContain('fuera de un duelo');
        expect(messages('endduel')[0]).toContain('sin un `duel` abierto');
        expect(messages(SCRIPT.replace('detective:idea', 'miki'))[0]).toContain('miki no participa');
        expect(messages(SCRIPT.replace('        option "Correr"', '        wait 1s'))[0]).toContain('no puede ir dentro de un duelo');
        expect(messages('choice\noption "Sí" ok\nendchoice').length).toBeGreaterThan(0);
    });

    it('sin `endduel`, la elección que viene detrás sigue siendo una elección', () => {
        const { instructions, diagnostics } = parser.analyze(`${SCRIPT.replace('endduel\nnarrate "Sigue."', 'choice')}\noption "Sí"\nendchoice`);
        expect(instructions.map(({ type }) => type).slice(0, 2)).toEqual(['DUEL', 'CHOICE']);
        expect(diagnostics.map(({ message }) => message)).toEqual(['Este `duel` no tiene `endduel`.']);
    });

    it('cabe en una condición y en una opción', () => {
        const inside = SCRIPT.split('\n').slice(0, 9).join('\n');
        for (const script of [`if coins > 0\n${inside}\nendif`, `choice\noption "Pelear"\n${inside}\noption "Huir"\nendchoice`]) expect(messages(script)).toEqual([]);
        const depths = parser.outline(`choice\noption "Pelear"\n${inside}\noption "Huir"\nendchoice`).map(({ depth }) => depth);
        expect(depths).toEqual([0, 1, 2, 3, 4, 4, 3, 4, 4, 4, 2, 1, 0]);
    });

    it('«probar desde aquí» en medio empieza por el duelo entero', () => {
        const statements = parser.outline(`bg.set forest\n${SCRIPT}`);
        for (const line of [2, 3, 6, 8]) expect(startAt(statements, line).line).toBe(1);
        expect(startAt(statements, 10).line).toBe(10);
    });
});

describe('ritmo del duelo', () => {
    const sprites = { left: null, right: null };
    const rounds: DuelRoundView[] = ['uno', 'dos'].map((text) => ({
        text, attacker: 'right', sprites, ms: 1000, options: [{ text: 'buena', ok: true }, { text: 'mala', ok: false }, { text: 'peor', ok: false }],
    }));
    /** Corre hasta que la fase cambie. */
    const pass = (duel: Duel) => { const { phase } = duel; for (let i = 0; duel.phase === phase && i < 200; i++) duel.tick(50); return duel.phase; };
    const toAsk = (duel: Duel) => { while (duel.phase !== 'asking') pass(duel); };
    const say = (duel: Duel, ok: boolean) => duel.answer(duel.options.findIndex((option) => option.ok === ok));

    it('se gana al acertar todas las rondas', () => {
        const duel = new Duel(rounds);
        toAsk(duel); say(duel, true);
        expect(duel.phase).toBe('hit');
        toAsk(duel);
        expect(duel.index).toBe(1);
        say(duel, true);
        expect([pass(duel), pass(duel)]).toEqual(['won', 'over']);
    });

    it('al fallar en la segunda ronda se vuelve a la primera', () => {
        const duel = new Duel(rounds);
        toAsk(duel); say(duel, true); toAsk(duel); say(duel, false);
        expect(duel.phase).toBe('failed');
        expect(pass(duel)).toBe('failed'); // espera al jugador
        duel.retry();
        expect([duel.phase, duel.index]).toEqual(['reading', 0]);
    });

    it('sin responder se acaba el tiempo; con otro ritmo dura más o no se acaba', () => {
        const until = (pace: number) => { const duel = new Duel(rounds); toAsk(duel); let ms = 0; while (duel.phase === 'asking' && ms < 60_000) { duel.tick(50, pace); ms += 50; } return ms; };
        expect([until(1), until(.5), until(0)]).toEqual([1000, 2000, 60_000]);
        const late = new Duel(rounds); toAsk(late); late.tick(1000);
        expect([late.phase, late.picked]).toEqual(['failed', null]);
    });

    it('no se puede responder antes de tiempo ni dos veces', () => {
        const duel = new Duel(rounds);
        duel.answer(0);
        expect(duel.phase).toBe('intro');
        toAsk(duel); say(duel, false); say(duel, true);
        expect(duel.phase).toBe('failed');
    });

    it('las opciones cambian de orden y no se pierde ninguna', () => {
        const orders = new Set(Array.from({ length: 60 }, () => new Duel(rounds).options.map(({ text }) => text).join()));
        expect(orders.size).toBeGreaterThan(1);
        for (const order of orders) expect(order.split(',').sort()).toEqual(['buena', 'mala', 'peor']);
    });
});

describe('duelo en el juego', () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    const DATA: Record<string, unknown> = {
        valeria: { id: 'valeria', name: 'Valeria', basePath: '/v/', voicePrefix: '', poses: [{ alias: 'neutral', file: 'idle' }, { alias: 'triste', file: 'sad' }] },
        detective: { id: 'detective', name: 'Detective', basePath: '/d/', voicePrefix: '', poses: [{ alias: 'neutral', file: 'idle' }, { alias: 'idea', file: 'idea' }] },
    };
    function play(script: string) {
        const stub = (over: Record<string, unknown> = {}) => new Proxy(over, { get: (target, name: string) => target[name] ??= vi.fn(async () => undefined) });
        const shown: string[] = [];
        const renderer = stub({ isSkipLocked: false, typewriter: vi.fn(async (_n: string, text: string, done: () => void) => { shown.push(text); done(); }) });
        const empty = { get: async () => undefined, put: async () => undefined };
        const engine = new Dramaturge({ characters: { get: async (id: string) => DATA[id] }, places: empty, gallery: empty } as never, renderer as never, stub() as never, null, { save: vi.fn(async () => undefined) } as never);
        const asked: DuelQuestion[] = [];
        let win!: () => void;
        engine.duelResolver = (duel) => { asked.push(duel); return new Promise((resolve) => { win = resolve; }); };
        return { engine, shown, asked, win: async () => { win(); await settle(); }, start: async () => { await engine.loadScript(parser.analyze(script).instructions); void engine.next(); await settle(); } };
    }

    it('espera a que se gane, con sus tiempos y sus poses', async () => {
        const game = play(SCRIPT);
        await game.start();
        expect(game.shown).toEqual([]);
        const [duel] = game.asked;
        expect([duel.left, duel.right]).toEqual(['Valeria', 'Detective']);
        expect(duel.rounds.map(({ ms }) => ms)).toEqual([4000, 2500]);
        expect(duel.rounds.map(({ sprites }) => sprites)).toEqual([{ left: '/v/sad', right: '/d/idle' }, { left: '/v/sad', right: '/d/idea' }]);
        await game.win();
        expect(game.shown).toEqual(['Sigue.']);
    });

    it('una ronda que no se puede ganar se salta: no encierra al jugador', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const game = play(SCRIPT.replace(' ok', ''));
        await game.start();
        expect(game.asked[0].rounds).toHaveLength(1);
        const none = play(SCRIPT.replaceAll(' ok', ''));
        await none.start();
        expect(none.asked).toEqual([]);
        expect(none.shown).toEqual(['Sigue.']);
        warn.mockRestore();
    });
});

describe('duelo en el editor', () => {
    const content = { actors: [{ id: 'valeria', name: 'Valeria', poses: ['neutral'] }, { id: 'miki', name: 'Miki', poses: ['neutral'] }], backgrounds: [], carried: [] } as never;
    const apply = (source: string, { from, to, insert }: { from: number; to: number; insert: string }) => source.slice(0, from) + insert + source.slice(to);
    const problems = (source: string) => parser.analyze(source).diagnostics;

    it('se inserta entero, listo para jugar y con dos rivales distintos', () => {
        const source = apply('', insertCommand('', [], 0, COMMANDS.find(({ id }) => id === 'duel')!, content));
        expect(source).toMatch(/^duel valeria vs miki 4s\n/);
        expect(problems(source)).toEqual([]);
    });

    it('se añaden rondas y respuestas en su sitio', () => {
        const at = (source: string, type: string) => parser.outline(source).find(({ instruction }) => instruction.type === type)!;
        for (const from of ['DUEL', 'ROUND']) {
            const more = apply(SCRIPT, addToDuel(SCRIPT, parser.outline(SCRIPT), at(SCRIPT, from), 'ROUND'));
            expect(problems(more)).toEqual([]);
            const [duel] = parser.analyze(more).instructions;
            expect(duel.type === 'DUEL' && duel.rounds.length).toBe(3);
        }
        for (const from of ['ROUND', 'DUEL_OPTION']) {
            const more = apply(SCRIPT, addToDuel(SCRIPT, parser.outline(SCRIPT), at(SCRIPT, from), 'DUEL_OPTION'));
            expect(problems(more)).toEqual([]);
            const [duel] = parser.analyze(more).instructions;
            expect(duel.type === 'DUEL' && duel.rounds[0].options.length).toBe(3);
        }
    });

    it('al quitar el duelo no quedan restos', () => {
        const statements = parser.outline(SCRIPT);
        const rest = apply(SCRIPT, remove(SCRIPT, statements, statements[0]));
        expect(rest.trim()).toBe('narrate "Sigue."');
    });
});
