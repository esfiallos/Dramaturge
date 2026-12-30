// tests/scene-loading.test.ts — una escena que no carga no rompe la partida.

import { afterEach, expect, it, vi } from 'vitest';
import { Dramaturge } from '../src/core/Engine.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { SceneManager } from '../src/core/SceneManager.js';
import { GameState } from '../src/core/State.ts';

afterEach(() => vi.unstubAllGlobals());

async function play(script: string) {
    let online = false;
    vi.stubGlobal('fetch', vi.fn(async () => {
        if (!online) throw new TypeError('sin red');
        return new Response('narrate "Escena nueva."');
    }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const lines: string[] = [];
    const renderer = {
        isSkipLocked: false, typewriter: async (_name: string, text: string, done: () => void) => { lines.push(text); done(); },
        coverScreen: vi.fn(async () => {}), clearScene: vi.fn(), pause: async () => {}, hideTextBox: async () => {}, uncover: async () => {},
    };
    const audio = { stopVoice: vi.fn(), preloadVoice: vi.fn() };
    const engine = new Dramaturge({} as never, renderer as never, audio as never, new GameState());
    const scenes = new SceneManager(engine, new KParser(), '/scripts/');
    engine.sceneLoader = (target, transition) => scenes.goto(target, transition);
    const ended = engine.onScriptEnd = vi.fn();
    await engine.loadScript(new KParser().parse(script));
    await engine.next();
    return { engine, scenes, renderer, lines, ended, connect: () => { online = true; } };
}

it.each(['goto b', 'goto b fade:black'])('«%s» sin red: la escena sigue intacta y se repite al avanzar', async (jump) => {
    const { engine, renderer, lines, ended, connect } = await play(`narrate "Uno."\n${jump}\nnarrate "No debe leerse."`);
    await engine.next();
    expect(renderer.clearScene).not.toHaveBeenCalled();
    expect(renderer.coverScreen).not.toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
    expect(lines).toEqual(['Uno.']);

    connect();
    await engine.next();
    expect(lines).toEqual(['Uno.', 'Escena nueva.']);
});

it('pregunta si reintentar, y al hacerlo sigue sola', async () => {
    const { engine, scenes, lines, connect } = await play('narrate "Uno."\ngoto b');
    scenes.onLoadError = vi.fn(async () => { connect(); return true; });
    await engine.next();
    expect(scenes.onLoadError).toHaveBeenCalledTimes(1);
    expect(lines).toEqual(['Uno.', 'Escena nueva.']);
});

it('si el jugador sale mientras carga, la escena no se cuela en la partida nueva', async () => {
    const { engine, scenes, connect } = await play('narrate "Uno."\ngoto b');
    scenes.onLoadError = async () => { connect(); engine.reset(); return true; };
    await engine.next();
    expect(engine.instructions).toEqual([]);
});
