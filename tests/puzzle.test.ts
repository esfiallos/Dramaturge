import { describe, expect, it, vi } from 'vitest';
import type { DramaturgeDB, PuzzleData } from '../src/core/database/db.ts';
import { GameState } from '../src/core/State.ts';
import { isCorrect, type PuzzleAnswer, PuzzleSystem, type PuzzleView } from '../src/modules/PuzzleSystem.ts';

const HOST = { character: 'ana', poses: { thinking: 'duda', pass: 'feliz', fail: 'triste' } };
const ANA = {
    id: 'ana', name: 'Ana', basePath: '/s/', voicePrefix: 'ANA_',
    poses: [{ alias: 'duda', file: 'a' }, { alias: 'feliz', file: 'b' }, { alias: 'triste', file: 'c' }],
};
const CHOICE: PuzzleData = { puzzleId: 'P1', type: 'MULTIPLE_CHOICE', options: ['x', 'y'], answer: 1, score: 10 };

/** Vista que responde sola y siempre acepta reintentar si se lo ofrecen. */
function setup(puzzle: PuzzleData, answers: PuzzleAnswer[]) {
    const view = {
        ask: vi.fn(async () => answers.shift() ?? null),
        showVerdict: vi.fn<PuzzleView['showVerdict']>(async (verdict) => verdict.attemptsLeft > 0),
        close: vi.fn(async () => {}),
        cancel: vi.fn(),
    };
    const db = {
        puzzles: { get: async (id: string) => (id === puzzle.puzzleId ? puzzle : undefined) },
        characters: { get: async (id: string) => (id === 'ana' ? ANA : undefined) },
    } as unknown as DramaturgeDB;
    return { view, system: new PuzzleSystem(db, view, HOST, () => new GameState()) };
}

describe('isCorrect', () => {
    it('compara según el tipo', () => {
        expect(isCorrect(CHOICE, 1)).toBe(true);
        expect(isCorrect(CHOICE, 0)).toBe(false);
        const key: PuzzleData = { puzzleId: 'P', type: 'INVENTORY', requiredItem: 'llave' };
        expect(isCorrect(key, 'llave')).toBe(true);
        expect(isCorrect(key, 'carta')).toBe(false);
    });
    it('el texto ignora mayúsculas, tildes y espacios', () => {
        const text: PuzzleData = { puzzleId: 'P', type: 'FREE_TEXT', answer: 'Adrián' };
        expect(isCorrect(text, '  ADRIAN ')).toBe(true);
        expect(isCorrect(text, 'Aldric')).toBe(false);
    });
    it('no responder nunca acierta', () => {
        expect(isCorrect({ puzzleId: 'P', type: 'FREE_TEXT' }, null)).toBe(false);
    });
});

describe('PuzzleSystem', () => {
    it('acertar da los puntos y pasa los sprites de cada pose', async () => {
        const { system, view } = setup(CHOICE, [1]);
        expect(await system.open('P1')).toEqual({ passed: true, score: 10 });
        expect(view.showVerdict).toHaveBeenCalledWith(
            { passed: true, score: 10, attemptsLeft: 0 }, { thinking: '/s/a', pass: '/s/b', fail: '/s/c' });
        expect(view.close).toHaveBeenCalledOnce();
    });
    it('sin `attempts` solo hay un intento', async () => {
        const { system, view } = setup(CHOICE, [0, 1]);
        expect(await system.open('P1')).toEqual({ passed: false, score: 0 });
        expect(view.ask).toHaveBeenCalledOnce();
    });
    it('permite reintentar hasta agotar los intentos', async () => {
        const { system, view } = setup({ ...CHOICE, attempts: 3 }, [0, 0, 1]);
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
        const { system, view } = setup({ ...CHOICE, host: { character: 'nadie', poses: HOST.poses } }, [1]);
        expect((await system.open('P1')).passed).toBe(true);
        expect(view.showVerdict.mock.calls[0][1]).toEqual({ thinking: null, pass: null, fail: null });
        warn.mockRestore();
    });
});
