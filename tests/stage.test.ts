// tests/stage.test.ts — director de animaciones, cámara y entradas.

import { describe, expect, it, vi } from 'vitest';
import { ambientView, farCamera, MOTIONS } from '../src/modules/stage/ambient.ts';
import { cameraView, CAMERA_HOME } from '../src/modules/stage/camera.ts';
import { Director } from '../src/modules/stage/Director.ts';
import { focusOf, offstageLook, paperFacing } from '../src/modules/stage/effects.ts';
import { heartbeat, moodLook, sparkAt } from '../src/modules/stage/moods.ts';
import { pageFold } from '../src/modules/stage/paper.ts';
import { blotAt, splatLayout } from '../src/modules/stage/splats.ts';
import { dissolveEdge, orbAt } from '../src/modules/stage/veils.ts';
import { colorParts, lookGoal } from '../src/modules/stage/looks.ts';
import { positionToX } from '../src/core/stagePosition.ts';

// Aquí solo se prueban cálculos. Pixi no arranca sin navegador (en Node 20 falta hasta `navigator`).
vi.mock('pixi.js', () => ({}));

function setup() {
    let time = 0;
    const ticks = new Set<() => void>();
    const director = new Director(
        { add: (fn) => ticks.add(fn), remove: (fn) => ticks.delete(fn) }, () => time);
    /** Avanza el reloj a 60 fps, dejando correr las promesas entre fotogramas. */
    const run = async (ms: number) => {
        for (let left = ms; left > 0; left -= 16) {
            time += Math.min(left, 16);
            [...ticks].forEach((fn) => fn());
            await Promise.resolve();
        }
    };
    return { director, run, freeze: (ms: number) => { time += ms; [...ticks].forEach((fn) => fn()); }, active: () => ticks.size };
}

const noop = () => {};

describe('Director', () => {
    it('una acción esperada no empieza hasta que termina la anterior', async () => {
        const { director, run } = setup();
        const obj = { a: 0, b: 0 };
        void (async () => {
            await director.to(obj, 'alpha', { a: 1 }, 160, 'linear', noop);
            await director.to(obj, 'position', { b: 1 }, 160, 'linear', noop);
        })();
        await run(80);
        expect(obj.a).toBeCloseTo(0.5);
        expect(obj.b).toBe(0);
        await run(96);
        expect(obj.a).toBe(1);
        await run(200);
        expect(obj.b).toBe(1);
    });

    it('finishAll lleva todo a su final, pausas incluidas, y deja continuar', async () => {
        const { director, run, active } = setup();
        const obj = { x: 0 };
        const both = Promise.all([director.to(obj, 'position', { x: 5 }, 1000, 'ease-in-out', noop), director.wait(9000)]);
        await run(48);
        director.finishAll();
        await both;
        expect(obj.x).toBe(5);
        expect(active()).toBe(0);
    });

    it('finishAll no toca lo que empieza después', async () => {
        const { director, run } = setup();
        const obj = { a: 0, b: 0 };
        void director.to(obj, 'alpha', { a: 1 }, 500, 'linear', noop)
            .then(() => director.to(obj, 'position', { b: 1 }, 500, 'linear', noop));
        await run(16);
        director.finishAll();
        await Promise.resolve();
        await run(32);
        expect(obj.a).toBe(1);
        expect(obj.b).toBeGreaterThan(0);
        expect(obj.b).toBeLessThan(0.2);
    });

    it('cancelAll detiene sin saltar al final y libera a quien esperaba', async () => {
        const { director, run, active } = setup();
        const obj = { x: 0 };
        const done = director.to(obj, 'position', { x: 1 }, 1000, 'linear', noop);
        await run(160);
        director.cancelAll();
        await done;
        expect(obj.x).toBeLessThan(0.3);
        expect(active()).toBe(0);
    });

    it('un tirón largo no se come la animación', () => {
        const { director, freeze } = setup();
        const obj = { x: 0 };
        void director.to(obj, 'position', { x: 1 }, 1000, 'linear', noop);
        freeze(5000);
        expect(obj.x).toBeCloseTo(0.1);
    });
});

describe('Movimiento sin final', () => {
    it('un clic no lo toca; salir de la escena lo detiene', async () => {
        const { director, run, active } = setup();
        let seconds = 0;
        director.loop((elapsed) => { seconds += elapsed; });
        await run(160);
        director.finishAll();
        await run(160);
        expect(seconds).toBeCloseTo(0.32);
        director.cancelAll();
        expect(active()).toBe(0);
    });

    it.each([[1600, 900], [390, 844], [1000, 1000]])('el fondo nunca enseña sus bordes en %i×%i', (W, H) => {
        let overflow = -Infinity; // lo que la esquina más salida pasa del borde del fondo
        for (const motion of MOTIONS) for (const amount of [0, 0.3, 1]) for (let second = 0; second < 1400; second += 0.7) {
            const { scale, rotation, x, y } = ambientView(motion, second, amount, W, H);
            for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                // La esquina de la pantalla, vista desde el fondo.
                const dx = sx * W / 2 - x * W, dy = sy * H / 2 - y * H;
                const cos = Math.cos(-rotation), sin = Math.sin(-rotation);
                overflow = Math.max(overflow,
                    Math.abs(dx * cos - dy * sin) / scale - W / 2, Math.abs(dx * sin + dy * cos) / scale - H / 2);
            }
        }
        expect(overflow).toBeLessThanOrEqual(0.01);
    });

    it('quieto no cambia nada', () => {
        for (const motion of MOTIONS) expect(ambientView(motion, 12, 0, 1600, 900)).toMatchObject({ scale: 1 });
    });
});

