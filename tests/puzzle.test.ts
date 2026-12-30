import { describe, expect, it, vi } from 'vitest';
import type { GameContent } from '../src/core/content.ts';
import { GameState } from '../src/core/State.ts';
import { PuzzleSystem, type PuzzleView } from '../src/modules/PuzzleSystem.ts';
import { isCorrect } from '../src/modules/puzzle/answers.ts';
import type { AnswerSpec, PuzzleAnswer, PuzzleData } from '../src/modules/puzzle/types.ts';

const HOST = { character: 'ana', poses: { thinking: 'duda', pass: 'feliz', fail: 'triste' } };
const ANA = {
    id: 'ana', name: 'Ana', basePath: '/s/', voicePrefix: 'ANA_',
    poses: [{ alias: 'duda', file: 'a' }, { alias: 'feliz', file: 'b' }, { alias: 'triste', file: 'c' }],
};
const CHOICE: PuzzleData = { id: 'P1', title: 'Uno', text: '', pieces: [], answer: { type: 'choice', options: ['x', 'y'], correct: [1] }, score: 10 };
const RIGHT = [1];
const WRONG = [0];

/** Vista que responde sola y siempre acepta reintentar si se lo ofrecen. */
function setup(puzzle: PuzzleData, answers: PuzzleAnswer[]) {
    const view = {
        ask: vi.fn<PuzzleView['ask']>(async () => answers.shift() ?? null),
        showVerdict: vi.fn<PuzzleView['showVerdict']>(async (verdict) => verdict.attemptsLeft > 0),
        close: vi.fn(async () => {}),
        cancel: vi.fn(),
    };
    const db = {
        characters: { get: async (id: string) => (id === 'ana' ? ANA : undefined) },
        items: { get: async (id: string) => (id === 'llave' ? { id, name: 'La llave', text: 'Pesa.' } : undefined) },
    } as unknown as GameContent;
    const state = new GameState();
    const load = async (id: string) => { if (id !== puzzle.id) throw new Error('no existe'); return puzzle; };
    return { view, state, system: new PuzzleSystem(db, view, HOST, () => state, load) };
}

describe('isCorrect', () => {
    it('compara según el tipo', () => {
        expect(isCorrect(CHOICE.answer, [1])).toBe(true);
        expect(isCorrect(CHOICE.answer, [0])).toBe(false);
        const key: AnswerSpec = { type: 'item', item: 'llave' };
        expect(isCorrect(key, 'llave')).toBe(true);
        expect(isCorrect(key, 'carta')).toBe(false);
    });
    it('el texto ignora mayúsculas, tildes y espacios', () => {
        const text: AnswerSpec = { type: 'text', accept: ['Adrián'] };
        expect(isCorrect(text, '  ADRIAN ')).toBe(true);
        expect(isCorrect(text, 'Aldric')).toBe(false);
    });
    it('no responder nunca acierta', () => {
        expect(isCorrect({ type: 'text', accept: [''] }, null)).toBe(false);
    });
});

