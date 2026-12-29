// src/modules/stage/cuts.ts — transiciones al estilo del anime, dibujadas en un lienzo sobre la escena.
//
// `gone` va de 0 (la escena anterior, entera) a 1 (ya no queda nada de ella).
// Todo es función de `gone`: un clic puede completarlas en cualquier momento.

import type { ScreenEffect } from '../../core/parser/transitions.ts';
import type { Side } from './effects.ts';

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }

export interface Cut {
    size: Size;
    /** Centro del efecto, en píxeles. */
    at: Point;
    side: Side;
    /** Lo que se veía. Las que cubren con tinta no lo usan. */
    scene: HTMLCanvasElement | null;
}

/** Dibuja un instante. `gone`: 0 nada retirado, 1 terminado. */
type Painter = (context: CanvasRenderingContext2D, gone: number, cut: Cut) => void;

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
/** Qué parte del tramo `from`–`to` ha pasado. */
export const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
/** Azar que siempre da lo mismo: cada fotograma encuentra las mismas piezas. */
const noise = (seed: number) => { const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };

const reachFrom = ({ x, y }: Point, { width, height }: Size) => Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

function trace(context: CanvasRenderingContext2D, points: Point[]): void {
    context.beginPath();
    points.forEach(({ x, y }, index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.closePath();
}

const whole = (context: CanvasRenderingContext2D, { scene, size }: Cut) => { if (scene) context.drawImage(scene, 0, 0, size.width, size.height); };

/** Solo la parte de la escena que ocupan esos puntos: dibujarla entera por cada trozo da tirones. */
function piece(context: CanvasRenderingContext2D, points: Point[], { scene, size }: Cut): void {
    if (!scene) return;
    const xs = points.map(({ x }) => Math.min(Math.max(x, 0), size.width));
    const ys = points.map(({ y }) => Math.min(Math.max(y, 0), size.height));
    const [left, top] = [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys))];
    const [width, height] = [Math.ceil(Math.max(...xs)) - left, Math.ceil(Math.max(...ys)) - top];
    if (width <= 0 || height <= 0) return;
    const [across, down] = [scene.width / size.width, scene.height / size.height];
    context.drawImage(scene, left * across, top * down, width * across, height * down, left, top, width, height);
}

// ─── Tajo ─────────────────────────────────────────────────────────────────────

/** Inclinación del corte. */
const SLASH_ANGLE = -0.42;
/** El filo cruza, se detiene un instante y las mitades se separan. */
const SLASH = { cut: 0.16, part: 0.34 };

/** Cuánto se aparta cada mitad, en píxeles: al final, las dos fuera de la pantalla. */
export function slashGap(gone: number, { width, height }: Size): number {
    return part(gone, SLASH.part, 1) ** 2.4 * Math.hypot(width, height) * 0.52;
}

const slash: Painter = (context, gone, cut) => {
    const { width, height } = cut.size;
    const far = Math.hypot(width, height);
    const center = { x: width / 2, y: height / 2 };
    const along = { x: Math.cos(SLASH_ANGLE), y: Math.sin(SLASH_ANGLE) };
    const gap = slashGap(gone, cut.size);
    const shift = part(gone, SLASH.cut, SLASH.part) ** 0.5 * far * 0.012 + gap * 0.35;
    if (gone < SLASH.cut) whole(context, cut);
    else for (const half of [-1, 1]) {
        context.save();
        // Resbalan un poco a lo largo del corte, y luego se separan.
        context.translate(half * (along.x * shift - along.y * gap), half * (along.y * shift + along.x * gap));
        context.save();
        trace(context, [[-far, 0], [far, 0], [far, half * far], [-far, half * far]].map(([u, v]) => ({
            x: center.x + along.x * u - along.y * v, y: center.y + along.y * u + along.x * v,
        })));
        context.clip();
        whole(context, cut);
        context.restore();
        context.beginPath();
        context.moveTo(center.x - along.x * far, center.y - along.y * far);
        context.lineTo(center.x + along.x * far, center.y + along.y * far);
        context.lineWidth = height * 0.006;
        context.strokeStyle = `rgb(255 255 255 / ${0.9 * (1 - part(gone, 0.5, 0.95))})`;
        context.stroke();
        context.restore();
    }

    // El filo: una aguja de luz que cruza y se apaga.
    const flash = 1 - part(gone, SLASH.cut, SLASH.part);
    if (gone === 0 || flash === 0) return;
    const tip = -far / 2 + far * part(gone, 0, SLASH.cut);
    context.save();
    context.translate(center.x, center.y);
    context.rotate(SLASH_ANGLE);
    context.globalAlpha = flash;
    context.fillStyle = '#fff';
    context.shadowColor = '#bfe9ff';
    context.shadowBlur = height * 0.04;
    const thick = height * 0.014;
    trace(context, [{ x: -far / 2, y: 0 }, { x: (tip - far / 2) / 2, y: -thick }, { x: tip, y: 0 }, { x: (tip - far / 2) / 2, y: thick }]);
    context.fill();
    context.restore();
};

