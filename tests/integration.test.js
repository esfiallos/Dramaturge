// tests/integration.test.js
//
// Tests de integración — Engine + InstructionExecutor + Parser juntos.
//
// ESTRATEGIA:
//   Se testea el comportamiento observable del sistema completo:
//   dado un script .dan, el estado del juego cambia de la forma esperada.
//
//   Lo que se mockea:
//     · Renderer   — para no necesitar PixiJS ni DOM
//     · Audio      — para no necesitar Howler
//     · DB         — para no necesitar Dexie/IndexedDB
//     · SceneManager — el goto se intercepta, no se fetch
//
//   Lo que NO se mockea:
//     · Parser     — procesa scripts .dan reales
//     · Engine     — ciclo de avance real
//     · InstructionExecutor — handlers reales
//     · ConditionEvaluator — evaluación real de condiciones
//     · GameState  — estado real
//
// PATRÓN DE AVANCE:
//   El engine bloquea en DIALOGUE/NARRATE esperando input del jugador.
//   En los tests, simulamos ese input llamando engine.next() manualmente
//   después de cada línea de texto.
//
//   Para avanzar automáticamente por un script completo usamos runScript(),
//   que detecta cuando el engine está bloqueado y llama next().

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Dramaturge }          from '../src/core/Engine.ts';
import { KParser }             from '../src/core/parser/Parser.ts';
import { GameState }           from '../src/core/State.ts';

// ─────────────────────────────────────────────────────────────────────────────
// MOCKS
// ─────────────────────────────────────────────────────────────────────────────

function createMockRenderer() {
    // typewriter: resuelve inmediatamente y llama onDone para no bloquear
    const typewriter = vi.fn().mockImplementation((_name, _text, onDone) => {
        onDone?.();
        return Promise.resolve();
    });

    return {
        typewriter,
        changeBackground:  vi.fn().mockResolvedValue(undefined),
        showPicture:       vi.fn().mockResolvedValue(undefined),
        uncover:           vi.fn().mockResolvedValue(undefined),
        renderSprite:      vi.fn().mockResolvedValue(undefined),
        hideSprite:        vi.fn().mockResolvedValue(undefined),
        updateSprite:      vi.fn().mockResolvedValue(undefined),
        moveSprite:        vi.fn().mockResolvedValue(undefined),
        reorderSprite:     vi.fn(),
        faceHeight:        vi.fn(() => null),
        moveCamera:        vi.fn().mockResolvedValue(undefined),
        hideTextBox:       vi.fn().mockResolvedValue(undefined),
        finishAnimations:  vi.fn(),
        pause:             vi.fn().mockResolvedValue(undefined),
        coverScreen:       vi.fn().mockResolvedValue(undefined),
        setTextSpeed:      vi.fn(),
        thumbnail:         vi.fn(() => 'data:image/jpeg;base64,AA'),
        applyNarrationMode: vi.fn(),
        activateInstantMode: vi.fn(),
        skipTypewriter:    vi.fn(),
        flashTextBox:      vi.fn(),
        clearScene:        vi.fn(),
        fxShake:           vi.fn().mockResolvedValue(undefined),
        fxFlash:           vi.fn().mockResolvedValue(undefined),
        fxVignette:        vi.fn(),
        fxSplat:           vi.fn(),
        setMood:           vi.fn(),
        setWeather:        vi.fn(),
        typeOnPage:        vi.fn(async (_page, onDone) => onDone()),
        showNotice:        vi.fn(),
        showLine:          vi.fn(),
        get isSkipLocked() { return false; },
    };
}

function createMockAudio() {
    return {
        playBGM:    vi.fn(),
        playSE:     vi.fn(),
        playLoop:   vi.fn(),
        stopSE:     vi.fn(),
        playVoice:  vi.fn().mockResolvedValue({ ended: Promise.resolve() }),
        stopVoice:  vi.fn(),
        preloadVoice: vi.fn(),
        setVolume:  vi.fn(),
        pauseDuck:  vi.fn(),
        pauseUnduck: vi.fn(),
        stopBGM:    vi.fn(),
        unlock:     vi.fn(),
    };
}

