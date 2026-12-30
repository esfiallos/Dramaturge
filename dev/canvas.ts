// dev/canvas.ts — vista previa: ejecuta el borrador con el motor y las piezas reales del juego.
// Entrada: localStorage['dan_script']. Salida: BroadcastChannel('dan-debug') hacia el editor y Depurar.

import '../src/extensions/index.ts';
import { createContent }    from '../src/core/content.ts';
import { Dramaturge }       from '../src/core/Engine.ts';
import { loadInterface }    from '../src/core/interface.ts';
import { KParser }          from '../src/core/parser/Parser.ts';
import { startAt }          from '../src/core/lang/startAt.ts';
import { SceneManager }     from '../src/core/SceneManager.ts';
import { GameState }        from '../src/core/State.ts';
import { AudioManager }     from '../src/modules/Audio.ts';
import { PuzzleSystem }     from '../src/modules/PuzzleSystem.ts';
import { Renderer }         from '../src/modules/Renderer.ts';
import { NOVEL }            from '../src/novel.ts';
import { PuzzleFlow }       from '../src/ui/PuzzleFlow.ts';
import { ScreenManager }    from '../src/ui/ScreenManager.ts';
import { applyInterface }   from '../src/ui/theme.ts';
import { TEXT_SIZES, loadTextSize, loadTextSpeed } from '../src/ui/preferences.ts';
import { ChoicePanel }      from '../src/ui/screens/game/ChoicePanel.ts';
import { DuelPanel }        from '../src/ui/screens/game/DuelPanel.ts';
import { createStageView }  from '../src/ui/screens/game/GameScreen.ts';

const channel = new BroadcastChannel('dan-debug');
const emit = (type: string, payload: object) => channel.postMessage({ type, payload, ts: Date.now() });

const messageEl = document.getElementById('preview-message')!;
function fail(cause: unknown): void {
    const error = cause as Error;
    console.error('[Vista previa]', error);
    messageEl.textContent = error.message ?? String(error);
    messageEl.hidden = false;
    emit('error', { message: messageEl.textContent });
}

document.documentElement.classList.toggle('embed', new URLSearchParams(location.search).has('embed'));
document.getElementById('btn-reset')!.addEventListener('click', () => location.reload());

const script = localStorage.getItem('dan_script') ?? '';
if (script.trim()) boot().catch(fail);
else fail(new Error('No hay guion que mostrar. Escribe una escena en el editor.'));

async function boot() {
    const ui = await loadInterface();
    applyInterface(ui);
    let running: Dramaturge | undefined;
    const game = document.createElement('section');
    const choices = new ChoicePanel();
    const duels = new DuelPanel();
    game.append(createStageView(() => { if (!choices.active && !duels.active) running?.next(); }, choices, duels));
    const screens = new ScreenManager(document.getElementById('stage')!);
    screens.register({ name: 'game', root: game });
    screens.replace('game');
    const puzzles = new PuzzleFlow(screens, { confirmGiveUp: async () => true, points: ui.points, coins: ui.coins });

    const renderer = new Renderer();
    const parser   = new KParser();
    const content  = createContent();
    const audio    = new AudioManager();
    const engine = running = new Dramaturge(content, renderer, audio, new GameState());

    const puzzleSystem = new PuzzleSystem(content, puzzles, NOVEL.puzzleHost, () => engine.state, undefined, (name, volume) => audio.playSE(name, volume));
    const sceneManager = new SceneManager(engine, parser);
    engine.puzzleResolver = (id) => puzzleSystem.open(id);
    engine.choiceResolver = (question) => choices.ask(question);
    engine.duelResolver   = (duel) => duels.play(duel);
    engine.textResolver   = (question) => choices.askText(question);
    engine.coinNames      = ui.coins;
    engine.sceneLoader    = (target, transition) => sceneManager.goto(target, transition);

    const emitScript = () => emit('parsed', { instructions: engine.instructions });
    const emitStep = () => emit('step', {
        index:       engine.currentIndex,
        total:       engine.instructions.length,
        instruction: engine.instructions[engine.currentIndex - 1] ?? null,
        flags:       { ...engine.state.flags },
        inventory:   [...engine.state.inventory],
        score:       engine.state.score,
        coins:       engine.state.coins,
        isBlocked:   engine.isBlocked,
    });

    // Se envuelven los métodos públicos para informar de cada paso.
    const loadScript = engine.loadScript.bind(engine);
    engine.loadScript = async (instructions) => { await loadScript(instructions); emitScript(); };
    const next = engine.next.bind(engine);
    engine.next = async () => {
        try { await next(); } catch (error) { fail(error); }
        emitStep();
    };

    // Depurar puede abrirse después: pide el estado y se le reenvía.
    channel.addEventListener('message', ({ data }) => {
        if (data.type === 'hello') { emitScript(); emitStep(); }
    });

    document.addEventListener('keydown', (event) => {
        if (choices.onKey(event) || choices.active || duels.onKey(event) || duels.active) return;
        if (event.code === 'ArrowLeft' && !puzzles.active) return void engine.lookBack();
        if (puzzles.active || (event.code !== 'Space' && event.code !== 'Enter')) return;
        if ((event.target as Element).closest('input, button, a')) return;
        event.preventDefault();
        engine.next();
    });

    renderer.setTextSpeed(loadTextSpeed());
    renderer.setTextScale(TEXT_SIZES[loadTextSize()]);
    await renderer.init();
    // «Probar desde aquí»: se monta la escena al instante y se sigue por esa línea.
    const full = parser.parse(script);
    const from = Number(new URLSearchParams(location.search).get('from'));
    const start = from > 0 ? startAt(parser.outline(script), from - 1) : { prologue: '', line: 0 };
    if (start.prologue) {
        engine.skipMode = true;
        await engine.loadScript(parser.parse(start.prologue));
        await engine.next();
        engine.skipMode = false;
    }
    await engine.loadScript(full);
    engine.currentIndex = Math.max(full.findIndex(({ line }) => line >= start.line), 0);
    await engine.next();
}
