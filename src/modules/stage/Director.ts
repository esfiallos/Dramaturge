// src/modules/stage/Director.ts
//
// Todas las animaciones de la escena pasan por aquí: Pixi, cuadro de texto,
// fundidos y pausas. Por eso un clic puede completarlas todas y salir de la
// escena puede detenerlas todas, sin que ninguna se quede a medias.

import { createTweener, type TickerLike, type TweenChannel, type Tweener } from '../tweens.ts';
import { applyEase, MAX_FRAME_MS, type Ease } from './presets.ts';

export class Director {
    readonly #tweener: Tweener;

    constructor(ticker: TickerLike, now?: () => number) {
        this.#tweener = createTweener(ticker, now, { maxFrameMs: MAX_FRAME_MS });
    }

    /** Anima `target` llamando a `step` con el progreso 0–1, ya con la curva aplicada. */
    play(target: object, channel: TweenChannel, ms: number, ease: Ease, step: (t: number) => void): Promise<void> {
        return this.#tweener.tween(target, channel, ms, (t) => step(applyEase(t, ease)));
    }

    /**
     * Lleva propiedades numéricas de su valor actual al indicado.
     * `apply` traslada el cambio a la pantalla en cada paso.
     */
    to<T extends object>(
        target: T, channel: TweenChannel, goal: Partial<Record<keyof T, number>>,
        ms: number, ease: Ease, apply: () => void,
    ): Promise<void> {
        const values = target as Record<string, number>;
        const tracks = Object.entries(goal as Record<string, number>)
            .filter(([, end]) => end !== undefined)
            .map(([key, end]) => ({ key, start: values[key], end }));
        return this.play(target, channel, ms, ease, (t) => {
            for (const { key, start, end } of tracks) values[key] = t === 1 ? end : start + (end - start) * t;
            apply();
        });
    }

    /** Pausa. Se puede completar como cualquier animación. */
    wait(ms: number): Promise<void> {
        return this.#tweener.tween({}, 'time', ms, () => {});
    }

    /** Detiene lo que esté animando a un objeto (antes de destruirlo). */
    release(target: object): void {
        this.#tweener.cancel(target);
    }

    /** Lleva todo a su estado final. */
    finishAll(): void {
        this.#tweener.finishAll();
    }

    /** Detiene todo donde esté; las esperas pendientes continúan. */
    cancelAll(): void {
        this.#tweener.cancelAll();
    }
}
