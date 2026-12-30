// tests/animation-flow.test.ts — el motor y las animaciones: orden, clics y salidas a mitad.

import { describe, expect, it, vi } from 'vitest';
import { Dramaturge } from '../src/core/Engine.ts';
import { Character } from '../src/core/models/Character.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { registerCommand } from '../src/core/storyCommands.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { GameState } from '../src/core/State.ts';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Renderer falso que anota cuándo empieza cada acción y deja decidir cuándo termina. */
function createStage(saveManager: object | null = null) {
    const log: string[] = [];
    const pending: { name: string; end: () => void }[] = [];
    const animate = (name: string) => {
        log.push(name);
        const finished = new Promise<void>((resolve) => pending.push({ name, end: resolve }));
        return Promise.resolve({ finished });
    };
    const renderer = {
        isSkipLocked: false,
        changeBackground: vi.fn((target: string, _effect?: string, _time?: string | number) => animate(`bg ${target}`)),
        showPicture: vi.fn((path: string, _effect?: string, _time?: string | number, _details?: object) => animate(`cg ${path}`)),
        hidePicture: vi.fn((_effect?: string, _time?: string | number) => animate('cg fuera')),
        setFilter: vi.fn((layer: string, look: { kind: string } | null, _ms?: number) => animate(`filtro ${layer} ${look?.kind}`)),
        playVideo: vi.fn((path: string, _volume: number) => animate(`vídeo ${path}`)),
        runOnLayer: vi.fn(async (run: (layer: object, signal: AbortSignal) => unknown, isCut?: boolean) => {
            void run({}, isCut ? AbortSignal.abort() : new AbortController().signal);
            return animate('propio');
        }),
        uncover: vi.fn(async () => {}),
        renderSprite: vi.fn((actor: string, _path: string, _at: string, _options?: object) => animate(`show ${actor}`)),
        hideSprite: vi.fn((actor: string, _options?: object) => animate(`hide ${actor}`)),
        moveSprite: vi.fn((actor: string, ..._rest: unknown[]) => animate(`move ${actor}`)),
        moveCamera: vi.fn((..._args: unknown[]) => animate('camera')),
        fxShake: vi.fn((..._args: unknown[]) => animate('shake')),
        fxFlash: vi.fn(() => animate('flash')),
        fxVignette: vi.fn(() => animate('vignette')),
        setFrame: vi.fn((style: string | null, _ms?: number) => animate(`frame ${style}`)),
        setMood: vi.fn((mood: string | null, _ms?: number) => animate(`mood ${mood}`)),
        setWeather: vi.fn((weather: { kind: string; intensity: number } | null, _ms?: number) => animate(`clima ${weather?.kind}`)),
        typeOnPage: vi.fn(async (lines: { speaker: string | null; text: string }[], done: () => void, _actor: string | null, _onOverflow: (kept: number) => void) => { log.push(lines.map(({ text }) => text).join('|')); done(); }),
        showLine: vi.fn((line: { text: string } | null, isPast: boolean) => { log.push(`${isPast ? '«' : '='}${line?.text ?? ''}`); }),
        fxSplat: vi.fn((kind: string, _amount?: number, _ms?: number) => animate(`splat ${kind}`)),
        showCard: vi.fn((content: { title: string }, _ms?: number) => animate(`card ${content.title}`)),
        showNotice: vi.fn((text: string) => { log.push(`aviso ${text}`); }),
        setBackgroundMotion: vi.fn((_motion: string | null, _instant?: boolean) => {}),
        updateSprite: vi.fn(() => animate('pose')),
        pause: vi.fn((ms: number) => animate(`wait ${ms}`).then(({ finished }) => finished)),
        typewriter: vi.fn(async (_name: string | null, text: string, done: () => void, _actor?: string | null) => { log.push(`“${text}”`); done(); }),
        hideTextBox: vi.fn(async () => {}),
        coverScreen: vi.fn(async () => {}),
        finishAnimations: vi.fn(() => pending.splice(0).forEach(({ end }) => end())),
        clearScene: vi.fn(() => pending.splice(0).forEach(({ end }) => end())),
        faceHeight: vi.fn(() => 0.7), reorderSprite: vi.fn(), skipTypewriter: vi.fn(), flashTextBox: vi.fn(),
        applyNarrationMode: vi.fn(), activateInstantMode: vi.fn(), setTextSpeed: vi.fn(),
    };
    const character = (id: string) => ({ id, name: id, basePath: '/s/', voicePrefix: '', poses: [{ alias: 'neutral', file: id }], role: 'Guía', facts: [{ id: 'secreto', label: 'Su secreto', text: 'Fue ella.', secret: true }] });
    const gallery = { get: vi.fn(async () => undefined), put: vi.fn(async (_entry: object) => {}) };
    const db = {
        gallery,
        cgs: { get: async (id: string) => (id === 'reunion' ? { id, title: 'La reunión', image: 'cg/juntos.png' } : undefined) },
        characters: { get: async (id: string) => character(id) },
        endings: { all: async () => [] },
        places: { get: async (id: string) => (id === 'faro' ? { id, name: 'El faro' } : undefined) },
    };
    const audio = { playBGM: vi.fn(), playSE: vi.fn(), playVoice: vi.fn(async (_name: string) => ({ ended: Promise.resolve() })), stopVoice: vi.fn(), preloadVoice: vi.fn(), setVolume: vi.fn() };
    const engine = new Dramaturge(db as never, renderer as never, audio as never, new GameState(), saveManager as never);
    const start = async (script: string) => {
        await engine.loadScript(new KParser().analyze(script).instructions);
        void engine.next();
        await flush();
    };
    return { engine, renderer, gallery, audio, log, pending, start };
}