// ─── Cristal ──────────────────────────────────────────────────────────────────

const SECTORS = 11;
/** Radio de cada anillo de grietas, sobre la distancia a la esquina más lejana. */
const RINGS = [0, 0.13, 0.32, 0.6, 1.35];
/** Las grietas crecen y después cae todo. */
const SHATTER = { cracked: 0.2, falls: 0.32 };

export interface Shard { points: Point[]; center: Point; ring: number; seed: number }

/** Los trozos en que se rompe la pantalla. Juntos la tapan entera. */
export function shardsOf(at: Point, size: Size): Shard[] {
    const reach = reachFrom(at, size);
    const corner = (ring: number, sector: number): Point => {
        const seed = ring * 31 + (sector % SECTORS);
        const angle = (sector + (noise(seed) - 0.5) * 0.55) / SECTORS * Math.PI * 2;
        const inner = ring > 0 && ring < RINGS.length - 1;
        const radius = reach * RINGS[ring] * (inner ? 0.82 + noise(seed + 500) * 0.36 : 1);
        return { x: at.x + Math.cos(angle) * radius, y: at.y + Math.sin(angle) * radius };
    };
    return RINGS.slice(1).flatMap((_radius, ring) => Array.from({ length: SECTORS }, (_, sector) => {
        const points = [corner(ring, sector), corner(ring + 1, sector), corner(ring + 1, sector + 1), ...ring ? [corner(ring, sector + 1)] : []];
        // Lo de fuera de la pantalla no cuenta para el centro sobre el que gira.
        const seen = points.map(({ x, y }) => ({ x: clamp(x / size.width) * size.width, y: clamp(y / size.height) * size.height }));
        const mean = (key: 'x' | 'y') => seen.reduce((total, point) => total + point[key], 0) / seen.length;
        return { points, center: { x: mean('x'), y: mean('y') }, ring, seed: ring * SECTORS + sector };
    }));
}

const shards: Painter = (context, gone, cut) => {
    const { size, at } = cut;
    const pieces = shardsOf(at, size);
    const falling = part(gone, SHATTER.falls, 1);
    const line = Math.max(1, size.height * 0.0028);
    if (falling === 0) {
        whole(context, cut);
        const spread = part(gone, 0, SHATTER.cracked);
        if (spread === 0) return;
        context.save();
        context.beginPath();
        context.arc(at.x, at.y, reachFrom(at, size) * spread, 0, Math.PI * 2);
        context.clip();
        for (const { points, seed } of pieces) {
            trace(context, points);
            context.fillStyle = `rgb(255 255 255 / ${noise(seed) * 0.14})`; // cada trozo refleja distinto
            context.fill();
            context.lineWidth = line;
            context.strokeStyle = 'rgb(255 255 255 / .9)';
            context.stroke();
        }
        context.restore();
        return;
    }
    for (const { points, center, ring, seed } of pieces) {
        // Se sueltan desde el golpe hacia fuera.
        const late = ring * 0.07 + noise(seed + 9) * 0.08;
        const t = part(falling, late, late + 0.7);
        if (t === 1) continue;
        const angle = Math.atan2(center.y - at.y, center.x - at.x);
        const push = size.width * (0.1 + noise(seed + 3) * 0.16) * t;
        context.save();
        context.globalAlpha = 1 - part(t, 0.65, 1);
        context.translate(center.x + Math.cos(angle) * push, center.y + Math.sin(angle) * push + size.height * 1.15 * t * t);
        context.rotate((noise(seed + 5) - 0.5) * 3 * t);
        context.scale(1 - 0.35 * t, (1 - 0.35 * t) * Math.cos((noise(seed + 7) - 0.5) * 2.4 * t));
        context.translate(-center.x, -center.y);
        trace(context, points);
        context.save();
        context.clip();
        piece(context, points, cut);
        context.fillStyle = `rgb(255 255 255 / ${noise(seed) * 0.14 + 0.25 * noise(seed + 11) * t})`;
        context.fill();
        context.restore();
        context.lineWidth = line;
        context.strokeStyle = 'rgb(255 255 255 / .75)';
        context.stroke();
        context.restore();
    }
};

