import { describe, expect, it, vi } from 'vitest';
import { buildMap } from '../dev/branches/map.ts';
import { askable, ruleFor, tryEnding, whenText } from '../dev/endings/rules.ts';
import type { GameContent } from '../src/core/content.ts';
import { endingItems, pickEnding, type EndingData } from '../src/core/endings.ts';
import { Dramaturge } from '../src/core/Engine.ts';
import type { EngineAudio, EngineRenderer } from '../src/core/EngineHooks.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { GameState, type GameStateInput } from '../src/core/State.ts';

const ENDINGS: EndingData[] = [
    { id: 'verdadero', name: 'La verdad', scene: 'fin/verdad', when: [{ type: 'IF_SCORE', op: '>=', value: '80' }, { type: 'IF_FLAG', key: 'confio', op: '==', value: 'true' }] },
    { id: 'llave', name: 'La puerta', scene: 'fin/puerta', when: [{ type: 'IF_INVENTORY', item: 'llave' }] },
    { id: 'normal', name: 'Otro día', scene: 'fin/normal' },
];

describe('qué final toca', () => {
    it.each<[string, GameStateInput, string]>([
        ['cumple todas sus reglas',        { score: 80, flags: { confio: true } },                       'verdadero'],
        ['le falta puntaje',               { score: 79, flags: { confio: true } },                       'normal'],
        ['le falta la marca',              { score: 200 },                                               'normal'],
        ['lleva el objeto',                { inventory: ['llave'] },                                     'llave'],
        ['cumple dos: gana el de arriba',  { score: 90, flags: { confio: true }, inventory: ['llave'] }, 'verdadero'],
        ['no cumple nada',                 {},                                                          'normal'],
    ])('%s', (_name, state, id) => {
        expect(pickEnding(ENDINGS, new GameState(state))?.id).toBe(id);
    });
    it('sin uno que salga siempre, puede no haber final', () => {
        expect(pickEnding(ENDINGS.slice(0, 2), new GameState())).toBeNull();
    });
});

describe('act y ending en el motor', () => {
    const setup = (endings = ENDINGS) => {
        const typed: string[] = [];
        const renderer = new Proxy({}, { get: (_t, key) => (key === 'typewriterText' || key === 'typeText'
            ? (...args: unknown[]) => { typed.push(String(args.find((arg) => typeof arg === 'string'))); } : vi.fn()) });
        const audio = new Proxy({}, { get: () => vi.fn() });
        const all = vi.fn(async () => endings);
        const engine = new Dramaturge({ endings: { all } } as unknown as GameContent, renderer as EngineRenderer, audio as EngineAudio, new GameState());
        const goto = vi.fn(async (_target: string, _transition: unknown) => { await engine.loadScript([]); });
        engine.sceneLoader = goto;
        const run = async (source: string) => { await engine.loadScript(new KParser().parse(source)); await engine.next(); };
        return { engine, goto, run, all };
    };

    it('va a la escena del final que toca, con fundido, y recuerda cuál es', async () => {
        const { engine, goto, run } = setup();
        await run('set inventory.add llave\nending   # se decide aquí');
        expect(goto).toHaveBeenCalledExactlyOnceWith('fin/puerta', expect.objectContaining({ effect: 'black' }));
        expect(engine.state.ending).toBe('La puerta');
    });
    it('avisa del final al que se llega, para la galería', async () => {
        const { engine, run } = setup();
        const reached = new Set<string>();
        engine.onEnding = (id) => reached.add(id);
        await run('ending');
        expect([...reached]).toEqual(['normal']);
        const items = endingItems([{ ...ENDINGS[0], image: 'cg/a.png' }, { ...ENDINGS[2], image: 'cg/b.png' }], reached);
        expect(items.map(({ unlocked, sources }) => [unlocked, sources.length])).toEqual([[false, 0], [true, 1]]);
    });
    it('coins suma monedas a la partida', async () => {
        const { engine, run } = setup();
        await run('coins +1\ncoins +2   # y dos más');
        expect(engine.state.coins).toBe(3);
        expect(new KParser().parse('coins 1\ncoins +0\ncoins').every(({ type }) => type === 'UNKNOWN')).toBe(true);
    });
    it('con nombre lleva a ese, se cumpla o no', async () => {
        const { goto, run } = setup();
        await run('ending verdadero');
        expect(goto.mock.calls[0][0]).toBe('fin/verdad');
    });
    it('sin final que toque, la historia sigue', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { engine, goto, run } = setup([]);
        await run('ending\nending no_existe\nset flag.sigue = true');
        expect(goto).not.toHaveBeenCalled();
        expect(engine.state).toMatchObject({ ending: null, flags: { sigue: true } });
        expect(warn).toHaveBeenCalledTimes(2);
        warn.mockRestore();
    });
    it('si el jugador sale mientras se leen los finales, no cambia de escena', async () => {
        const { engine, goto, run, all } = setup();
        let ready!: (endings: EndingData[]) => void;
        all.mockReturnValueOnce(new Promise((resolve) => { ready = resolve; }));
        const running = run('ending');
        await vi.waitFor(() => expect(all).toHaveBeenCalled());
        engine.reset();
        ready(ENDINGS);
        await running;
        expect(goto).not.toHaveBeenCalled();
        expect(engine.state.ending).toBeNull();
    });
    it('el acto se guarda con la partida; las antiguas no tienen', async () => {
        const { engine, run } = setup();
        await run('act "Acto I — La \\"mansión\\""');
        expect(GameState.fromJSON(JSON.parse(JSON.stringify(engine.state.toJSON()))).act).toBe('Acto I — La "mansión"');
        expect(GameState.fromJSON({}).act).toBeNull();
        engine.state.reset();
        expect(engine.state.act).toBeNull();
    });
    it('«Probar desde aquí» conserva el acto', () => {
        expect(startAt(new KParser().outline('act "Acto II"\nnarrate "a"\nnarrate "b"'), 2).prologue).toBe('act "Acto II"');
    });
});