describe('Fondo vivo', () => {
    it('no detiene la historia, y se guarda hasta que se apaga', async () => {
        const { engine, renderer, log, start } = createStage();
        await start('bg.motion drift\nnarrate "Uno."\nbg.motion off\nnarrate "Dos."');
        expect(log).toEqual(['“Uno.”']);
        expect(renderer.setBackgroundMotion).toHaveBeenLastCalledWith('drift', false);
        const saved = GameState.fromJSON(engine.state.toJSON());
        expect(saved.visualState.motion).toBe('drift');

        await engine.next();
        await flush();
        expect(renderer.setBackgroundMotion).toHaveBeenLastCalledWith(null, false);
        expect(engine.state.toJSON().visualState).not.toHaveProperty('motion');

        await engine.resumeFromState(saved);
        expect(renderer.setBackgroundMotion).toHaveBeenLastCalledWith('drift', true);
    });
});

describe('Tarjetas, fichas y marcos', () => {
    it('la tarjeta se espera; desde que empieza, el personaje tiene ficha', async () => {
        const { engine, renderer, log, pending, start } = createStage();
        await start('card valeria\ncard place faro 2s\nnarrate "Fin."');
        expect(log).toEqual(['card valeria']);
        expect(renderer.showCard).toHaveBeenLastCalledWith({ kind: 'character', title: 'valeria', detail: 'Guía' }, undefined);
        expect(engine.state.met).toEqual(['valeria']);
        pending.shift()!.end();
        await flush();
        expect(renderer.showCard).toHaveBeenLastCalledWith({ kind: 'place', title: 'El faro', detail: '' }, 2000);
        pending.shift()!.end();
        await flush();
        expect(log.at(-1)).toBe('“Fin.”');
    });

    it('un dato se descubre una vez, avisa sin detener la historia y se guarda en la partida', async () => {
        const { engine, log, start } = createStage();
        await start('reveal valeria.secreto\nreveal valeria.secreto\nreveal valeria.nada\nnarrate "Uno."');
        expect(log).toEqual(['aviso Nuevo dato de valeria: Su secreto', '“Uno.”']);
        const saved = GameState.fromJSON(engine.state.toJSON());
        expect(saved).toMatchObject({ met: ['valeria'], revealed: ['valeria.secreto'] });
        engine.reset();
        expect(engine.state).toMatchObject({ met: [], revealed: [] });
        expect(saved.revealed).toHaveLength(1);
    });

    it('el marco no detiene la historia, y vuelve al cargar', async () => {
        const { engine, renderer, log, start } = createStage();
        await start('frame lace 1s\nnarrate "Uno."\nframe off\nnarrate "Dos."');
        expect(log).toEqual(['frame lace', '“Uno.”']);
        const saved = GameState.fromJSON(engine.state.toJSON());
        await engine.next();
        await flush();
        expect(renderer.setFrame).toHaveBeenLastCalledWith(null, undefined);
        expect(engine.state.toJSON().visualState).not.toHaveProperty('frame');
        await engine.resumeFromState(saved);
        expect(renderer.setFrame).toHaveBeenLastCalledWith('lace', 0);
    });

    it('la emoción no detiene la historia, se guarda y vuelve al cargar', async () => {
        const { engine, renderer, log, start } = createStage();
        await start('mood sadness 3s\nnarrate "Uno."\nmood off\nnarrate "Dos."');
        expect(log).toEqual(['mood sadness', '“Uno.”']);
        expect(renderer.setMood).toHaveBeenLastCalledWith('sadness', 3000);
        const saved = GameState.fromJSON(engine.state.toJSON());
        await engine.next();
        await flush();
        expect(renderer.setMood).toHaveBeenLastCalledWith(null, undefined);
        expect(engine.state.toJSON().visualState).not.toHaveProperty('mood');
        await engine.resumeFromState(saved);
        expect(renderer.setMood).toHaveBeenLastCalledWith('sadness', 0);
    });

    it('una mancha no detiene la historia ni retira el cuadro', async () => {
        const { renderer, log, start } = createStage();
        await start('fx splat ink\nfx splat blood 0.8 2s\nnarrate "Uno."');
        expect(log).toEqual(['splat ink', 'splat blood', '“Uno.”']);
        expect(renderer.fxSplat.mock.calls).toEqual([['ink', undefined, undefined], ['blood', 0.8, 2000]]);
        expect(renderer.hideTextBox).not.toHaveBeenCalled();
    });

    it('el diálogo dice quién habla, y la narración que nadie', async () => {
        const { engine, renderer, start } = createStage();
        await start('miki:neutral "Uno."\nnarrate "Dos."');
        expect(renderer.typewriter.mock.lastCall![3]).toBe('miki');
        await engine.next();
        await flush();
        expect(renderer.typewriter.mock.lastCall![3]).toBeNull();
    });

    it('un lugar que no existe no detiene la historia', async () => {
        const { log, start } = createStage();
        await start('card place nada\nnarrate "Sigue."');
        expect(log).toEqual(['“Sigue.”']);
    });
});

