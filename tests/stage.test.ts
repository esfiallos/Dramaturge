// tests/stage.test.ts — director de animaciones, cámara y entradas.

import { describe, expect, it } from 'vitest';
import { cameraView, CAMERA_HOME } from '../src/modules/stage/camera.ts';
import { Director } from '../src/modules/stage/Director.ts';
import { offstageLook } from '../src/modules/stage/effects.ts';
import { positionToX } from '../src/core/stagePosition.ts';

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

    it('un efecto desconocido es un corte', () => {
        expect(offstageLook('none', undefined, 0.5, 0.3, 0.8)).toBeNull();
    });

    it('positionToX entiende sitios y fracciones', () => {
        expect(['left', 'center', 'right', '0.35', '7', 'nada'].map((p) => positionToX(p)))
            .toEqual([0.2, 0.5, 0.8, 0.35, 1, 0.5]);
    });
});