describe('PuzzleSystem', () => {
    it('acertar da los puntos y pasa los sprites de cada pose', async () => {
        const { system, view } = setup(CHOICE, [RIGHT]);
        expect(await system.open('P1')).toEqual({ passed: true, score: 10 });
        expect(view.showVerdict).toHaveBeenCalledWith(
            { passed: true, score: 10, total: 10, attemptsLeft: 0 }, { thinking: '/s/a', pass: '/s/b', fail: '/s/c' });
        expect(view.close).toHaveBeenCalledOnce();
    });
    it('con un solo intento, el primer fallo cierra', async () => {
        const { system, view } = setup({ ...CHOICE, attempts: 1 }, [WRONG, RIGHT]);
        expect(await system.open('P1')).toEqual({ passed: false, score: 0 });
        expect(view.ask).toHaveBeenCalledOnce();
    });
    it('permite reintentar hasta agotar los intentos', async () => {
        const { system, view } = setup({ ...CHOICE, attempts: 3 }, [WRONG, WRONG, RIGHT]);
        expect((await system.open('P1')).passed).toBe(true);
        expect(view.showVerdict.mock.calls.map(([verdict]) => verdict.attemptsLeft)).toEqual([2, 1, 0]);
    });
    it('dejarlo no ofrece más intentos', async () => {
        const { system, view } = setup({ ...CHOICE, attempts: 3 }, [null]);
        expect((await system.open('P1')).passed).toBe(false);
        expect(view.ask).toHaveBeenCalledOnce();
    });
    it('sin personaje o pose sigue funcionando, sin retrato', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { system, view } = setup({ ...CHOICE, host: { character: 'nadie', poses: HOST.poses } }, [RIGHT]);
        expect((await system.open('P1')).passed).toBe(true);
        expect(view.showVerdict.mock.calls[0][1]).toEqual({ thinking: null, pass: null, fail: null });
        warn.mockRestore();
    });

    it('cada pista abierta resta puntos y se queda en la partida', async () => {
        const { system, view, state } = setup({ ...CHOICE, hints: ['a', 'b'], hintCost: 4, attempts: 2, explanation: 'Por esto.' }, []);
        view.ask.mockImplementationOnce(async (_puzzle, session) => { session.onHint(); return WRONG; });
        view.ask.mockImplementationOnce(async (_puzzle, session) => {
            expect(session).toMatchObject({ hintsOpened: 1, retry: true });
            return RIGHT;
        });
        expect(await system.open('P1')).toEqual({ passed: true, score: 6 });
        expect(view.showVerdict.mock.calls.map(([verdict]) => verdict.explanation)).toEqual([undefined, 'Por esto.']);
        expect(GameState.fromJSON(JSON.parse(JSON.stringify(state.toJSON()))).hintsOpened).toEqual({ P1: 1 });
        expect(GameState.fromJSON({}).hintsOpened).toEqual({});
    });
    it('sin límite de intentos se puede fallar siempre; cada fallo rebaja el premio y no quita lo ganado', async () => {
        const { system, view, state } = setup({ ...CHOICE, score: 20, failCost: 5, minScore: 8 }, [WRONG, WRONG, WRONG, WRONG, RIGHT]);
        state.addScore(100);
        expect(await system.open('P1')).toEqual({ passed: true, score: 8 });
        const verdicts = view.showVerdict.mock.calls.map(([verdict]) => verdict);
        expect(verdicts.map(({ worth }) => worth)).toEqual([15, 10, 8, undefined, undefined]);
        expect(verdicts.map(({ attemptsLeft }) => attemptsLeft)).toEqual([Infinity, Infinity, Infinity, Infinity, 0]);
        expect([verdicts[0].total, verdicts[4].total]).toEqual([100, 108]);
        expect(view.ask.mock.calls[1][1]).toMatchObject({ fails: 1, retry: true });
        expect(GameState.fromJSON(JSON.parse(JSON.stringify(state.toJSON()))).puzzleFails).toEqual({ P1: 4 });
    });
    it('las pistas de pago gastan monedas, que se quedan en la partida', async () => {
        const { system, view, state } = setup({ ...CHOICE, hints: ['a', 'b'], hintCoins: 2 }, []);
        state.coins = 5;
        view.ask.mockImplementationOnce(async (_puzzle, session) => {
            expect(session.coins).toBe(5);
            session.onHint();
            return WRONG;
        });
        view.ask.mockImplementationOnce(async (_puzzle, session) => {
            expect(session).toMatchObject({ coins: 3, hintsOpened: 1 });
            return RIGHT;
        });
        expect(await system.open('P1')).toEqual({ passed: true, score: 10 });
        expect(GameState.fromJSON(JSON.parse(JSON.stringify(state.toJSON()))).coins).toBe(3);
        expect(GameState.fromJSON({}).coins).toBe(0);
    });
    it('dejarlo no cuenta como fallo', async () => {
        const { system, state } = setup({ ...CHOICE, failCost: 5 }, [null]);
        await system.open('P1');
        expect(state.puzzleFails).toEqual({});
    });
    it('de historia: no hay límite de intentos ni forma de dejarlo, aunque el premio baje', async () => {
        const { system, view } = setup({ ...CHOICE, required: true, attempts: 1, failCost: 6 }, [WRONG, WRONG, RIGHT]);
        expect(await system.open('P1')).toEqual({ passed: true, score: 0 });
        expect(view.ask.mock.calls[0][1].mustSolve).toBe(true);
        expect(view.showVerdict.mock.calls.map(([{ mustRetry }]) => mustRetry)).toEqual([true, true, undefined]);
    });
    it('presentar un objeto: los enseña con su nombre y responde a cada equivocado', async () => {
        const puzzle: PuzzleData = { ...CHOICE, required: true, answer: { type: 'item', item: 'llave', replies: [{ item: 'piedra', text: 'Es una piedra.' }] } };
        const { system, view, state } = setup(puzzle, ['piedra', 'vela', 'llave']);
        state.inventory.push('piedra', 'vela', 'llave');
        expect((await system.open('P1')).passed).toBe(true);
        expect(view.ask.mock.calls[0][1].items).toEqual([{ id: 'piedra', name: 'Piedra' }, { id: 'vela', name: 'Vela' }, { id: 'llave', name: 'La llave', text: 'Pesa.' }]);
        expect(view.showVerdict.mock.calls.map(([{ explanation }]) => explanation)).toEqual(['Es una piedra.', undefined, undefined]);
    });
    it('de historia, pero sin llevar lo que pide: se puede dejar', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { system, view } = setup({ ...CHOICE, required: true, answer: { type: 'item', item: 'llave' } }, [null]);
        expect((await system.open('P1')).passed).toBe(false);
        expect(view.ask.mock.calls[0][1].mustSolve).toBe(false);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
    it('un acertijo que no se puede cargar no detiene la historia', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { system, view } = setup(CHOICE, []);
        expect(await system.open('P9')).toEqual({ passed: false, score: 0 });
        expect(view.ask).not.toHaveBeenCalled();
        error.mockRestore();
    });
});