describe('Orden de las animaciones', () => {
    it('cada acción empieza cuando la anterior terminó', async () => {
        const { log, pending, start } = createStage();
        await start('bg.set forest fade 1s\nshow valeria:neutral at left fade\nnarrate "Fin."');
        expect(log).toEqual(['bg forest']);
        pending.shift()!.end();
        await flush();
        expect(log).toEqual(['bg forest', 'show valeria']);
        pending.shift()!.end();
        await flush();
        expect(log).toEqual(['bg forest', 'show valeria', '“Fin.”']);
    });

    it('un clic completa la animación en marcha, no la siguiente', async () => {
        const { engine, log, pending, start } = createStage();
        await start('bg.set forest\nshow valeria:neutral at left\nnarrate "Fin."');
        void engine.next();
        await flush();
        expect(log).toEqual(['bg forest', 'show valeria']);
        expect(pending.map(({ name }) => name)).toEqual(['show valeria']);
    });

    it('un clic también completa un wait', async () => {
        const { engine, log, start } = createStage();
        await start('wait 9s\nnarrate "Fin."');
        void engine.next();
        await flush();
        expect(log).toEqual(['wait 9000', '“Fin.”']);
    });

    it('la viñeta no detiene la historia', async () => {
        const { log, start } = createStage();
        await start('fx vignette on\nnarrate "Fin."');
        expect(log).toEqual(['vignette', '“Fin.”']);
    });

    it('salir a mitad de una animación no deja correr la escena vieja', async () => {
        const { engine, log, start } = createStage();
        await start('bg.set forest\nset flag.viejo = true\nnarrate "Escena vieja."');
        engine.reset();
        await start('narrate "Escena nueva."');
        expect(log).toEqual(['bg forest', '“Escena nueva.”']);
        expect(engine.state.flags).toEqual({});
        expect(engine.currentIndex).toBe(1);
    });

    it('goto sin fundido continúa solo con la escena nueva', async () => {
        const { engine, log, start } = createStage();
        engine.sceneLoader = async () => engine.loadScript(new KParser().analyze('narrate "Otra escena."').instructions);
        await start('goto cap02/scene_01');
        expect(log).toEqual(['“Otra escena.”']);
    });
});

