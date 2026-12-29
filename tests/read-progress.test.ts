// tests/read-progress.test.ts — lo leído entre partidas y hasta dónde llega «Saltar» (DRM-091).

import { describe, expect, it } from 'vitest';
import { marksOf, readingIds } from '../src/core/anchor.ts';
import { Dramaturge } from '../src/core/Engine.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { ReadProgress } from '../src/core/ReadProgress.ts';

const parse = (script: string) => new KParser().parse(script);
const idsOf = (script: string) => readingIds(marksOf(parse(script)));

function memory(start: Record<string, string> = {}): Storage {
    const data = new Map(Object.entries(start));
    return {
        get length() { return data.size; },
        key: (index) => [...data.keys()][index] ?? null,
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => void data.set(key, value),
        removeItem: (key) => void data.delete(key),
        clear: () => data.clear(),
    };
}

/** Un motor en el que solo importa qué se lee y si se escribe de golpe. */
function play(storage: Storage) {
    const shown: string[] = [];
    let instant = false;
    const renderer = new Proxy({
        typewriter: async (_name: string, text: string, done?: () => void) => { shown.push(instant ? `» ${text}` : text); instant = false; done?.(); },
        activateInstantMode: () => { instant = true; },
    } as Record<string, unknown>, { get: (target, name) => (name === 'then' ? undefined : target[name as string] ?? (async () => {})) });
    const audio = new Proxy({}, { get: () => () => {} });
    const engine = new Dramaturge({ characters: { get: async () => null } } as never, renderer as never, audio as never, null as never);
    engine.readLines = new ReadProgress(storage);
    return {
        engine, shown,
        async read(script: string, lines: number) {
            await engine.loadScript(parse(script));
            for (let i = 0; i < lines; i++) await engine.next();
        },
        /** Salta desde el principio hasta donde se detenga. */
        async skip(script: string) {
            await engine.loadScript(parse(script));
            const started = engine.triggerSkipMode();
            for (let i = 0; i < 60 && engine.skipMode; i++) await new Promise((resolve) => setTimeout(resolve, 20));
            await new Promise((resolve) => setTimeout(resolve, 20));
            return started;
        },
    };
}

const BRANCHES = 'narrate "Uno."\nif flag.a == true\n    narrate "Rama A."\nelse\n    narrate "Rama B."\nendif\nnarrate "Fin."';

describe('identidad de una frase', () => {
    it('no depende de su sitio, de la pose ni de la voz, pero sí de lo que dice', () => {
        const [one] = idsOf('valeria:neutral "Hola."');
        expect(idsOf('wait 1s\nvaleria:triste "Hola." [004]')[1]).toBe(one);
        expect(idsOf('valeria:neutral "Hola"')[0]).not.toBe(one);
        expect(idsOf('miki:neutral "Hola."')[0]).not.toBe(one);
    });
    it('dos frases iguales en la misma escena se distinguen', () => {
        const [first, second] = idsOf('narrate "…"\nnarrate "…"');
        expect(first).not.toBe(second);
    });
});

describe('lo leído se recuerda', () => {
    it('entre partidas y al volver a abrir el juego', async () => {
        const storage = memory();
        await play(storage).read('narrate "Uno."\nnarrate "Dos."\nnarrate "Tres."', 2);
        const later = play(storage);
        expect(await later.skip('narrate "Uno."\nnarrate "Dos."\nnarrate "Tres."')).toBe(true);
        expect(later.shown).toEqual(['» Uno.', '» Dos.']);
    });
    it('lo guardado a la manera antigua se convierte al abrir la escena', () => {
        const storage = memory({ 'dramaturge.read': '{"a.dan":2,"b.dan":1}' });
        const read = new ReadProgress(storage);
        expect([read.hasScene('a.dan'), read.hasScene('c.dan')]).toEqual([true, false]);
        read.convert('a.dan', ['x', 'y', 'z']);
        const again = new ReadProgress(storage);
        expect(['x', 'y', 'z'].map((id) => again.has('a.dan', id))).toEqual([true, true, false]);
        expect(again.hasScene('b.dan')).toBe(true);
    });
    it('un almacenamiento que falla no detiene el juego', () => {
        const broken = { ...memory(), length: 0, setItem: () => { throw new Error('lleno'); } } as Storage;
        const read = new ReadProgress(broken);
        read.add('a.dan', ['x']);
        expect(read.has('a.dan', 'x')).toBe(true);
    });
});

describe('«Saltar» solo pasa lo leído', () => {
    it('se detiene en una rama que no se vio, aunque el final sí', async () => {
        const storage = memory();
        const first = play(storage);
        first.engine.state.setFlag('a', 'true');
        await first.read(BRANCHES, 3);
        expect(first.shown).toEqual(['Uno.', 'Rama A.', 'Fin.']);

        const second = play(storage);
        await second.skip(BRANCHES);
        expect(second.shown).toEqual(['» Uno.', 'Rama B.']);
        expect(second.engine.skipMode).toBe(false);
    });
    it('una línea nueva en medio lo detiene, y después se puede seguir', async () => {
        const storage = memory();
        await play(storage).read('narrate "Uno."\nnarrate "Dos."', 2);
        const game = play(storage);
        await game.skip('narrate "Uno."\nnarrate "Nueva."\nnarrate "Dos."');
        expect(game.shown).toEqual(['» Uno.']);
        await game.engine.next();
        expect([game.shown.at(-1), game.engine.canSkip]).toEqual(['Nueva.', true]);
    });
    it('no empieza si lo que viene es nuevo', async () => {
        const game = play(memory());
        expect(await game.skip('narrate "Uno."')).toBe(false);
        expect(game.shown).toEqual([]);
    });
    it('sigue a otra escena solo si ya se había leído', async () => {
        const game = play(memory());
        await game.engine.loadScript(parse('goto otra'));
        expect(game.engine.canSkip).toBe(false);
        game.engine.readLines.add('otra.dan', ['x']);
        expect(game.engine.canSkip).toBe(true);
    });
});
