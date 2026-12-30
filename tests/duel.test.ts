// Duelos: el comando, su ritmo y cómo se escriben en el editor.

import { describe, expect, it, vi } from 'vitest';
import { addToDuel, duelPartsFor, insertCommand, remove } from '../dev/editor/editing.ts';
import { Dramaturge } from '../src/core/Engine.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { Duel, roundsToWin, type DuelQuestion, type DuelRoundView } from '../src/modules/Duel.ts';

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

describe('lo que se cuenta en un duelo', () => {
    const STORY = [
        'duel valeria vs detective',
        '    poses valeria ok:sorpresa fail:triste',
        '    narrate "Antes."',
        '    round "Una"',
        '        option "Sí" ok',
        '        option "No"',
        '        hit',
        '            detective:pensativa "Bien."',
        '        miss',
        '            detective:idea "Mal."',
        '            narrate "Muy mal."',
        '    narrate "Siempre."',
        '    round "Dos"',
        '        option "Sí" ok',
        '        option "No"',
        '    narrate "Fin."',
        'endduel',
    ].join('\n');
    const duelOf = (script: string) => { const [duel] = parser.analyze(script).instructions; if (duel.type !== 'DUEL') throw new Error(); return duel; };
    const texts = (list?: { text: string }[]) => list?.map(({ text }) => text);

    it('cada línea va a su sitio según dónde está escrita', () => {
        expect(messages(STORY)).toEqual([]);
        const { poses, before, rounds: [one, two] } = duelOf(STORY);
        expect(poses).toEqual({ valeria: { ok: 'sorpresa', fail: 'triste' } });
        expect([texts(before), texts(one.hit), texts(one.miss), texts(one.after), texts(two.after)])
            .toEqual([['Antes.'], ['Bien.'], ['Mal.', 'Muy mal.'], ['Siempre.'], ['Fin.']]);
    });

    it('sin sangría, lo que sigue a `miss` es de `miss`', () => {
        const [one] = duelOf(STORY.replace(/^ +/gm, '')).rounds;
        expect([texts(one.miss), one.after]).toEqual([['Mal.', 'Muy mal.', 'Siempre.'], undefined]);
    });

    it('el editor ve los mismos bloques', () => {
        expect(parser.outline(STORY).map(({ depth }) => depth)).toEqual([0, 1, 1, 1, 2, 2, 2, 3, 2, 3, 3, 1, 1, 2, 2, 1, 0]);
    });

    it('avisa de lo que está fuera de sitio', () => {
        expect(messages('hit')[0]).toContain('fuera de una ronda');
        expect(messages('poses valeria ok:triste')[0]).toContain('fuera de un duelo');
        expect(messages(STORY.replace('poses valeria', 'poses miki'))[0]).toContain('miki no participa');
        expect(messages(STORY.replace('"Una"', '"Una"\n        narrate "Pronto."'))[0]).toContain('después de responder');
    });

    it('«probar desde aquí» en un diálogo del duelo empieza por el duelo, sin su gesto', () => {
        const statements = parser.outline(`show detective:neutral at left\n${STORY}\nnarrate "Ya."`);
        expect(startAt(statements, 8).line).toBe(1);
        expect(startAt(statements, 18).prologue).toContain('detective:neutral');
    });
});