describe('Esferas de luz', () => {
    const orb = { x: 0, y: -0.5, size: 0.05, rise: 0.2, sway: 0.05, phase: 0 };
    it('nacen donde pasa el borde y se han apagado al terminar', () => {
        for (const y of [0, -0.5, -1]) {
            const alphas = Array.from({ length: 101 }, (_, i) => orbAt({ ...orb, y }, i / 100).alpha);
            expect(alphas[0]).toBe(0);
            expect(alphas[100]).toBe(0);
            const born = alphas.findIndex((alpha) => alpha > 0) / 100;
            expect(dissolveEdge(born)).toBeCloseTo(y, 1);
        }
    });
    it('el borde recorre al personaje entero', () => {
        expect(dissolveEdge(0)).toBeGreaterThan(0);
        expect(dissolveEdge(1)).toBeLessThan(-1);
    });
});

describe('Cámara', () => {
    const W = 1600, H = 900;

    /** ¿Alguna esquina de la pantalla ve fuera del escenario? */
    function showsEdge(camera: typeof CAMERA_HOME): boolean {
        const { scale, rotation, pivotX, pivotY } = cameraView(camera, W, H);
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([sx, sy]) => {
            const dx = sx * W / 2 / scale, dy = sy * H / 2 / scale;
            const x = pivotX + dx * Math.cos(-rotation) - dy * Math.sin(-rotation);
            const y = pivotY + dx * Math.sin(-rotation) + dy * Math.cos(-rotation);
            return x < -0.01 || x > W + 0.01 || y < -0.01 || y > H + 0.01;
        });
    }

    it('en reposo muestra el escenario tal cual', () => {
        expect(cameraView(CAMERA_HOME, W, H)).toEqual({ scale: 1, rotation: 0, pivotX: W / 2, pivotY: H / 2 });
    });

    it.each([
        { zoom: 1, x: 0, y: 0, roll: 0 },
        { zoom: 1, x: 0.5, y: 0.5, roll: 8 },
        { zoom: 1.4, x: 1, y: 0, roll: -12 },
        { zoom: 3, x: 0, y: 1, roll: 45 },
        { zoom: 0.4, x: 0.5, y: 0.5, roll: 0 },
    ])('no enseña los bordes: %o', (camera) => {
        expect(showsEdge(camera)).toBe(false);
    });
});

describe('Profundidad', () => {
    it('el fondo acompaña menos que los personajes', () => {
        const far = farCamera({ zoom: 2, x: 0.8, y: 0.5, roll: 5 });
        expect(far.zoom).toBeCloseTo(1.6);
        expect(far.x).toBeCloseTo(0.68);
        expect(far.roll).toBe(5);
        expect(farCamera(CAMERA_HOME)).toEqual(CAMERA_HOME);
    });
});

describe('Entradas y posiciones', () => {
    it('slide saca al personaje de la pantalla por el lado pedido', () => {
        const width = 0.3;
        const left = offstageLook('slide', 'left', 0.8, width, 0.8)!;
        const right = offstageLook('slide', 'right', 0.2, width, 0.8)!;
        expect(0.8 + left.dx + width / 2).toBeLessThan(0);
        expect(0.2 + right.dx - width / 2).toBeGreaterThan(1);
    });

    it('slide sin lado usa el más cercano', () => {
        expect(offstageLook('slide', undefined, 0.2, 0.3, 0.8)!.dx).toBeLessThan(0);
        expect(offstageLook('slide', undefined, 0.8, 0.3, 0.8)!.dx).toBeGreaterThan(0);
    });

    it('un recorte de papel entra de canto y acaba de frente; en espejo, igual', () => {
        const { turn } = offstageLook('paper', undefined, 0.5, 0.3, 0.8)!;
        for (const flip of [1, -1]) {
            expect(paperFacing(flip, turn)).toBeCloseTo(0);
            expect(paperFacing(flip, 0)).toBe(flip);
        }
    });

    it('un efecto desconocido es un corte', () => {
        expect(offstageLook('none', undefined, 0.5, 0.3, 0.8)).toBeNull();
    });

    it('positionToX entiende sitios y fracciones', () => {
        expect(['left', 'center', 'right', '0.35', '7', 'nada'].map((p) => positionToX(p)))
            .toEqual([0.2, 0.5, 0.8, 0.35, 1, 0.5]);
    });
});

