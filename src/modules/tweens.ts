// src/modules/tweens.ts
//
// DRM-133 — Animaciones que no se pisan.
//
// Antes, cada fade o tween añadía su propia función al ticker de PixiJS sin
// cancelar las anteriores. Si se avanzaba rápido, varias animaciones movían
// el mismo valor (p. ej. la opacidad de la capa de sprites) a la vez y
// producían parpadeos. Ahora cada objeto tiene, por canal, una sola
// animación activa: empezar otra cancela la anterior, que continúa desde
// el valor actual.

/** La parte del ticker de PixiJS que se usa. */
export interface TickerLike {
    add(fn: () => void): unknown;
    remove(fn: () => void): unknown;
}

/** Qué propiedad anima un tween: una animación activa por objeto y canal. */
export type TweenChannel = 'alpha' | 'position';

interface ActiveTween {
    tick: () => void;
    settle: () => void;
}

export function createTweener(ticker: TickerLike, now: () => number = () => performance.now()) {
    const active = new WeakMap<object, Map<TweenChannel, ActiveTween>>();

    function channelsOf(target: object): Map<TweenChannel, ActiveTween> {
        let channels = active.get(target);
        if (!channels) {
            channels = new Map();
            active.set(target, channels);
        }
        return channels;
    }

    /**
     * Detiene la animación de un canal. El valor queda donde estaba y la
     * promesa de esa animación se resuelve (quien la esperaba continúa).
     */
    function cancel(target: object, channel: TweenChannel): void {
        const channels = active.get(target);
        const current  = channels?.get(channel);
        if (!current) return;
        ticker.remove(current.tick);
        channels!.delete(channel);
        current.settle();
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
            const start = now();
            const entry: ActiveTween = {
                settle: resolve,
                tick: () => {
                    const t = Math.min((now() - start) / ms, 1);
                    step(t);
                    if (t >= 1) {
                        ticker.remove(entry.tick);
                        if (channelsOf(target).get(channel) === entry) channelsOf(target).delete(channel);
                        resolve();
                    }
                },
            };
            channelsOf(target).set(channel, entry);
            ticker.add(entry.tick);
        });
    }

    return { tween, cancel };
}

export type Tweener = ReturnType<typeof createTweener>;
