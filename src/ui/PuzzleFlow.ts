// src/ui/PuzzleFlow.ts
//
// Une las reglas (PuzzleSystem) con sus dos pantallas: el acertijo y la resolución.
// Las coloca justo encima de `game`, así la pausa y sus submenús quedan por delante.

import type { PuzzleData } from '../core/database/db.ts';
import type { HostSprites, PuzzleAnswer, PuzzleView, Verdict } from '../modules/PuzzleSystem.ts';
import { preloadSprites } from './hostSprite.ts';
import type { ScreenManager } from './ScreenManager.ts';
import { PuzzleScreen } from './screens/puzzle/PuzzleScreen.ts';
import { VerdictScreen } from './screens/verdict/VerdictScreen.ts';

/** Fundido entre pantallas (`.screen` en base.css). */
const SCREEN_FADE_MS = 260;

export interface PuzzleFlowOptions {
    /** Sin definir, no hay botón de pausa (vista previa de /dev). */
    onPause?: () => void;
    confirmGiveUp(): Promise<boolean>;
}

export class PuzzleFlow implements PuzzleView {
    readonly #screens: ScreenManager;
    readonly #puzzle: PuzzleScreen;
    readonly #verdict: VerdictScreen;

    constructor(screens: ScreenManager, options: PuzzleFlowOptions) {
        this.#screens = screens;
        this.#puzzle  = new PuzzleScreen(options);
        this.#verdict = new VerdictScreen();
        screens.register(this.#puzzle, this.#verdict);
    }

    get active(): boolean {
        return this.#screens.has('puzzle') || this.#screens.has('verdict');
    }

    ask(puzzle: PuzzleData, inventory: string[], host: HostSprites): Promise<PuzzleAnswer> {
        preloadSprites([host.pass, host.fail]);
        const answer = this.#puzzle.render(puzzle, inventory, host.thinking);
        this.#screens.insert('puzzle', 'game');
        this.#screens.remove('verdict');
        if (this.#screens.current === 'puzzle') this.#puzzle.focusAnswer();
        return answer;
    }

    showVerdict(verdict: Verdict, host: HostSprites): Promise<boolean> {
        const retry = this.#verdict.play(verdict, host);
        this.#screens.insert('verdict', 'puzzle');
        return retry;
    }

    async close(): Promise<void> {
        this.#screens.remove('verdict', 'puzzle');
        await new Promise((resolve) => setTimeout(resolve, SCREEN_FADE_MS));
    }

    cancel(): void {
        this.#verdict.stop();
        this.#screens.remove('verdict', 'puzzle');
    }
}
