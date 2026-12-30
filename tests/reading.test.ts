// tests/reading.test.ts — releer líneas, texto a página completa y clima.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Dramaturge } from '../src/core/Engine.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { GameState } from '../src/core/State.ts';
import { particleAt, WEATHERS } from '../src/modules/stage/weather.ts';

type Line = { speaker: string | null; text: string; page?: { text: string }[] } | null;

let screen: string;
let typed: (() => void) | null;
/** Con `true`, la línea se queda a medio escribir hasta completarla. */
let isSlow: boolean;
/** La página siguiente se llena y se queda con estas líneas. */
let overflow: number | null;
beforeEach(() => { screen = ''; typed = null; isSlow = false; overflow = null; });

const write = (text: string, done: () => void) => {
    screen = text;
    if (isSlow) typed = done;
    else done();
};
const page = (lines: { speaker: string | null; text: string }[]) => lines.map(({ speaker, text }) => (speaker ? `${speaker}: ${text}` : text)).join(' / ');

function create() {
    const renderer = {
        isSkipLocked: false,
        typewriter: async (_name: string | null, text: string, done: () => void) => write(text, done),
        typeOnPage: async (lines: { speaker: string | null; text: string }[], done: () => void, _actor: string | null, onOverflow: (kept: number) => void) => {
            write(page(overflow ? lines.slice(-overflow) : lines), done);
            if (overflow) onOverflow(overflow);
            overflow = null;
        },
        showLine: (line: Line, isPast: boolean) => { screen = `${isPast ? '« ' : ''}${line?.page ? page(line.page as never) : line?.text ?? '(vacío)'}`; },
        skipTypewriter: () => { typed?.(); typed = null; },
        uncover: async () => {},
        hideTextBox: async () => { screen = '(vacío)'; },
        fxShake: async () => ({ finished: Promise.resolve() }),
        setWeather: vi.fn(async () => ({ finished: Promise.resolve() })),
        flashTextBox: () => {}, clearScene: () => {}, applyNarrationMode: () => {}, activateInstantMode: () => {}, finishAnimations: () => {},
    };
    const audio = { playVoice: async () => ({ ended: Promise.resolve() }), stopVoice: vi.fn(), preloadVoice: () => {}, setVolume: () => {} };
    const content = { characters: { get: async (id: string) => ({ id, name: id.toUpperCase(), basePath: '', voicePrefix: '', poses: [] }) } };
    return { engine: new Dramaturge(content as never, renderer as never, audio as never, new GameState()), renderer };
}

async function play(script: string) {
    const { engine, renderer } = create();
    await engine.loadScript(new KParser().parse(script));
    await engine.next();
    return { engine, renderer };
}

describe('Releer', () => {
    it('retrocede y avanza por las líneas sin mover la historia', async () => {
        const { engine } = await play('narrate "Uno."\nset flag.a = 1\nvaleria:neutral "Dos."\nset flag.a = 2\nnarrate "Tres."\nnarrate "Cuatro."');
        await engine.next();
        await engine.next();
        const before = JSON.stringify([engine.currentIndex, engine.state.flags]);

        expect(engine.lookBack()).toBe(true);
        expect(screen).toBe('« Dos.');
        engine.lookBack();
        expect(screen).toBe('« Uno.');
        expect(engine.lookBack()).toBe(false);
        expect(screen).toBe('« Uno.');
        expect(JSON.stringify([engine.currentIndex, engine.state.flags])).toBe(before);

        await engine.next();
        expect([screen, engine.isLookingBack]).toEqual(['« Dos.', true]);
        await engine.next();
        expect([screen, engine.isLookingBack]).toEqual(['Tres.', false]);
        await engine.next();
        expect(screen).toBe('Cuatro.');
    });

    it('en la primera línea no hay nada anterior', async () => {
        const { engine } = await play('narrate "Uno."');
        expect([engine.lookBack(), engine.isLookingBack]).toEqual([false, false]);
    });

    it('completa la línea a medias antes de retroceder', async () => {
        const { engine } = await play('narrate "Uno."\nnarrate "Dos."\nnarrate "Tres."');
        isSlow = true;
        await engine.next();
        engine.lookBack();
        expect(engine.isBlocked).toBe(false);
        await engine.next();
        expect(screen).toBe('Dos.');
    });

    it('no enseña las opciones elegidas como si fueran texto', async () => {
        const { engine } = await play('narrate "Uno."\nchoice\noption "Sí"\nnarrate "Dos."\nendchoice');
        engine.choiceResolver = async () => 0;
        await engine.next();
        expect(engine.backlog.map(({ text }) => text)).toEqual(['Uno.', 'Sí', 'Dos.']);
        engine.lookBack();
        expect(screen).toBe('« Uno.');
    });

    it('«Auto» y una partida nueva vuelven a la línea de ahora', async () => {
        const { engine } = await play('narrate "Uno."\nnarrate "Dos."');
        await engine.next();
        engine.lookBack();
        engine.toggleAutoMode();
        expect([screen, engine.isLookingBack]).toEqual(['Dos.', false]);
        engine.stopAllReadingModes();
        engine.lookBack();
        engine.reset();
        expect(engine.isLookingBack).toBe(false);
    });
});