function createMockDb() {
    // Simula personajes en DB para que PAWN_LOAD funcione
    const characters = new Map([
        ['valeria', {
            id: 'valeria', name: 'Valeria',
            basePath: '/assets/sprites/v/',
            voicePrefix: 'VAL_',
            poses: [
                { alias: 'neutral',  file: 'v_idle.webp' },
                { alias: 'triste',   file: 'v_sad.webp'  },
                { alias: 'sorpresa', file: 'v_surprised.webp' },
            ],
        }],
        ['miki', {
            id: 'miki', name: 'Miki',
            basePath: '/assets/sprites/m/',
            voicePrefix: 'MIK_',
            poses: [
                { alias: 'neutral', file: 'm_idle.webp' },
            ],
        }],
    ]);

    return {
        characters: { get: vi.fn((id) => Promise.resolve(characters.get(id))) },
        puzzles:    { get: vi.fn().mockResolvedValue(null) },
        gallery:    { get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined) },
        endings:    { all: vi.fn().mockResolvedValue([]) },
        saves:      { put: vi.fn().mockResolvedValue(undefined), get: vi.fn().mockResolvedValue(null) },
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS DE TEST
// ─────────────────────────────────────────────────────────────────────────────

const parser = new KParser();

/**
 * Crea un engine completamente configurado para tests de integración.
 * @returns {{ engine: Dramaturge, renderer: object, audio: object, db: object }}
 */
function createTestEngine() {
    const renderer = createMockRenderer();
    const audio    = createMockAudio();
    const db       = createMockDb();
    const state    = new GameState();

    const engine = new Dramaturge(/** @type {any} */ (db), /** @type {any} */ (renderer), /** @type {any} */ (audio), state, null);

    // puzzleResolver mockeado — devuelve pass o fail según el ID
    engine.puzzleResolver = vi.fn().mockResolvedValue(true); // PASS por defecto

    // sceneLoader mockeado — registra el goto sin navegar de verdad
    engine.sceneLoader = vi.fn().mockResolvedValue(undefined);

    return { engine, renderer, audio, db };
}

/**
 * Carga y ejecuta un script .dan completo, avanzando automáticamente.
 *
 * Después de cada instrucción que bloquea (typewriter llamó onDone,
 * lo que desbloquea el engine), llamamos next() para simular el clic.
 * Esto continúa hasta que no hay más instrucciones.
 *
 * @param {Dramaturge} engine
 * @param {string}     script — contenido .dan
 * @param {number}     [maxSteps=200] - límite de seguridad para evitar loops
 */
async function runScript(engine, script, maxSteps = 200) {
    const instructions = parser.parse(script);
    await engine.loadScript(instructions);
    await engine.next();

    let steps = 0;
    while (engine.currentIndex < engine.instructions.length && steps < maxSteps) {
        if (!engine.isBlocked) {
            await engine.next();
        }
        steps++;

        // Pequeña pausa para permitir que las Promises se resuelvan
        await new Promise(resolve => setTimeout(resolve, 0));

        if (engine.currentIndex >= engine.instructions.length) break;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// TESTS DE INTEGRACIÓN
// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — secuencia lineal básica', () => {

    it('ejecuta diálogo y narración actualizando el backlog en orden', async () => {
        const { engine } = createTestEngine();

        const script = `
pawn valeria
narrate "El bosque guardaba silencio."
valeria:neutral "¿Hay alguien aquí?"
narrate "Nadie respondió."
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog).toHaveLength(3);
        expect(engine.backlog[0]).toMatchObject({ speaker: null,      text: 'El bosque guardaba silencio.' });
        expect(engine.backlog[1]).toMatchObject({ speaker: 'Valeria', text: '¿Hay alguien aquí?' });
        expect(engine.backlog[2]).toMatchObject({ speaker: null,      text: 'Nadie respondió.' });
    });

    it('llama changeBackground con los parámetros correctos', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, 'bg.set forest fade 2s');

        expect(renderer.changeBackground).toHaveBeenCalledWith('forest', 'fade', '2s', expect.anything());
    });

    it('actualiza visualState.bg en el estado del juego', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, 'bg.set mansion');

        expect(engine.state.visualState.bg).toBe('mansion');
    });

    it('llega al final del script — currentIndex == instructions.length', async () => {
        const { engine } = createTestEngine();

        const script = `
pawn valeria
narrate "Una línea."
valeria:neutral "Otra línea."
        `.trim();

        await runScript(engine, script);

        expect(engine.currentIndex).toBe(engine.instructions.length);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — flags y condicionales', () => {

    it('set flag → if verdadero → ejecuta la rama correcta', async () => {
        const { engine } = createTestEngine();

        const script = `
set flag.visitado = true
if flag.visitado == true
    narrate "Rama verdadera."
else
    narrate "Rama falsa."
endif
        `.trim();

        await runScript(engine, script);

        // Solo debe haber una entrada en el backlog — la rama verdadera
        expect(engine.backlog).toHaveLength(1);
        expect(engine.backlog[0].text).toBe('Rama verdadera.');
    });

    it('set flag → if falso → ejecuta la rama else', async () => {
        const { engine } = createTestEngine();

        const script = `
set flag.visto = false
if flag.visto == true
    narrate "Verdadero."
else
    narrate "Falso."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog).toHaveLength(1);
        expect(engine.backlog[0].text).toBe('Falso.');
    });

    it('if sin else — condición falsa salta el bloque', async () => {
        const { engine } = createTestEngine();

        const script = `
if flag.inexistente == true
    narrate "No debería ejecutarse."
endif
narrate "Tras el bloque."
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog).toHaveLength(1);
        expect(engine.backlog[0].text).toBe('Tras el bloque.');
    });

    it('comparación numérica — > — funciona correctamente', async () => {
        const { engine } = createTestEngine();

        const script = `
set flag.intentos = 3
if flag.intentos > 2
    narrate "Muchos intentos."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog[0].text).toBe('Muchos intentos.');
    });

    it('if anidado — ambas condiciones evaluadas independientemente', async () => {
        const { engine } = createTestEngine();

        const script = `
set flag.a = true
set flag.b = true
if flag.a == true
    if flag.b == true
        narrate "Ambos."
    endif
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog[0].text).toBe('Ambos.');
    });

    it('los flags persisten en el estado del juego', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, `
set flag.capitulo = 2
set flag.conoce_aldric = true
        `.trim());

        expect(engine.state.getFlag('capitulo')).toBe(2);
        expect(engine.state.getFlag('conoce_aldric')).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — inventario', () => {

    it('inventory.add → if inventory.has → rama verdadera', async () => {
        const { engine } = createTestEngine();

        const script = `
set inventory.add llave_maestra
if inventory.has llave_maestra
    narrate "Tienes la llave."
else
    narrate "No tienes la llave."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog[0].text).toBe('Tienes la llave.');
    });

    it('inventory.remove → if inventory.has → rama falsa', async () => {
        const { engine } = createTestEngine();

        const script = `
set inventory.add llave_maestra
set inventory.remove llave_maestra
if inventory.has llave_maestra
    narrate "Tienes la llave."
else
    narrate "No tienes la llave."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.backlog[0].text).toBe('No tienes la llave.');
    });

    it('añadir no crea duplicados', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, `
set inventory.add llave_maestra
set inventory.add llave_maestra
        `.trim());

        expect(engine.state.inventory.filter(i => i === 'llave_maestra')).toHaveLength(1);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — puzzle', () => {

    it('puzzle PASS → flag result = true → rama correspondiente', async () => {
        const { engine } = createTestEngine();

        // puzzleResolver ya mockeado para devolver true (PASS)
        const script = `
puzzle P01 pass:"¡Correcto!" fail:"Incorrecto."
if flag.P01_result == true
    narrate "El puzzle se resolvió."
else
    narrate "El puzzle falló."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.state.getFlag('P01_result')).toBe(true);
        // El backlog tiene el texto del pass + la narración condicional
        expect(engine.backlog.some(e => e.text === 'El puzzle se resolvió.')).toBe(true);
    });

    it('puzzle FAIL → flag result = false → rama else', async () => {
        const { engine } = createTestEngine();

        engine.puzzleResolver = vi.fn().mockResolvedValue(false); // FAIL

        const script = `
puzzle P02 pass:"Bien." fail:"Mal."
if flag.P02_result == true
    narrate "Pasó."
else
    narrate "Falló."
endif
        `.trim();

        await runScript(engine, script);

        expect(engine.state.getFlag('P02_result')).toBe(false);
        expect(engine.backlog.some(e => e.text === 'Falló.')).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — goto y escenas', () => {

    it('goto llama sceneLoader con el target correcto', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, 'goto cap02/scene_01');

        expect(engine.sceneLoader).toHaveBeenCalledWith('cap02/scene_01', null);
    });

    it('goto con fade pasa el color correcto', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, 'goto cap02/scene_01 fade:black');

        expect(engine.sceneLoader).toHaveBeenCalledWith('cap02/scene_01', expect.objectContaining({ effect: 'black' }));
    });
});

