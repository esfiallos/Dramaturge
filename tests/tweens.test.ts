// tests/tweens.test.ts
//
// DRM-133 — Animaciones que no se pisan.

import { describe, it, expect } from 'vitest';
import { createTweener } from '../src/modules/tweens.ts';

/** Ticker y reloj falsos: cada `frame(ms)` avanza el tiempo y ejecuta los ticks. */
function fakeTicker() {
    let time = 0;
    const ticks = new Set<() => void>();
    return {
        ticker: { add: (fn: () => void) => ticks.add(fn), remove: (fn: () => void) => ticks.delete(fn) },
        now: () => time,
        frame(ms: number) { time += ms; [...ticks].forEach(fn => fn()); },
        get active() { return ticks.size; },
    };
}

describe('DRM-133 — createTweener', () => {

    it('anima de 0 a 1 en el tiempo pedido y se quita del ticker', async () => {
        const clock = fakeTicker();
        const { tween } = createTweener(clock.ticker, clock.now);
        const obj = { alpha: 0 };

        const done = tween(obj, 'alpha', 100, t => { obj.alpha = t; });
        clock.frame(50);
        expect(obj.alpha).toBe(0.5);
        clock.frame(50);
        await done;
        expect(obj.alpha).toBe(1);
        expect(clock.active).toBe(0);
    });

    it('una animación nueva del mismo canal cancela la anterior (sin pelearse)', async () => {
        const clock = fakeTicker();
        const { tween } = createTweener(clock.ticker, clock.now);
        const layer = { alpha: 1 };

        let firstSettled = false;
        const first = tween(layer, 'alpha', 280, t => { layer.alpha = 1 - 0.85 * t; });
        void first.then(() => { firstSettled = true; });
        clock.frame(100);

        const from = layer.alpha;
        const second = tween(layer, 'alpha', 200, t => { layer.alpha = from + (0.15 - from) * t; });
        await Promise.resolve();
        expect(firstSettled).toBe(true);   // quien esperaba la primera continúa
        expect(clock.active).toBe(1);      // solo una animación en el ticker

        clock.frame(200);
        await second;
        expect(layer.alpha).toBeCloseTo(0.15);
    });

    it('canales distintos del mismo objeto conviven (fade + movimiento)', () => {
        const clock = fakeTicker();
        const { tween } = createTweener(clock.ticker, clock.now);
        const sprite = { alpha: 0, y: 50 };

        void tween(sprite, 'alpha', 100, t => { sprite.alpha = t; });
        void tween(sprite, 'position', 100, t => { sprite.y = 50 - 50 * t; });
        expect(clock.active).toBe(2);
        clock.frame(100);
        expect(sprite).toEqual({ alpha: 1, y: 0 });
    });

    it('objetos distintos no se cancelan entre sí', () => {
        const clock = fakeTicker();
        const { tween } = createTweener(clock.ticker, clock.now);

        void tween({ alpha: 0 }, 'alpha', 100, () => {});
        void tween({ alpha: 0 }, 'alpha', 100, () => {});
        expect(clock.active).toBe(2);
    });

    it('duración 0 aplica el valor final al instante (modo skip)', async () => {
        const clock = fakeTicker();
        const { tween } = createTweener(clock.ticker, clock.now);
        const obj = { alpha: 0 };

        await tween(obj, 'alpha', 0, t => { obj.alpha = t; });
        expect(obj.alpha).toBe(1);
        expect(clock.active).toBe(0);
    });
});
