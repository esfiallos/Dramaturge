// src/modules/stage/frames.ts — los marcos que rodean la escena.
//
// Se dibujan por código sobre un lienzo de 1600 × 900, la proporción de la escena.
// Cada marco es un elemento que entra y sale según `--shown` (0 = fuera, 1 = puesto);
// cómo lo hace está en `overlays.css`.

import type { FrameStyle } from '../../core/parser/Instruction.ts';

const WIDTH = 1600;
const HEIGHT = 900;

const svg = (content: string) =>
    `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">${content}</svg>`;
const circle = (x: number, y: number, r: number) =>
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
/** Las cuatro esquinas a partir de la superior izquierda. */
const corners = (content: string) => [[1, 1, 0, 0], [-1, 1, WIDTH, 0], [1, -1, 0, HEIGHT], [-1, -1, WIDTH, HEIGHT]]
    .map(([sx, sy, x, y]) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${content}</g>`).join('');

// ─── Encaje ───────────────────────────────────────────────────────────────────

/** Puntilla de 100 de ancho: tira calada junto al borde y una onda con su flor. */
function laceTile(): string {
    const petals = Array.from({ length: 7 }, (_, i) => {
        const angle = Math.PI * (i + 0.5) / 7;
        return circle(50 + Math.cos(angle) * 30, 52 + Math.sin(angle) * 30, 5.6);
    }).join('');
    const mesh = [10, 30, 50, 70, 90].map((x) => `M${x} 14l6 8l-6 8l-6-8z`).join('');
    // Sobra hacia fuera, para que al ampliar el marco no se vea el corte, y 1 a los lados, para que no se vea la unión.
    const body = `M-1-60H101V48H100A50 50 0 0 1 0 48H-1z${mesh}${circle(50, 58, 9)}${petals}${circle(4, 44, 3)}${circle(96, 44, 3)}`;
    const picots = Array.from({ length: 9 }, (_, i) => {
        const angle = Math.PI * (i + 0.5) / 9;
        return `<circle cx="${(50 + Math.cos(angle) * 52).toFixed(1)}" cy="${(48 + Math.sin(angle) * 52).toFixed(1)}" r="4.2"/>`;
    }).join('');
    return `<path fill-rule="evenodd" d="${body}"/><g class="lace__picots">${picots}</g><path class="lace__thread" d="M0 38H100M50 76v16M38 72l-9 13M62 72l9 13"/>`;
}

/** Tapete redondo asomando por la esquina. */
function laceCorner(): string {
    const ring = (count: number, radius: number, size: number) => Array.from({ length: count }, (_, i) => {
        const angle = Math.PI / 2 * (i + 0.5) / count;
        return circle(Math.cos(angle) * radius, Math.sin(angle) * radius, size);
    }).join('');
    const scallops = Array.from({ length: 8 }, (_, i) => {
        const angle = Math.PI / 2 * i / 7;
        return `<circle cx="${(Math.cos(angle) * 176).toFixed(1)}" cy="${(Math.sin(angle) * 176).toFixed(1)}" r="21"/>`;
    }).join('');
    return `${scallops}<path fill-rule="evenodd" d="M-60-60H176V0A176 176 0 0 1 0 176H-60z${ring(8, 158, 7)}${ring(6, 122, 10)}${ring(4, 80, 9)}"/>`
        + '<path class="lace__thread" d="M140 0A140 140 0 0 1 0 140M100 0A100 100 0 0 1 0 100"/>';
}

function lace(): string {
    // Sin las puntas: ahí va el tapete, y sus calados dejan ver la escena.
    const row = (count: number) => Array.from({ length: count - 2 }, (_, i) => `<use href="#lace-tile" x="${(i + 1) * 100}"/>`).join('');
    return svg(`<defs><g id="lace-tile">${laceTile()}</g></defs>
        ${row(16)}
        <g transform="translate(1600 900) rotate(180)">${row(16)}</g>
        <g transform="translate(0 900) rotate(-90)">${row(9)}</g>
        <g transform="translate(1600 0) rotate(90)">${row(9)}</g>
        ${corners(laceCorner())}`);
}

// ─── Ornamentado ──────────────────────────────────────────────────────────────

function ornate(): string {
    const curl = `<path d="M22 150C22 96 40 66 78 78c26 8 20 42-4 38-14-3-14-21-1-22M150 22C96 22 66 40 78 78c8 26 42 20 38-4-3-14-21-14-22-1"/>
        <path d="M22 240C24 190 34 168 54 158M240 22C190 24 168 34 158 54"/>
        <circle class="ornate__gem" cx="42" cy="42" r="9"/><circle class="ornate__gem" cx="54" cy="158" r="5"/><circle class="ornate__gem" cx="158" cy="54" r="5"/>`;
    const crest = (transform: string) => `<g transform="${transform}">
        <path d="M-120 22C-70 24-52 52-26 46c18-4 12-24-2-20M120 22C70 24 52 52 26 46c-18-4-12-24 2-20"/>
        <path class="ornate__gem" d="M0 26l11 16L0 64l-11-22z"/></g>`;
    return svg(`<path class="ornate__band" fill-rule="evenodd" d="M-300-300H1900V1200H-300zM22 22V878H1578V22z"/>
        <g class="ornate__lines">
            <path d="M9 9H1591V891H9zM22 22H1578V878H22z"/>
            ${corners(curl)}
            ${crest('translate(800 0)')}${crest('translate(800 900) scale(1 -1)')}
        </g>`);
}

// ─── Papel rasgado ────────────────────────────────────────────────────────────

/** Azar con semilla: el papel se rasga siempre igual. */
function randomFrom(seed: number): () => number {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

/** Contorno irregular del hueco, a `inset` del borde. */
function tear(inset: number, roughness: number, seed: number): string {
    const random = randomFrom(seed);
    const points: string[] = [];
    let drift = 0;
    const depth = () => {
        // Camina en vez de saltar: se rasga a tramos, no como una sierra.
        drift = Math.max(-1, Math.min(1, drift + (random() - 0.5) * 1.1));
        return inset + (drift * 0.75 + (random() - 0.5) * 0.5) * roughness;
    };
    const walk = (length: number, point: (along: number, depth: number) => [number, number]) => {
        for (let along = inset * 1.4; along < length - inset * 1.4; along += 10 + random() * 24) {
            points.push(point(along, depth()).map((n) => n.toFixed(1)).join(' '));
        }
    };
    walk(WIDTH,  (x, d) => [x, d]);
    walk(HEIGHT, (y, d) => [WIDTH - d, y]);
    walk(WIDTH,  (x, d) => [WIDTH - x, HEIGHT - d]);
    walk(HEIGHT, (y, d) => [d, HEIGHT - y]);
    return `M${points.join('L')}z`;
}

function torn(): string {
    const outside = 'M-300-300H1900V1200H-300z';
    return svg(`<path class="torn__fibre" fill-rule="evenodd" d="${outside}${tear(64, 26, 7)}"/>
        <path class="torn__paper" fill-rule="evenodd" d="${outside}${tear(50, 26, 7)}"/>`);
}

// ─── Bandas de cine ───────────────────────────────────────────────────────────

const DRAWINGS: Record<FrameStyle, () => string> = {
    lace, ornate, torn,
    cinema: () => '<i></i><i></i>',
};

/** Un marco colocado, o entrando o saliendo. */
export class SceneFrame {
    readonly element = document.createElement('div');
    shown = 0;

    constructor(readonly style: FrameStyle) {
        this.element.className = `scene-frame scene-frame--${style}`;
        this.element.innerHTML = DRAWINGS[style]();
        this.apply();
    }

    readonly apply = () => { this.element.style.setProperty('--shown', String(this.shown)); };
}