describe('finales en el mapa de ramas', () => {
    const map = (scenes: Record<string, string>, endings: EndingData[], puzzles: { id: string; text: string }[] = []) => buildMap({
        start: 'a', scenes: Object.entries(scenes).map(([scene, text]) => ({ scene, text })), puzzles, titles: [], moments: [], endings,
    });
    const FINALS = { 'fin/verdad': '', 'fin/puerta': '', 'fin/normal': '' };

    it('las escenas finales están conectadas y sus datos cuentan como usados', () => {
        const { nodes, warnings, facts, points } = map({
            a: 'act "Acto I"\npuzzle P01 pass:"a" fail:"b"\nchoice\noption "Sí"\nset flag.confio = true\nset inventory.add llave\nending\nendchoice', ...FINALS,
        }, ENDINGS, [{ id: 'P01', text: '{"score":90}' }, { id: 'P02', text: '{"score":50}' }]);
        expect(warnings.filter(({ text }) => !text.includes('P01_result'))).toEqual([]);
        expect(nodes.get('a')).toMatchObject({ acts: ['Acto I'], exits: ENDINGS.map(({ name, scene }) => ({ to: scene, label: `Si elige «Sí» · Final «${name}»` })) });
        expect(nodes.get('fin/puerta')!.endings).toEqual(['La puerta']);
        expect(facts.find(({ id }) => id === 'item:llave')!.uses).toEqual([{ label: 'Final «La puerta»', href: '/dev/endings.html' }]);
        expect(points).toBe(90);
    });
    it('avisa de lo que impide un final', () => {
        const problems = (list: EndingData[], script = 'ending') => Object.fromEntries(map({ a: script, ...FINALS }, list).endingProblems);
        const [verdadero, llave, normal] = ENDINGS;
        expect(problems([llave, normal])).toEqual({ llave: ['Nunca se cumple: ninguna escena da llave.'], normal: [] });
        expect(problems([normal, { id: 'x', name: 'X' }]).x).toEqual([expect.stringContaining('«Otro día» va antes'), expect.stringContaining('Sin escena')]);
        expect(problems([verdadero]).verdadero.at(-1)).toContain('deja el último sin reglas');
        expect(problems([normal], '').normal).toEqual([expect.stringContaining('Ninguna escena lleva a los finales')]);
        expect(problems([{ ...normal, scene: 'nada' }]).normal).toEqual(['No existe la escena nada.']);
    });
    it('avisa en el guion si nombra un final que no existe', () => {
        const texts = (script: string, list: EndingData[]) => map({ a: script }, list).nodes.get('a')!.warnings.map(({ text }) => text);
        expect(texts('ending otro', ENDINGS)).toEqual(['No existe el final otro.']);
        expect(texts('ending', [])).toEqual(['Todavía no hay finales: créalos en «Finales».']);
    });
});

describe('reglas en el taller', () => {
    it('prueba los datos con el mismo criterio que el juego', () => {
        expect(tryEnding(ENDINGS, { score: '80', 'flag:confio': 'true' })?.id).toBe('verdadero');
        expect(tryEnding(ENDINGS, { 'item:llave': 'true' })?.id).toBe('llave');
        expect(tryEnding(ENDINGS, {})?.id).toBe('normal');
    });
    it('ofrece el puntaje, los contadores y lo que ponen los guiones', () => {
        const { facts } = buildMap({ start: 'a', scenes: [{ scene: 'a', text: 'set flag.x = rio\nif flag.nadie == 1\nendif' }], puzzles: [], titles: [], moments: [], endings: [] });
        expect(askable(facts).map(({ id }) => id)).toEqual(['score', 'flag:puzzles_solved', 'flag:puzzles_failed', 'flag:x']);
        expect(ruleFor('flag:x', ['rio'])).toEqual({ type: 'IF_FLAG', key: 'x', op: '==', value: 'rio' });
        expect(whenText(ENDINGS[0])).toBe('Si puntaje ≥ 80 y confio = true');
        expect(whenText(ENDINGS[2])).toBe('Si no sale ninguno anterior');
    });
});