describe('Texto a página completa', () => {
    const SCRIPT = 'mode nvl\nnarrate "Uno."\nvaleria:neutral "Dos."\nnvl clear\nnarrate "Tres."\nmode adv\nnarrate "Cuatro."';

    it('acumula, pasa de página y vuelve al cuadro', async () => {
        const { engine } = await play(SCRIPT);
        expect(screen).toBe('Uno.');
        await engine.next();
        expect(screen).toBe('Uno. / VALERIA: Dos.');
        await engine.next();
        expect(screen).toBe('Tres.');
        await engine.next();
        expect(screen).toBe('Cuatro.');
        expect(engine.state.toJSON().visualState).not.toHaveProperty('page');
    });

    it('al releer se ve la página como estaba', async () => {
        const { engine } = await play(SCRIPT);
        await engine.next();
        await engine.next();
        engine.lookBack();
        expect(screen).toBe('« Uno. / VALERIA: Dos.');
        engine.lookBack();
        expect(screen).toBe('« Uno.');
    });

    it('si no cabe, la línea empieza otra página', async () => {
        const { engine } = await play('mode nvl\nnarrate "Uno."\nnarrate "Dos."\nnarrate "Tres."');
        overflow = 1;
        await engine.next();
        expect(screen).toBe('Dos.');
        await engine.next();
        expect(screen).toBe('Dos. / Tres.');
        engine.lookBack();
        expect(screen).toBe('« Dos.');
    });

    it('al cargar vuelve la página sin repetir la línea que se leía', async () => {
        const { engine } = await play(SCRIPT);
        await engine.next();
        // Lo que guarda una partida en este punto: la línea que se lee se repite al cargar.
        const saved = GameState.fromJSON({ ...engine.state.toJSON(), currentIndex: 2 });

        const other = create();
        await other.engine.loadScript(new KParser().parse(SCRIPT));
        await other.engine.resumeFromState(saved);
        await other.engine.next();
        expect(screen).toBe('Uno. / VALERIA: Dos.');
    });

    it('directo sobre la escena: se guarda, se relee igual y se cambia de un modo a otro', async () => {
        const { engine } = await play('mode screen\nnarrate "Uno."\nnarrate "Dos."\nmode nvl\nnarrate "Tres."\nmode adv\nnarrate "Cuatro."');
        await engine.next();
        expect(screen).toBe('Uno. / Dos.');
        expect(GameState.fromJSON(engine.state.toJSON()).visualState).toMatchObject({ overlay: true, page: [{ text: 'Uno.' }, { text: 'Dos.' }] });
        await engine.next();
        expect(screen).toBe('Tres.');
        expect(engine.state.visualState.overlay).toBeUndefined();
        expect(engine.backlog.map(({ overlay }) => Boolean(overlay))).toEqual([true, true, false]);
        await engine.next();
        expect([screen, engine.state.visualState.page]).toEqual(['Cuatro.', undefined]);
    });

    it('cambiar de escena con telón vuelve al cuadro', async () => {
        const { engine } = await play(SCRIPT);
        engine.clearStage();
        expect(engine.state.visualState.page).toBeUndefined();
    });
});

describe('Clima', () => {
    it('no detiene la historia, se guarda y se despeja', async () => {
        const { engine, renderer } = await play('weather rain 0.6 3s\nnarrate "Uno."\nweather off 2s\nnarrate "Dos."');
        expect(screen).toBe('Uno.');
        expect(renderer.setWeather).toHaveBeenLastCalledWith({ kind: 'rain', intensity: 0.6 }, 3000);
        const saved = GameState.fromJSON(engine.state.toJSON());
        await engine.next();
        expect(renderer.setWeather).toHaveBeenLastCalledWith(null, 2000);
        expect(engine.state.toJSON().visualState).not.toHaveProperty('weather');
        await engine.resumeFromState(saved);
        expect(renderer.setWeather).toHaveBeenLastCalledWith({ kind: 'rain', intensity: 0.6 }, 0);
    });

    it('admite duración sin intensidad y rechaza lo que no conoce', () => {
        const parser = new KParser();
        expect(parser.parse('weather snow 4s')[0]).toMatchObject({ type: 'WEATHER', kind: 'snow', time: '4s' });
        expect(JSON.stringify(parser.analyze('weather hail').diagnostics)).toContain('weather rain');
    });

    it('«Probar desde aquí» conserva el clima y la página', () => {
        const parser = new KParser();
        const { prologue } = startAt(parser.outline('weather fog 0.4\nmode nvl\nnarrate "Uno."\nnarrate "Dos."'), 3);
        expect(prologue.split('\n')).toEqual(['weather fog 0.4', 'mode nvl']);
    });

    it.each(WEATHERS)('%s: las partículas no se salen ni desaparecen', (kind) => {
        for (let i = 0; i < 60; i++) for (const seconds of [0, 0.7, 13.3, 600]) {
            const { x, y, size, alpha } = particleAt(kind, i, seconds);
            for (const value of [x, y]) expect(value).toBeGreaterThan(-0.5);
            for (const value of [x, y]) expect(value).toBeLessThan(1.5);
            expect(size).toBeGreaterThanOrEqual(0);
            expect(alpha).toBeLessThanOrEqual(1);
        }
    });
});
