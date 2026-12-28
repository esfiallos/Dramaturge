// src/modules/stage/veils.ts — entradas y salidas que descubren al personaje por partes:
// deshacerse en esferas de luz (`orbs`) y algo que cruza la pantalla y lo tapa (`sweep`).

import { Container, Sprite, Texture } from 'pixi.js';
import type { Side } from './effects.ts';
import { silhouette } from './headroom.ts';

/** Un efecto en marcha sobre un personaje. */
export interface Veil {
    /** `t`: progreso de 0 a 1 de la entrada o de la salida. */
    step(t: number): void;
    /** Retira lo que añadió. Se puede llamar más de una vez. */
    end(): void;
}

/** Imagen dibujada una sola vez, al usarse. */
export function drawn(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): () => Texture {
    let texture: Texture | undefined;
    return () => {
        if (!texture) {
            const canvas = Object.assign(document.createElement('canvas'), { width, height });
            draw(canvas.getContext('2d')!);
            texture = Texture.from(canvas);
        }
        return texture;
    };
}

// ─── Esferas ──────────────────────────────────────────────────────────────────

export interface Orb {
    /** Dónde nace, con el alto del personaje como unidad: x desde su centro, y negativa hacia arriba. */
    x: number;
    y: number;
    size: number;
    rise: number;
    sway: number;
    phase: number;
}

const ORB_COUNT = 120;
const ORB_COLORS = [0xffffff, 0xfff1c9, 0xffdc93, 0xcfe0ff];
/** Parte del tiempo que tarda el borde en recorrer al personaje; el resto, en apagarse la última esfera. */
const DISSOLVE = 0.7;
/** Medio ancho del borde difuminado. */
const EDGE = 0.1;

/** Altura del borde: por debajo, el personaje ya es luz. `gone`: 0 entero, 1 deshecho. */
export const dissolveEdge = (gone: number) => EDGE - (1 + 2 * EDGE) * Math.min(gone / DISSOLVE, 1);

/** Dónde está una esfera y cuánto brilla. Nace cuando el borde pasa por ella. */
export function orbAt(orb: Orb, gone: number): { x: number; y: number; size: number; alpha: number } {
    const born = DISSOLVE * (EDGE - orb.y) / (1 + 2 * EDGE);
    const life = (gone - born) / (1 - DISSOLVE);
    if (life <= 0 || life >= 1) return { x: orb.x, y: orb.y, size: 0, alpha: 0 };
    return {
        x: orb.x + orb.sway * Math.sin(life * 4 + orb.phase) * life,
        y: orb.y - orb.rise * life,
        size: orb.size * (1 - 0.6 * life),
        alpha: Math.min(life / 0.15, 1) * (1 - life),
    };
}

const orbTexture = drawn(64, 64, (context) => {
    const light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, alpha] of [[0, 1], [0.28, 0.95], [0.4, 0.4], [1, 0]]) light.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
    context.fillStyle = light;
    context.fillRect(0, 0, 64, 64);
});

// Las máscaras van en blanco (se ve) y negro (no se ve), sin transparencia.
const MASK_SPAN = 4;
const dissolveMask = drawn(4, 512, (context) => {
    const half = EDGE / MASK_SPAN;
    const edge = context.createLinearGradient(0, 0, 0, 512);
    edge.addColorStop(0.5 - half, '#fff');
    edge.addColorStop(0.5 + half, '#000');
    context.fillStyle = edge;
    context.fillRect(0, 0, 4, 512);
});

/**
 * @param view contenedor del personaje, con su alto como unidad y los pies en y = 0
 * @param body lo que se descubre, dentro de `view`
 */
