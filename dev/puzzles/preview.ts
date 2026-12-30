// dev/puzzles/preview.ts — juega el acertijo que se está diseñando, con las pantallas del juego.
// Entrada: postMessage({ puzzle, waiting }) desde dev/puzzles.ts. Al terminar vuelve a empezar.

import '../../src/extensions/index.ts';
import { createContent } from '../../src/core/content.ts';
import { GameState } from '../../src/core/State.ts';
import { PuzzleSystem } from '../../src/modules/PuzzleSystem.ts';
import { MAX_HINTS, type PuzzleData } from '../../src/modules/puzzle/types.ts';
import { NOVEL } from '../../src/novel.ts';
import { loadInterface } from '../../src/core/interface.ts';
import { applyInterface } from '../../src/ui/theme.ts';
import { PuzzleFlow } from '../../src/ui/PuzzleFlow.ts';
import { ScreenManager } from '../../src/ui/ScreenManager.ts';

const ui = await loadInterface();
applyInterface(ui);

const message = document.getElementById('preview-message')!;
const screens = new ScreenManager(document.getElementById('stage')!);
screens.register({ name: 'game', root: document.createElement('section') });
screens.replace('game');
const flow = new PuzzleFlow(screens, { confirmGiveUp: async () => true, points: ui.points, coins: ui.coins });

let state = new GameState();
let puzzle: PuzzleData;
let version = 0;
const system = new PuzzleSystem(createContent(), flow, NOVEL.puzzleHost, () => state, async () => puzzle);

async function play() {
    const current = ++version;
    system.cancel();
    while (current === version) {
        state = new GameState({
            coins: (puzzle.hintCoins ?? 0) * MAX_HINTS,
            // Objetos de relleno para que elegir el correcto no sea la única opción.
            inventory: puzzle.answer.type === 'item' ? [...new Set(['carta_antigua', ...(puzzle.answer.replies ?? []).map(({ item }) => item), puzzle.answer.item, 'farol'].filter(Boolean))] : [],
        });
        await system.open(puzzle.id);
    }
}

addEventListener('message', ({ data, origin }) => {
    if (origin !== location.origin || !data?.puzzle) return;
    message.hidden = !data.waiting;
    message.textContent = data.waiting ?? '';
    if (data.waiting) {
        version++;
        system.cancel();
        return;
    }
    puzzle = data.puzzle;
    // Mientras se escribe en la ficha, la vista previa no debe quitarle el foco.
    void play();
});
parent.postMessage('puzzle-preview-ready', location.origin);
