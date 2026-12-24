// src/modules/tweens.ts
//
// DRM-133 — Animaciones que no se pisan.
//
// Cada objeto tiene, por canal, una sola animación activa: empezar otra
// cancela la anterior, que continúa desde el valor actual. Además se pueden
// completar todas a la vez (un clic del jugador) o cancelarlas (salir de la escena).

/** La parte del ticker de PixiJS que se usa. */
export interface TickerLike {
    add(fn: () => void): unknown;
    remove(fn: () => void): unknown;
}

/** Qué propiedad anima un tween: una animación activa por objeto y canal. */
export type TweenChannel =
    | 'alpha' | 'position' | 'scale' | 'rotation' | 'shade' | 'flip' | 'pose' | 'entrance' | 'shake' | 'time';

interface ActiveTween {
    /** Salta al estado final y termina. */
    finish: () => void;
    /** Se detiene donde está y termina. */
    stop: () => void;
}

export interface TweenerOptions {
    /**
     * Tiempo máximo que avanza una animación en un fotograma. Tras un tirón,
     * la animación continúa donde iba en lugar de saltar al final.
     */
    maxFrameMs?: number;
}

export function createTweener(
    ticker: TickerLike,
    now: () => number = () => performance.now(),
    { maxFrameMs = Infinity }: TweenerOptions = {},
) {
    const active = new Map<object, Map<TweenChannel, ActiveTween>>();

    /**
     * Detiene la animación de un canal, o todas las del objeto si no se indica.
     * El valor queda donde estaba y la promesa se resuelve (quien la esperaba continúa).
     */
    function cancel(target: object, channel?: TweenChannel): void {
        const channels = active.get(target);
        if (!channels) return;
        if (channel) channels.get(channel)?.stop();
        else for (const tween of [...channels.values()]) tween.stop();
    }

    function forEachActive(action: (tween: ActiveTween) => void): void {
        for (const tween of [...active.values()].flatMap((channels) => [...channels.values()])) action(tween);
    }

    /**
     * Anima `target` en `channel` durante `ms`. `step(t)` recibe el progreso
     * lineal 0–1 (la curva de easing la aplica quien llama). Cancela la
     * animación anterior del mismo objeto y canal.
     */
    function tween(target: object, channel: TweenChannel, ms: number, step: (t: number) => void): Promise<void> {
        cancel(target, channel);

        if (!(ms > 0)) {
            step(1);
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            let last    = now();
            let elapsed = 0;

            const tick = () => {
                const time = now();
                elapsed += Math.min(time - last, maxFrameMs);
                last = time;
                if (elapsed >= ms) entry.finish();
                else step(elapsed / ms);
            };
            const entry: ActiveTween = {
                stop: () => {
                    ticker.remove(tick);
                    const channels = active.get(target);
                    if (channels?.get(channel) === entry) {
                        channels.delete(channel);
                        if (channels.size === 0) active.delete(target);
                    }
                    resolve();
                },
                finish: () => {
                    step(1);
                    entry.stop();
                },
            };

            const channels = active.get(target) ?? new Map<TweenChannel, ActiveTween>();
            channels.set(channel, entry);
            active.set(target, channels);
            ticker.add(tick);
        });
    }

    return {
        tween,
        cancel,
        /** Lleva todas las animaciones a su estado final. */
        finishAll: () => forEachActive((entry) => entry.finish()),
        /** Detiene todas las animaciones donde estén. */
        cancelAll: () => forEachActive((entry) => entry.stop()),
    };
}

export type Tweener = ReturnType<typeof createTweener>;