describe('Quién habla', () => {
    const both = new Set(['valeria', 'miki']);

    it('destaca a quien habla y atenúa a los demás', () => {
        expect(focusOf('valeria', 'valeria', both)).toBe(1);
        expect(focusOf('miki', 'valeria', both)).toBe(-1);
    });

    it('no destaca a nadie si está solo, si habla alguien ausente o en la narración', () => {
        expect(focusOf('valeria', 'valeria', new Set(['valeria']))).toBe(0);
        expect(focusOf('valeria', 'detective', both)).toBe(0);
        expect(focusOf('valeria', null, both)).toBe(0);
    });
});

describe('Pasar la página', () => {
    it('empieza sin descubrir nada y termina con la hoja fuera de la pantalla', () => {
        // El doblez va inclinado: en las esquinas se adelanta hasta medio alto de pantalla.
        const corner = Math.tan(pageFold(0).tilt) * 0.5 * (9 / 16);
        expect(pageFold(0).x - corner).toBeGreaterThan(1);
        expect(pageFold(1).x + 0.16).toBeLessThan(0);
        expect(pageFold(1).tilt).toBe(0);
    });
});

describe('Manchas', () => {
    const random = () => 0.5;
    const KINDS = ['ink', 'blood', 'mud', 'rain', 'petals'] as const;

    it('más cantidad, más salpicaduras', () => {
        for (const kind of KINDS) {
            expect(splatLayout(kind, 1, random).length).toBeGreaterThan(splatLayout(kind, 0, random).length);
            expect(splatLayout(kind, 0, random).length).toBeGreaterThan(0);
            expect(splatLayout(kind, 7, random)).toHaveLength(splatLayout(kind, 1, random).length);
        }
    });

    it('llega, escurre y se va', () => {
        const blot = { x: 0, y: 0, size: 50, angle: 0, delay: 200, drip: 100, slide: 10 };
        expect(blotAt(blot, 100, 5000).scale).toBe(0);
        const [early, late] = [blotAt(blot, 700, 5000), blotAt(blot, 3000, 5000)];
        expect(early).toMatchObject({ scale: 1, alpha: 1 });
        expect(late.drip).toBeGreaterThan(early.drip);
        expect(blotAt(blot, 4900, 5000).alpha).toBeLessThan(0.1);
        expect(blotAt(blot, 5000, 5000).alpha).toBe(0);
    });
});

describe('Emociones', () => {
    const none = { joy: 0, sadness: 0, anxiety: 0 };

    it('en calma no cambia nada', () => {
        expect(moodLook(none, 3.3)).toMatchObject({ saturate: 1, brightness: 1, contrast: 1, zoom: 1, pace: 1 });
        for (const key of ['glow', 'gloom', 'pulse', 'x', 'y', 'split'] as const) expect(moodLook(none, 3.3)[key]).toBeCloseTo(0);
    });

    it('la felicidad aviva los colores; la tristeza los apaga y frena el fondo', () => {
        expect(moodLook({ ...none, joy: 1 }, 1).saturate).toBeGreaterThan(1);
        expect(moodLook({ ...none, sadness: 1 }, 1).saturate).toBeLessThan(0.5);
        expect(moodLook({ ...none, sadness: 1 }, 1).pace).toBeLessThan(1);
    });

    it('la ansiedad tiembla sin enseñar el borde del fondo', () => {
        for (let seconds = 0; seconds < 20; seconds += 0.05) {
            const { x, y, zoom } = moodLook({ ...none, anxiety: 1 }, seconds);
            expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.03);
            expect(zoom).toBeGreaterThanOrEqual(1);
            expect(heartbeat(seconds)).toBeLessThanOrEqual(1);
        }
    });

    it('los destellos nacen y mueren apagados', () => {
        for (let seconds = 0; seconds < 30; seconds += 0.1) {
            const { y, alpha } = sparkAt(4, seconds);
            if (y > 104 || y < 11) expect(alpha).toBeLessThan(0.1);
        }
    });
});

describe('filtros', () => {
    it('cada uno deja los demás a cero, y quitarlo no cambia el color del tinte', () => {
        expect(lookGoal({ kind: 'sepia' })).toEqual({ desaturate: 0, sepia: 1, tint: 0, glitch: 0 });
        expect(lookGoal({ kind: 'tint', color: '#ff0000' })).toMatchObject({ tint: 1, r: 1, g: 0, b: 0 });
        expect(lookGoal(null)).toEqual({ desaturate: 0, sepia: 0, tint: 0, glitch: 0 });
    });
    it('entiende los colores cortos', () => {
        expect(colorParts('#f80')).toEqual(colorParts('#ff8800'));
    });
});