describe('Integración — fin del guion', () => {

    it('avisa al agotar las instrucciones, no antes', async () => {
        const { engine } = createTestEngine();
        engine.onScriptEnd = vi.fn();
        await engine.loadScript(parser.parse('narrate "Última línea."'));

        await engine.next();
        expect(engine.onScriptEnd).not.toHaveBeenCalled();

        await engine.next();
        expect(engine.onScriptEnd).toHaveBeenCalledTimes(1);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — script completo con múltiples mecánicas', () => {

    it('ejecuta un script de 20 líneas con condicionales, inventario y puzzle', async () => {
        const { engine } = createTestEngine();

        // Este script cubre: pawn, bg, audio, narrate, dialogue,
        // set flag, set inventory, if/else/endif, puzzle, unlock
        const script = `
pawn valeria
bg.set forest fade 1s
audio.bgm play[track_01] 0.4
narrate "La mansión llevaba décadas abandonada."
valeria:neutral "¿Por qué vine sola?"
set flag.cap01_inicio = true
set inventory.add mapa_viejo
if flag.cap01_inicio == true
    valeria:neutral "El mapa dice que hay algo aquí."
endif
if inventory.has mapa_viejo
    narrate "El mapa tembló en sus manos."
endif
puzzle P01 pass:"Lo encontró." fail:"No era aquí."
if flag.P01_result == true
    set flag.secreto_encontrado = true
    narrate "El secreto quedó al descubierto."
else
    valeria:neutral "Volveré cuando esté lista."
endif
unlock cg_01 title:"La mansión Voss"
        `.trim();

        await runScript(engine, script);

        // Estado final verificable
        expect(engine.state.getFlag('cap01_inicio')).toBe(true);
        expect(engine.state.hasItem('mapa_viejo')).toBe(true);
        expect(engine.state.getFlag('P01_result')).toBe(true);       // puzzle PASS
        expect(engine.state.getFlag('secreto_encontrado')).toBe(true);

        // El backlog tiene entradas (la cantidad exacta depende de ramas)
        expect(engine.backlog.length).toBeGreaterThan(0);

        // Se intentó desbloquear el CG
        expect(engine.sceneLoader).not.toHaveBeenCalled(); // no hay goto
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — lo leído y modo skip', () => {

    it('cada línea de texto completada queda leída', async () => {
        const { engine } = createTestEngine();

        const script = `
pawn valeria
narrate "Primera línea."
narrate "Segunda línea."
narrate "Tercera línea."
        `.trim();

        await runScript(engine, script);

        await engine.loadScript(engine.instructions);
        expect(engine.canSkip).toBe(true);
    });

    it('empezar de nuevo no olvida lo leído', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, 'narrate "Una línea."');
        const { instructions } = engine;

        engine.reset();
        await engine.loadScript(instructions);
        expect(engine.canSkip).toBe(true);
    });

    it('después de reset, el backlog está vacío', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, `
pawn valeria
narrate "Algo."
valeria:neutral "Algo más."
        `.trim());

        expect(engine.backlog.length).toBeGreaterThan(0);
        engine.reset();
        expect(engine.backlog).toHaveLength(0);
    });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('Integración — efectos de pantalla', () => {

    it('fx shake llama renderer.fxShake con los ms correctos', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, 'fx shake 0.4s');

        expect(renderer.fxShake).toHaveBeenCalledWith(400);
    });

    it('fx flash llama renderer.fxFlash con color y ms correctos', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, 'fx flash black 500ms');

        expect(renderer.fxFlash).toHaveBeenCalledWith('black', 500);
    });

    it('fx vignette on llama renderer.fxVignette(true)', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, 'fx vignette on');

        expect(renderer.fxVignette).toHaveBeenCalledWith(true);
    });
});
// ─────────────────────────────────────────────────────────────────────────────
// DRM-003 y DRM-091 — lo leído y el modo skip
// ─────────────────────────────────────────────────────────────────────────────

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