describe('Personajes en escena', () => {
    it('dos personajes en el mismo sitio se pueden ocultar por separado', async () => {
        const { engine, renderer, log, start } = createStage();
        renderer.renderSprite.mockResolvedValue(undefined as never);
        await start('show valeria:neutral at left\nshow miki:neutral at left\nhide valeria');
        expect(log).toEqual(['hide valeria']);
        expect(Object.keys(engine.state.visualState.sprites)).toEqual(['miki']);
    });

    it('una partida antigua, guardada por sitios, se restaura', async () => {
        const { engine, renderer } = createStage();
        await engine.resumeFromState(new GameState({
            visualState: { sprites: { right: { actorId: 'miki', path: '/s/miki' } } },
        }));
        expect(renderer.renderSprite).toHaveBeenCalledWith('miki', '/s/miki', '0.8', { effect: 'none', scale: 1, flip: false });
        expect(engine.state.visualState.sprites.miki).toMatchObject({ x: 0.8 });
    });
});

describe('parallel, nowait, cámara y move', () => {
    it('parallel empieza todo junto y espera a la última', async () => {
        const { log, pending, start } = createStage();
        await start('parallel\nshow miki:neutral at right\ncamera zoom 1.2\nend\nnarrate "Fin."');
        expect(log.sort()).toEqual(['camera', 'show miki']);
        pending.shift()!.end();
        await flush();
        expect(log).not.toContain('“Fin.”');
        pending.shift()!.end();
        await flush();
        expect(log).toContain('“Fin.”');
    });

    it('nowait no detiene la historia ni retira el cuadro', async () => {
        const { renderer, log, start } = createStage();
        await start('camera zoom 1.2 5s nowait\nnarrate "Fin."');
        expect(log).toEqual(['camera', '“Fin.”']);
        expect(renderer.hideTextBox).not.toHaveBeenCalled();
    });

    it('la cámara se acerca a la cara del personaje y su encuadre se guarda', async () => {
        const { engine, renderer, start } = createStage();
        renderer.renderSprite.mockResolvedValue(undefined as never);
        await start('show valeria:neutral at right\ncamera zoom 1.5 at valeria 1s');
        const [goal, ms] = renderer.moveCamera.mock.calls[0] as [{ x: number; y: number }, number];
        expect(goal).toMatchObject({ zoom: 1.5, x: 0.8 });
        expect(1 - 0.7 - goal.y).toBeLessThan(0); // la cara, por encima del centro
        expect(ms).toBe(1000);
        const saved = GameState.fromJSON(JSON.parse(JSON.stringify(engine.state.toJSON())));
        expect(saved.visualState.camera).toMatchObject({ zoom: 1.5, x: 0.8, roll: 0 });
    });

    it('move guarda sitio, tamaño, espejo y orden', async () => {
        const { engine, renderer, start } = createStage();
        renderer.renderSprite.mockResolvedValue(undefined as never);
        renderer.moveSprite.mockResolvedValue(undefined as never);
        await start([
            'show valeria:neutral at left', 'show miki:neutral at right',
            'move valeria to 0.4 scale 1.2 flip front',
        ].join('\n'));
        const { sprites } = engine.state.visualState;
        expect(sprites.valeria).toMatchObject({ x: 0.4, scale: 1.2, flip: true });
        expect(Object.keys(sprites)).toEqual(['miki', 'valeria']);
    });

    it('move de alguien que no está en escena no rompe la historia', async () => {
        const { log, start } = createStage();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await start('move miki to left\nnarrate "Fin."');
        expect(log).toEqual(['“Fin.”']);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});

describe('Guardar y cargar vuelve a donde se estaba', () => {
    /** Juega `script` con `clicks` clics, guarda, y carga en un motor nuevo. */
    async function saveAndLoad(script: string, clicks: number, solve?: () => Promise<{ passed: boolean; score: number }>) {
        const saved: string[] = [];
        const saveManager = { save: async (state: GameState) => { saved.push(JSON.stringify(state.toJSON())); } };
        const before = createStage(saveManager);
        before.engine.puzzleResolver = solve ?? null;
        await before.start(script);
        for (let i = 0; i < clicks; i++) { void before.engine.next(); await flush(); }
        await before.engine.saveToSlot('slot_1');

        const after = createStage();
        const reopened = vi.fn(async () => ({ passed: true, score: 10 }));
        after.engine.puzzleResolver = reopened;
        await after.engine.loadScript(new KParser().analyze(script).instructions);
        await after.engine.resumeFromState(GameState.fromJSON(JSON.parse(saved[0])));
        after.log.length = 0;
        void after.engine.next();
        await flush();
        return { ...after, reopened };
    }

    it('repite la frase en pantalla y sigue con la próxima', async () => {
        const { engine, log } = await saveAndLoad('narrate "Uno."\nnarrate "Dos."\nnarrate "Tres."', 1);
        expect(log).toEqual(['“Dos.”']);
        void engine.next();
        await flush();
        expect(log).toEqual(['“Dos.”', '“Tres.”']);
    });

    it('en la última frase también', async () => {
        expect((await saveAndLoad('narrate "Uno."\nnarrate "Dos."', 1)).log).toEqual(['“Dos.”']);
    });

    it('en el resultado de un acertijo no lo reabre ni suma puntos otra vez', async () => {
        const { engine, log, reopened } = await saveAndLoad('puzzle P01 pass:"Bien." fail:"Mal."\nnarrate "Fin."', 0,
            async () => ({ passed: true, score: 10 }));
        expect(log).toEqual(['“Bien.”']);
        expect(reopened).not.toHaveBeenCalled();
        expect(engine.state.score).toBe(10);
    });

    it('con el acertijo abierto, vuelve a abrirlo', async () => {
        const { log, reopened } = await saveAndLoad('narrate "Uno."\npuzzle P01 pass:"Bien." fail:"Mal."', 1, () => new Promise(() => {}));
        expect(reopened).toHaveBeenCalledOnce();
        expect(log).toEqual(['“Bien.”']);
    });

    it('un acertijo repetido más adelante se abre de nuevo', async () => {
        const { engine, reopened } = await saveAndLoad('puzzle P01 pass:"Bien." fail:"Mal."\npuzzle P01 pass:"Bien." fail:"Mal."', 0,
            async () => ({ passed: true, score: 10 }));
        void engine.next();
        await flush();
        expect(reopened).toHaveBeenCalledOnce();
    });

    it('en la rama no elegida no hay nada que repetir', async () => {
        const { log } = await saveAndLoad('narrate "Uno."\nif flag.a == true\nnarrate "Nunca."\nendif', 1);
        expect(log).toEqual([]);
    });
});

describe('La voz va con su bloque', () => {
    const script = 'ana:neutral "Uno." [001]\nana:neutral "Dos." [002]\nnarrate "Tres."';

    it('suena antes de escribir, se corta al avanzar y se prepara la siguiente', async () => {
        const { engine, audio, log, start } = createStage();
        let begin!: () => void;
        audio.playVoice.mockImplementationOnce((name) => new Promise((resolve) => {
            begin = () => { log.push(name); resolve({ ended: Promise.resolve() }); };
        }));
        await start(script);
        expect(log).toEqual([]);
        begin();
        await flush();
        expect(log).toEqual(['001', '“Uno.”']);
        expect(audio.preloadVoice).toHaveBeenCalledWith('002');

        const stops = audio.stopVoice.mock.calls.length;
        await engine.next();
        expect(audio.stopVoice.mock.calls.length).toBe(stops + 1);
        expect(audio.playVoice).toHaveBeenLastCalledWith('002');
    });

    it('en Auto se espera a que termine de hablar', async () => {
        vi.useFakeTimers();
        try {
            const { engine, audio, log } = createStage();
            let end!: () => void;
            audio.playVoice.mockResolvedValueOnce({ ended: new Promise<void>((resolve) => { end = resolve; }) });
            engine.autoMode = true;
            await engine.loadScript(new KParser().analyze(script).instructions);
            void engine.next();
            await vi.advanceTimersByTimeAsync(60_000);
            expect(log).toEqual(['“Uno.”']);
            end();
            await vi.advanceTimersByTimeAsync(5_000);
            expect(log).toContain('“Dos.”');
        } finally {
            vi.useRealTimers();
        }
    });

    it('al saltar texto leído no hay voces', async () => {
        const { engine, audio, start } = createStage();
        vi.spyOn(engine.readLines, 'has').mockReturnValue(true);
        vi.spyOn(engine.readLines, 'hasScene').mockReturnValue(true);
        engine.skipMode = true;
        await start(script);
        expect(audio.playVoice).not.toHaveBeenCalled();
    });
});

it('un personaje puede tener más de ocho poses', () => {
    const poses = Array.from({ length: 12 }, (_, i) => ({ alias: `p${i}`, file: `f${i}` }));
    expect(new Character({ id: 'a', name: 'A', basePath: '/s/', voicePrefix: '', poses }).getSprite('p11')).toBe('/s/f11');
});

describe('Ilustraciones, filtros y vídeo', () => {
    it('la ilustración se espera, se consigue sola y se guarda hasta que se quita', async () => {
        const { engine, renderer, gallery, log, pending, start } = createStage();
        await start('cg show reunion iris at valeria 1s\nnarrate "Uno."\ncg hide fade 1s\nnarrate "Dos."');
        // La imagen es la del catálogo, sin extensión.
        expect(renderer.showPicture).toHaveBeenCalledWith('/assets/cg/juntos', 'iris', '1s', { side: undefined, at: 'valeria' });
        expect(gallery.put).toHaveBeenCalledWith(expect.objectContaining({ id: 'reunion', title: 'La reunión' }));
        expect(log).toHaveLength(1);
        pending.shift()!.end();
        await flush();
        expect(log.at(-1)).toBe('“Uno.”');
        const saved = GameState.fromJSON(engine.state.toJSON());
        expect(saved.visualState.cg).toBe('reunion');

        void engine.next();
        await flush();
        expect(engine.state.toJSON().visualState).not.toHaveProperty('cg');

        gallery.put.mockClear();
        await engine.resumeFromState(saved);
        expect(renderer.showPicture).toHaveBeenLastCalledWith('/assets/cg/juntos', 'none');
        expect(gallery.put).not.toHaveBeenCalled();
    });

    it('sin catálogo la busca por su nombre', async () => {
        const { renderer, gallery, start } = createStage();
        await start('cg show otra nowait\nnarrate "Uno."');
        expect(renderer.showPicture).toHaveBeenCalledWith('/assets/cg/otra', undefined, undefined, expect.anything());
        expect(gallery.put).toHaveBeenCalledWith(expect.objectContaining({ id: 'otra', title: 'otra' }));
    });

    it('cada capa guarda su filtro, y quitarlo de todo las limpia', async () => {
        const { engine, renderer, log, start } = createStage();
        await start('filter tint #304080 bg 2s\nfilter sepia all\nnarrate "Uno."\nfilter off bg\nnarrate "Dos."\nfilter glitch chars\nfilter off 1s\nnarrate "Tres."');
        expect(log.at(-1)).toBe('“Uno.”'); // no detienen la historia
        expect(renderer.setFilter).toHaveBeenNthCalledWith(1, 'bg', { kind: 'tint', color: '#304080' }, 2000);
        const saved = GameState.fromJSON(engine.state.toJSON());
        expect(saved.visualState.filters).toEqual({ bg: { kind: 'tint', color: '#304080' }, all: { kind: 'sepia' } });
        await engine.next();
        await flush();
        expect(engine.state.visualState.filters).toEqual({ all: { kind: 'sepia' } });
        await engine.next();
        await flush();
        expect(renderer.setFilter).toHaveBeenLastCalledWith('chars', null, 1000);
        expect(engine.state.toJSON().visualState).not.toHaveProperty('filters');

        await engine.resumeFromState(saved);
        expect(renderer.setFilter).toHaveBeenLastCalledWith('all', { kind: 'sepia' }, 0);
    });

    it('el vídeo detiene la historia y respeta el volumen de los efectos; al saltar texto no se ve', async () => {
        const { engine, renderer, log, pending, start } = createStage();
        engine.state.audioSettings.sfxVolume = 0.5;
        await start('video intro 0.8\nnarrate "Uno."');
        expect(renderer.playVideo).toHaveBeenCalledWith('/assets/video/intro', 0.4);
        expect(log).toEqual(['vídeo /assets/video/intro']);
        pending.shift()!.end();
        await flush();
        expect(log.at(-1)).toBe('“Uno.”');

        vi.spyOn(engine.readLines, 'has').mockReturnValue(true);
        vi.spyOn(engine.readLines, 'hasScene').mockReturnValue(true);
        renderer.playVideo.mockClear();
        engine.skipMode = true;
        await start('video intro\nnarrate "Uno."');
        expect(renderer.playVideo).not.toHaveBeenCalled();
    });

    it('un comando propio detiene la historia, toca la partida y, si no existe, no la rompe', async () => {
        const seen: unknown[] = [];
        registerCommand('ensayo', { label: 'Ensayo', help: '', run(args, { signal, setFlag, getFlag, hasItem, playSound }) {
            setFlag('visto', Number(getFlag('visto') ?? 0) + 1);
            playSound('golpe', 0.3);
            seen.push([args, signal.aborted, hasItem('llave')]);
        } });
        const { engine, audio, log, pending, start } = createStage();
        engine.state.inventory.push('llave');
        const script = 'run ensayo 3 "dos cosas"\nnarrate "Uno."';
        await start(script);
        expect(log).toEqual(['propio']);
        pending.shift()!.end();
        await flush();
        expect(log.at(-1)).toBe('“Uno.”');
        expect(audio.playSE).toHaveBeenCalledWith('golpe', 0.3);

        vi.spyOn(engine.readLines, 'has').mockReturnValue(true);
        vi.spyOn(engine.readLines, 'hasScene').mockReturnValue(true);
        audio.playSE.mockClear();
        engine.skipMode = true;
        await start(script);
        expect(seen).toEqual([[['3', 'dos cosas'], false, true], [['3', 'dos cosas'], true, true]]);
        expect(engine.state.flags.visto).toBe(2);
        expect(audio.playSE).not.toHaveBeenCalled();

        const other = createStage();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await other.start('run olvidado\nnarrate "Sigue."');
        expect(other.log).toEqual(['“Sigue.”']);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });

    it('se escriben mal y el aviso dice cómo', () => {
        const parser = new KParser();
        for (const source of ['cg reunion', 'filter azul', 'filter tint', 'filter sepia todo', 'video', 'video intro 1s']) {
            expect(parser.analyze(source).diagnostics, source).toHaveLength(1);
        }
        for (const source of ['cg show a', 'cg hide', 'cg show a wipe left 2s nowait', 'filter tint #abc chars 0.3s # de noche', 'filter off', 'video intro .5']) {
            expect(parser.analyze(source).diagnostics, source).toEqual([]);
        }
        expect(startAt(parser.outline('cg show a\nfilter sepia bg\nvideo intro\nnarrate "Uno."'), 3).prologue).toBe('cg show a\nfilter sepia bg');
    });
});
