// src/ui/PuzzleFlow.ts
//
// Une las reglas (PuzzleSystem) con sus dos pantallas: el acertijo y la resolución.
// Las coloca justo encima de `game`, así la pausa y sus submenús quedan por delante.

import type { PointNames } from '../core/interface.ts';
import type { HostSprites, PuzzleSession, PuzzleView, Verdict } from '../modules/PuzzleSystem.ts';
import type { PuzzleAnswer, PuzzleData } from '../modules/puzzle/types.ts';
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
    /** Cómo llama la novela a los puntos. */
    points?: PointNames;
    /** Y a las monedas de pista. */
    coins?: PointNames;
}

export class PuzzleFlow implements PuzzleView {
    readonly #screens: ScreenManager;
    readonly #puzzle: PuzzleScreen;
    readonly #verdict: VerdictScreen;

    constructor(screens: ScreenManager, options: PuzzleFlowOptions) {
        this.#screens = screens;
        this.#puzzle  = new PuzzleScreen(options);
        this.#verdict = new VerdictScreen(options.points);
        screens.register(this.#puzzle, this.#verdict);
    }

    get active(): boolean {
        return this.#screens.has('puzzle') || this.#screens.has('verdict');
    }

    ask(puzzle: PuzzleData, session: PuzzleSession): Promise<PuzzleAnswer> {
        preloadSprites([session.host.pass, session.host.fail]);
        const answer = this.#puzzle.render(puzzle, session);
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