describe('DRM-003 — skip y lo leído', () => {

    it('lo leído en una escena no vale para otra', async () => {
        const { engine } = createTestEngine();

        await runScript(engine, `
narrate "Escena A, línea 1."
narrate "Escena A, línea 2."
narrate "Escena A, línea 3."
        `.trim());

        await engine.loadScript(parser.parse(`
narrate "Escena B, línea 1 — nunca leída."
narrate "Escena B, línea 2 — nunca leída."
        `.trim()));

        expect(engine.triggerSkipMode()).toBe(false);
    });

    it('el skip salta solo las líneas leídas y se detiene en la primera no leída', async () => {
        const { engine, renderer } = createTestEngine();
        const instructions = parser.parse(`
narrate "Leída 1."
narrate "Leída 2."
narrate "No leída."
        `.trim());

        // Partida antigua: el jugador había leído las dos primeras líneas
        const saved = new GameState();
        saved.currentIndex  = 0;
        saved.highWaterMark = 2;

        await engine.loadScript(instructions);
        await engine.resumeFromState(saved);

        const onStop = vi.fn();
        expect(engine.triggerSkipMode(onStop)).toBe(true);
        await wait(200);

        expect(renderer.activateInstantMode).toHaveBeenCalledTimes(2);
        expect(engine.skipMode).toBe(false);
        expect(onStop).toHaveBeenCalled();
        // El skip se detiene sobre la última línea leída; el clic muestra la no leída
        expect(engine.currentIndex).toBe(2);
    });

    it('DRM-025: una partida guardada sigue en su frase aunque se añadan líneas arriba', async () => {
        const { engine } = createTestEngine();
        await runScript(engine, 'narrate "Uno."\nnarrate "Dos."\nnarrate "Tres."', 2);
        engine.stopAllReadingModes();
        await engine.saveToSlot('slot_1');
        const saved = GameState.fromJSON(JSON.parse(JSON.stringify(engine.state.toJSON())));
        const textAt = (game) => /** @type {any} */ (game.instructions[game.currentIndex]).text;
        const reading = /** @type {any} */ (engine.instructions[saved.currentIndex]).text;
        const { currentIndex } = saved;

        const next = createTestEngine().engine;
        await next.loadScript(parser.parse('narrate "Nueva."\nwait 1s\nnarrate "Uno."\nnarrate "Dos."\nnarrate "Tres."'));
        expect(await next.resumeFromState(saved)).toBe(true);
        expect(textAt(next)).toBe(reading);
        expect(next.currentIndex).toBe(currentIndex + 2);
    });

    it('en una escena nueva la primera línea no se considera leída', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, 'narrate "Primera línea de todas."');

        expect(renderer.activateInstantMode).not.toHaveBeenCalled();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// DRM-079 — Puntaje acumulado
// ─────────────────────────────────────────────────────────────────────────────

describe('DRM-079 — puntaje acumulado', () => {

    it('un puzzle resuelto suma su puntaje al estado', async () => {
        const { engine } = createTestEngine();
        engine.puzzleResolver = vi.fn()
            .mockResolvedValueOnce({ passed: true, score: 10 })
            .mockResolvedValueOnce({ passed: true, score: 25 });

        await runScript(engine, [
            'puzzle P01 pass:"Bien." fail:"Mal."',
            'puzzle P02 pass:"Bien." fail:"Mal."',
        ].join('\n'));

        expect(engine.state.score).toBe(35);
    });

    it('un puzzle fallado no suma puntos aunque el resolver los informe', async () => {
        const { engine } = createTestEngine();
        engine.puzzleResolver = vi.fn().mockResolvedValue({ passed: false, score: 50 });

        await runScript(engine, 'puzzle P01 pass:"Bien." fail:"Mal."');

        expect(engine.state.score).toBe(0);
        expect(engine.state.getFlag('P01_result')).toBe(false);
    });

    it('un resolver que devuelve solo un booleano sigue funcionando (0 puntos)', async () => {
        const { engine } = createTestEngine(); // mock por defecto: true

        await runScript(engine, 'puzzle P01 pass:"Bien." fail:"Mal."');

        expect(engine.state.getFlag('P01_result')).toBe(true);
        expect(engine.state.score).toBe(0);
    });

    it('if score compara contra el puntaje acumulado', async () => {
        const { engine } = createTestEngine();
        engine.puzzleResolver = vi.fn().mockResolvedValue({ passed: true, score: 120 });

        await runScript(engine, `
puzzle P01 pass:"Bien." fail:"Mal."
if score >= 100
    narrate "Final bueno."
else
    narrate "Final normal."
endif
if score < 50
    narrate "No debería verse."
endif
        `.trim());

        expect(engine.backlog.some(e => e.text === 'Final bueno.')).toBe(true);
        expect(engine.backlog.some(e => e.text === 'Final normal.')).toBe(false);
        expect(engine.backlog.some(e => e.text === 'No debería verse.')).toBe(false);
    });

    it('el puntaje se guarda en el snapshot, sobrevive a fromJSON y se reinicia con reset', () => {
        const state = new GameState();
        state.addScore(40);

        const restored = GameState.fromJSON(JSON.parse(JSON.stringify(state.toJSON())));
        expect(restored.score).toBe(40);

        restored.reset();
        expect(restored.score).toBe(0);
    });

    it('un save anterior a DRM-079 carga con puntaje 0', () => {
        const oldSave = { currentFile: 'cap01/scene_01.dan', currentIndex: 3, flags: {} };
        expect(GameState.fromJSON(oldSave).score).toBe(0);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Bug: personajes cargados con pawn se pierden al cargar una partida
// ─────────────────────────────────────────────────────────────────────────────

describe('Cargar partida — personajes fuera de pantalla', () => {

    it('show de un personaje cargado con pawn antes del save funciona tras cargar', async () => {
        const { engine, renderer } = createTestEngine();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const instructions = parser.parse([
            'pawn valeria, miki',
            'show valeria:neutral at left',
            'narrate "Aquí se guardó la partida."',
            'show miki:neutral at right',
            'miki:neutral "Llegué."',
        ].join('\n'));

        // Save hecho en la narración: valeria en pantalla, miki solo con pawn.
        const saved = new GameState({
            currentIndex: 3,
            visualState: { sprites: { left: { actorId: 'valeria', path: '/assets/sprites/v/v_idle.webp' } } },
        });

        // Un engine recién creado (la página se recargó) no tiene a miki en memoria.
        await engine.loadScript(instructions);
        await engine.resumeFromState(saved);
        await engine.next();
        await wait(50);

        expect(renderer.renderSprite).toHaveBeenCalledWith(
            'miki', expect.stringContaining('m_idle'), 'right', expect.objectContaining({ effect: undefined }));
        expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('no está cargado'));

        // El diálogo usa el nombre visible del personaje, no su ID.
        await engine.next();
        await wait(50);
        expect(engine.backlog.at(-1)).toMatchObject({ speaker: 'Miki', text: 'Llegué.' });
    });

    it('un personaje que no existe en la DB no rompe la escena', async () => {
        const { engine, renderer } = createTestEngine();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await runScript(engine, 'show fantasma:neutral at center\nnarrate "Sigue."');

        expect(renderer.renderSprite).not.toHaveBeenCalledWith('fantasma', expect.anything(), expect.anything(), expect.anything());
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('"fantasma" no encontrado'));
        expect(engine.backlog.at(-1)?.text).toBe('Sigue.');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// DRM-133 — El texto tras un puzzle es narración normal
// ─────────────────────────────────────────────────────────────────────────────

describe('DRM-133 — texto de acierto o fallo del puzzle', () => {

    it('tras un diálogo, se escribe como narración y queda en el historial', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, [
            'pawn miki',
            'miki:neutral "¿Qué tan lista estás?"',
            'puzzle P01 pass:"Correcto, eran siete." fail:"No era eso."',
        ].join('\n'));

        expect(renderer.typewriter).toHaveBeenLastCalledWith(null, 'Correcto, eran siete.', expect.any(Function), null);
        expect(engine.backlog.at(-1)).toEqual({ speaker: null, text: 'Correcto, eran siete.' });
        expect(engine.state.visualState.mode).toBe('narrate');
    });

    it('tras una narración, también se escribe como narración', async () => {
        const { engine, renderer } = createTestEngine();

        await runScript(engine, [
            'narrate "La sala estaba en silencio."',
            'puzzle P01 pass:"Bien." fail:"Mal."',
        ].join('\n'));

        expect(renderer.typewriter).toHaveBeenLastCalledWith(null, 'Bien.', expect.any(Function), null);
        expect(engine.backlog.map(entry => entry.text)).toEqual(['La sala estaba en silencio.', 'Bien.']);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Música y sonidos desde el guion
// ─────────────────────────────────────────────────────────────────────────────

describe('cuentas y preguntas', () => {
    const SCRIPT = `input flag.nombre "¿Cómo te llamas?" default:"Val"
set flag.nombre2 = "Ana Ruiz"
set flag.x += 2
set coins += 3
set coins -= 5
if flag.x == 2 and coins == 0
narrate "Hola, {flag.nombre}: {flag.x}."
endif`;

    it('pregunta, guarda lo escrito tal cual y lo dice', async () => {
        const { engine, renderer } = createTestEngine();
        engine.textResolver = vi.fn().mockResolvedValue('007');
        await runScript(engine, SCRIPT);
        expect(engine.textResolver).toHaveBeenCalledWith({ prompt: '¿Cómo te llamas?', fallback: 'Val' });
        expect(engine.state.flags).toMatchObject({ nombre: '007', nombre2: 'Ana Ruiz', x: 2 });
        expect(engine.state.coins).toBe(0);
        expect(renderer.typewriter.mock.calls[0][1]).toBe('Hola, 007: 2.');
        expect(engine.backlog.map(({ text }) => text)).toEqual(['007', 'Hola, 007: 2.']);
    });

    it('una partida guardada con la pregunta abierta vuelve a hacerla', async () => {
        const { renderer, audio, db } = createTestEngine();
        const save = vi.fn().mockResolvedValue(undefined);
        const engine = new Dramaturge(/** @type {any} */ (db), /** @type {any} */ (renderer), /** @type {any} */ (audio), new GameState(), /** @type {any} */ ({ save }));
        engine.textResolver = () => new Promise(() => {});
        await engine.loadScript(parser.parse(`set flag.a += 1\n${SCRIPT}`));
        void engine.next();
        await new Promise((resolve) => setTimeout(resolve, 5));
        engine.stopAllReadingModes(); // deja la partida lista para guardar
        const saved = GameState.fromJSON(JSON.parse(JSON.stringify(engine.state.toJSON())));
        expect(saved.flags).toEqual({ a: 1 });

        const next = createTestEngine();
        next.engine.textResolver = vi.fn().mockResolvedValue('Ana');
        next.engine.loadScript(parser.parse(`set flag.a += 1\n${SCRIPT}`));
        await next.engine.resumeFromState(saved);
        await next.engine.next();
        expect(next.engine.textResolver).toHaveBeenCalledOnce();
        expect(next.engine.state.flags).toMatchObject({ a: 1, nombre: 'Ana' }); // sin volver a sumar
    });

    it('la página conserva lo que se leyó aunque el dato cambie', async () => {
        const { engine, renderer } = createTestEngine();
        await runScript(engine, 'mode nvl\nset flag.x = 1\nnarrate "Van {flag.x}."\nset flag.x += 1\nnarrate "Van {flag.x}."');
        expect(renderer.typeOnPage.mock.calls.at(-1)[0].map(({ text }) => text)).toEqual(['Van 1.', 'Van 2.']);
    });
});

describe('música y sonidos', () => {
    const LOOPS = `
audio.bgm play[track_01] 0.4 fade 2s
audio.se loop[lluvia] 0.5 fade 1s
audio.se loop[reloj]
audio.se play[trueno]
audio.se stop[reloj] 0.5s
narrate "Llueve."
audio.bgm stop
audio.se stop 1s
narrate "Silencio."`.trim();

    it('pide cada cosa con su volumen y su fundido', async () => {
        const { engine, audio } = createTestEngine();
        await runScript(engine, LOOPS);
        expect(audio.playBGM).toHaveBeenCalledWith('track_01', 0.4, 2000);
        expect(audio.playLoop.mock.calls).toEqual([['lluvia', 0.5, 1000], ['reloj', 0.8, undefined]]);
        expect(audio.playSE).toHaveBeenCalledWith('trueno', 0.8, undefined);
        expect(audio.stopSE.mock.calls).toEqual([['reloj', 500], [undefined, 1000]]);
        expect(audio.stopBGM).toHaveBeenCalledWith(undefined);
        expect(engine.state.visualState.bgm).toBeNull();
        expect(engine.state.visualState.loops).toBeUndefined();
    });

    it('la partida guarda los bucles y al cargar vuelven a sonar; los sueltos no', async () => {
        const { engine } = createTestEngine();
        await runScript(engine, LOOPS.split('\n').slice(0, 6).join('\n'));
        const saved = GameState.fromJSON(JSON.parse(JSON.stringify(engine.state.toJSON())));
        expect(saved.visualState.loops).toEqual({ lluvia: 0.5 });

        const next = createTestEngine();
        next.engine.loadScript(parser.parse(LOOPS));
        await next.engine.resumeFromState(saved);
        expect(next.audio.playBGM).toHaveBeenCalledWith('track_01', 0.4);
        expect(next.audio.playLoop.mock.calls.map(([name, volume]) => [name, volume])).toEqual([['lluvia', 0.5]]);
        expect(next.audio.playSE).not.toHaveBeenCalled();
    });
});