export function orbs(view: Container, body: Container, texture: Texture, entering: boolean): Veil {
    const points = silhouette(texture);
    const mask = new Sprite(dissolveMask());
    mask.anchor.set(0.5);
    mask.scale.set(MASK_SPAN * 2 / 4, MASK_SPAN / 512);
    const lights = new Container();
    const list = Array.from({ length: ORB_COUNT }, () => {
        const orb: Orb = {
            ...points[Math.floor(Math.random() * points.length)],
            size: 0.018 + Math.random() ** 2 * 0.05, rise: 0.12 + Math.random() * 0.25,
            sway: 0.02 + Math.random() * 0.05, phase: Math.random() * 6,
        };
        const sprite = new Sprite({ texture: orbTexture(), anchor: 0.5, blendMode: 'add' });
        sprite.tint = ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)];
        lights.addChild(sprite);
        return { orb, sprite };
    });
    view.addChild(mask, lights);
    body.mask = mask;

    let ended = false;
    return {
        step(t) {
            if (ended) return;
            // Entrar es salir al revés: las esferas bajan y forman al personaje.
            const gone = entering ? 1 - t : t;
            mask.y = dissolveEdge(gone);
            for (const { orb, sprite } of list) {
                const { x, y, size, alpha } = orbAt(orb, gone);
                sprite.position.set(x, y);
                sprite.scale.set(size / 64);
                sprite.alpha = alpha;
            }
        },
        end() {
            if (ended) return;
            ended = true;
            if (!body.destroyed) body.mask = null;
            mask.destroy();
            lights.destroy({ children: true });
        },
    };
}

// ─── Barrido ──────────────────────────────────────────────────────────────────

/** Ancho de la pincelada respecto al alto de la pantalla. */
const BRUSH_WIDTH = 1.1;
const BRUSH_COLOR = '23 16 34';

/** Pincelada: bordes deshilachados y un centro opaco que esconde el corte. */
const brush = drawn(512, 160, (context) => {
    for (let row = 0; row < 160; row++) {
        const fray = (seed: number) => (Math.sin(row * 0.13 + seed) + Math.sin(row * 0.47 + seed * 2) + Math.sin(row * 1.9 + seed * 5)) / 6 + 0.5;
        const left = fray(1) * 130;
        const right = 512 - fray(4) * 130;
        const stroke = context.createLinearGradient(left, 0, right, 0);
        const soft = 60 / (right - left);
        for (const [at, alpha] of [[0, 0], [soft, 1], [1 - soft, 1], [1, 0]]) stroke.addColorStop(at, `rgb(${BRUSH_COLOR} / ${alpha})`);
        context.fillStyle = stroke;
        context.fillRect(0, row, 512, 1);
    }
});

const sweepMask = drawn(512, 4, (context) => {
    const edge = context.createLinearGradient(0, 0, 512, 0);
    edge.addColorStop(0.495, '#fff');
    edge.addColorStop(0.505, '#000');
    context.fillStyle = edge;
    context.fillRect(0, 0, 512, 4);
});

/**
 * @param front capa por delante de los personajes, en píxeles del escenario
 * @param from  lado por el que llega la pincelada
 */
export function sweep(front: Container, body: Container, from: Side, entering: boolean, screen: { width: number; height: number }): Veil {
    const stroke = new Sprite({ texture: brush(), anchor: 0.5 });
    const mask = new Sprite({ texture: sweepMask(), anchor: 0.5 });
    front.addChild(mask, stroke);
    body.mask = mask;
    const direction = from === 'right' ? -1 : 1;

    let ended = false;
    return {
        step(t) {
            if (ended) return;
            const { width, height } = screen;
            const reach = height * BRUSH_WIDTH;
            const x = direction * (t - 0.5) * (width + reach) + width / 2;
            stroke.position.set(x, height / 2);
            stroke.scale.set(reach / 512, height * 1.5 / 160);
            // Al entrar se ve lo que la pincelada ya pasó; al salir, lo que aún no.
            mask.position.set(x, height / 2);
            mask.scale.set((entering ? 1 : -1) * direction * width * 4 / 512, height * 3 / 4);
        },
        end() {
            if (ended) return;
            ended = true;
            if (!body.destroyed) body.mask = null;
            mask.destroy();
            stroke.destroy();
        },
    };
}