describe('ritmo del duelo', () => {
    const sprites = { left: null, right: null };
    const make = (total: number, extra: Partial<DuelRoundView> = {}): DuelRoundView[] => Array.from({ length: total }, () => ({
        text: 'va', attacker: 'right', sprites, ms: 1000, options: [{ text: 'buena', ok: true }, { text: 'mala', ok: false }, { text: 'peor', ok: false }], ...extra,
    }));
    const until = (duel: Duel, ...phases: string[]) => { for (let i = 0; !phases.includes(duel.phase) && i < 2000; i++) { if (duel.phase === 'talk') duel.nextLine(); else duel.tick(50); } return duel.phase; };
    const say = (duel: Duel, ok: boolean) => { until(duel, 'asking'); duel.answer(duel.options.findIndex((option) => option.ok === ok)); };
    const playOut = (answers: boolean[]) => { const duel = new Duel(make(answers.length)); for (const ok of answers) say(duel, ok); return until(duel, 'won', 'lost'); };

    it('se gana con más de la mitad', () => {
        expect([1, 2, 3, 4, 5].map(roundsToWin)).toEqual([1, 2, 2, 3, 3]);
        expect(playOut([true, false, true])).toBe('won');
        expect(playOut([true, false, false])).toBe('lost');
        expect(playOut([false, false, true, true, true])).toBe('won');
        expect(playOut([true, true, false, false, false])).toBe('lost');
    });

    it('se juegan todas las rondas, aunque ya esté decidido, y solo al final hay recuento', () => {
        const duel = new Duel(make(3));
        say(duel, true); say(duel, true);
        expect(until(duel, 'announce', 'tally')).toBe('announce');
        say(duel, false);
        expect(until(duel, 'announce', 'tally')).toBe('tally');
        expect([duel.wins, duel.needed, duel.results]).toEqual([2, 2, [true, true, false]]);
        expect(until(duel, 'over')).toBe('over');
    });

    it('al perder espera al jugador y vuelve a la primera ronda, sin repetir la entrada', () => {
        const duel = new Duel(make(1), [{ speaker: null, text: 'Antes' }]);
        expect(until(duel, 'talk')).toBe('talk');
        duel.nextLine();
        say(duel, false); until(duel, 'lost');
        duel.tick(60_000);
        expect(duel.phase).toBe('lost');
        duel.retry();
        expect([duel.phase, duel.index, duel.results]).toEqual(['announce', 0, []]);
        say(duel, true);
        expect(until(duel, 'won', 'lost')).toBe('won');
    });

    it('tras responder: suspenso, reacción y lo que toca contar, sin prisa', () => {
        const line = (text: string) => [{ speaker: null, text }];
        for (const ok of [true, false]) {
            const duel = new Duel(make(1, { hit: line('Bien'), miss: line('Mal'), after: line('Siempre') }));
            say(duel, ok);
            expect(duel.phase).toBe('answered');
            expect(until(duel, 'talk', 'react')).toBe('react');
            duel.tick(5000);
            const read = [];
            for (; duel.line; duel.nextLine()) { duel.tick(60_000); read.push(duel.line.text); }
            expect(read).toEqual([ok ? 'Bien' : 'Mal', 'Siempre']);
            expect(duel.phase).toBe('tally');
        }
    });

    it('sin responder se acaba el tiempo y la ronda se pierde; con otro ritmo dura más o no se acaba', () => {
        const lasts = (pace: number) => { const duel = new Duel(make(1)); until(duel, 'asking'); let ms = 0; while (duel.phase === 'asking' && ms < 60_000) { duel.tick(50, pace); ms += 50; } return ms; };
        expect([lasts(1), lasts(.5), lasts(0)]).toEqual([1000, 2000, 60_000]);
        const late = new Duel(make(1)); until(late, 'asking'); late.tick(1000);
        expect([late.phase, late.picked, late.results]).toEqual(['answered', null, [false]]);
    });

    it('no se puede responder antes de tiempo ni dos veces', () => {
        const duel = new Duel(make(1));
        duel.answer(0);
        expect(duel.phase).toBe('enter');
        say(duel, false); duel.answer(0); duel.answer(1);
        expect(duel.results).toEqual([false]);
    });

    it('las opciones cambian de orden y no se pierde ninguna', () => {
        const orders = new Set(Array.from({ length: 60 }, () => new Duel(make(1)).options.map(({ text }) => text).join()));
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

    it('lleva los gestos y lo que se cuenta, y lo deja en el historial al leerlo', async () => {
        const game = play(SCRIPT.replace('4s\n', '4s\n    poses detective ok:idea\n').replace('"Bloquear"', '"Bloquear"\n        hit\n            valeria:neutral "Ya."\n    narrate "Silencio."'));
        await game.start();
        const [{ reactions, rounds: [round] }] = game.asked;
        expect(reactions).toEqual({ left: { ok: null, fail: null }, right: { ok: '/d/idea', fail: null } });
        expect(round.hit).toMatchObject([{ speaker: 'Valeria', text: 'Ya.', look: { side: 'left', sprite: '/v/idle' } }]);
        expect(round.after).toMatchObject([{ speaker: null, text: 'Silencio.' }]);
        expect(game.engine.backlog).toEqual([]);
        round.hit![0].onShow!();
        expect(game.engine.backlog).toEqual([{ speaker: 'Valeria', text: 'Ya.' }]);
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

    it('cada parte entra en su sitio y deja de ofrecerse si ya está', () => {
        const run = (source: string, on: string, type: Parameters<typeof addToDuel>[3], nth = 0) => {
            const statements = parser.outline(source);
            const target = statements.filter(({ instruction }) => instruction.type === on)[nth];
            expect(duelPartsFor(statements, target)).toContain(type);
            return apply(source, addToDuel(source, statements, target, type));
        };
        // En cualquier orden: primero lo de fallar y luego lo de acertar.
        let source = SCRIPT;
        for (const [on, type] of [['DUEL', 'POSES'], ['ROUND', 'NARRATE'], ['ROUND', 'MISS'], ['ROUND', 'HIT'], ['ROUND', 'DUEL_OPTION'], ['ROUND', 'ROUND']] as const) source = run(source, on, type);
        expect(problems(source)).toEqual([]);
        const [duel] = parser.analyze(source).instructions;
        if (duel.type !== 'DUEL') throw new Error();
        expect(duel.rounds).toHaveLength(3);
        expect(Object.keys(duel.poses!)).toEqual(['valeria', 'detective']);
        const [first] = duel.rounds;
        expect([first.options.length, first.hit?.length, first.miss?.length, first.after?.length]).toEqual([3, 1, 1, 1]);
        const statements = parser.outline(source);
        expect(duelPartsFor(statements, statements[0])).toEqual(['ROUND']);
        // Quitar `miss` se lleva lo suyo y nada más.
        const less = apply(source, remove(source, statements, statements.find(({ instruction }) => instruction.type === 'MISS')!));
        const [after] = parser.analyze(less).instructions;
        expect(after.type === 'DUEL' && [after.rounds[0].miss, after.rounds[0].after?.length]).toEqual([undefined, 1]);
    });

    it('al quitar el duelo no quedan restos', () => {
        const statements = parser.outline(SCRIPT);
        const rest = apply(SCRIPT, remove(SCRIPT, statements, statements[0]));
        expect(rest.trim()).toBe('narrate "Sigue."');
    });
});