// ─── Líneas de velocidad ──────────────────────────────────────────────────────

const RAYS = 84;
/** Veces que cambia el trazo mientras se cierran. */
const REDRAWS = 9;

/** Hueco que queda en el centro, sobre la distancia a la esquina: se cierra deprisa, aguanta y termina. */
export function linesHole(closed: number): number {
    if (closed <= 0.35) return 1.1 - 0.72 * (1 - (1 - closed / 0.35) ** 3);
    if (closed <= 0.75) return 0.38 - 0.08 * part(closed, 0.35, 0.75);
    return 0.3 * (1 - part(closed, 0.75, 1) ** 2);
}

const lines: Painter = (context, gone, { at, size }) => {
    const closed = 1 - gone;
    context.fillStyle = '#000';
    if (closed >= 1) return context.fillRect(0, 0, size.width, size.height);
    const reach = reachFrom(at, size);
    const hole = linesHole(closed) * reach;
    const redraw = Math.floor(closed * REDRAWS) * 97;
    const step = Math.PI * 2 / RAYS;
    // Al final cada trazo pisa a los de al lado: no queda ninguna rendija.
    const wide = 0.28 + 0.2 * part(closed, 0, 0.75) + 1.2 * part(closed, 0.75, 1);
    context.beginPath();
    for (let index = 0; index < RAYS; index++) {
        const seed = redraw + index;
        const angle = (index + (noise(seed) - 0.5) * 0.8) * step;
        const half = step * wide * (0.5 + noise(seed + 200));
        const inner = hole * (0.8 + noise(seed + 400) * 0.75 * (1 - part(closed, 0.75, 1)));
        const outer = reach * 1.3;
        context.moveTo(at.x + Math.cos(angle) * inner, at.y + Math.sin(angle) * inner);
        context.lineTo(at.x + Math.cos(angle - half) * outer, at.y + Math.sin(angle - half) * outer);
        context.lineTo(at.x + Math.cos(angle + half) * outer, at.y + Math.sin(angle + half) * outer);
    }
    context.fill();
    // El último golpe de tinta, para llegar al negro sin salto.
    context.globalAlpha = part(closed, 0.82, 1);
    context.fillRect(0, 0, size.width, size.height);
    context.globalAlpha = 1;
};

// ─── Latigazo ─────────────────────────────────────────────────────────────────

/** Cuántas pantallas recorre la imagen: la escena y su estela. */
const WHIP_SCREENS = 3;

/** Pantallas recorridas: arranca, vuela y frena. */
export const whipTravel = (gone: number) => WHIP_SCREENS * gone * gone * (3 - 2 * gone);

const smears = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** La escena emborronada a lo largo del movimiento: encogida de un lado y vuelta a estirar. */
function smearOf(scene: HTMLCanvasElement, across: boolean): HTMLCanvasElement {
    const known = smears.get(scene);
    if (known) return known;
    const smear = document.createElement('canvas');
    smear.width = across ? 6 : Math.max(1, Math.round(scene.width / 2));
    smear.height = across ? Math.max(1, Math.round(scene.height / 2)) : 5;
    const context = smear.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(scene, 0, 0, smear.width, smear.height);
    smears.set(scene, smear);
    return smear;
}

const whip: Painter = (context, gone, cut) => {
    const { size: { width, height }, side, scene } = cut;
    if (!scene) return;
    const across = side === 'left' || side === 'right';
    // La cámara va hacia `side`: la imagen se escapa hacia el otro lado.
    const way = side === 'left' || side === 'up' ? 1 : -1;
    const length = across ? width : height;
    const smear = smearOf(scene, across);
    const place = (image: HTMLCanvasElement, screens: number, mirrored: boolean) => {
        context.save();
        const offset = way * screens * length;
        context.translate(across ? offset : 0, across ? 0 : offset);
        // En espejo una sí y otra no: los bordes casan.
        if (mirrored) { context.translate(across ? width : 0, across ? 0 : height); context.scale(across ? -1 : 1, across ? 1 : -1); }
        context.drawImage(image, 0, 0, width, height);
        context.restore();
    };
    context.imageSmoothingQuality = 'high';
    const moved = whipTravel(gone);
    context.globalAlpha = 1 - part(gone, 0.55, 0.95);
    for (let index = 0; index < WHIP_SCREENS; index++) place(smear, moved - index, index % 2 === 1);
    context.globalAlpha *= 1 - part(gone, 0.05, 0.3);
    place(scene, moved, false);
    context.globalAlpha = 1;
};

export const CUTS: Partial<Record<ScreenEffect, Painter>> = { slash, shards, lines, whip };
