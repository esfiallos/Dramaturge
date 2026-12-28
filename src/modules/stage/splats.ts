// src/modules/stage/splats.ts — manchas que salpican la pantalla: golpean, escurren y se van.
//
// Se dibujan por código sobre un lienzo de 1600 × 900, como los marcos.
// Las mueve un bucle del Director: la historia sigue mientras tanto y un clic no las borra.

import type { SplatKind } from '../../core/parser/Instruction.ts';

const WIDTH = 1600;
const HEIGHT = 900;

/** Una salpicadura. Medidas en unidades del lienzo; tiempos en milisegundos. */
export interface Blot {
    x: number;
    y: number;
    size: number;
    /** Grados. */
    angle: number;
    /** Cuánto tarda en llegar. */
    delay: number;
    /** Largo final del chorreón; 0, ninguno. */
    drip: number;
    /** Lo que resbala en el primer segundo. */
    slide: number;
}

type Random = () => number;
const between = (random: Random, from: number, to: number) => from + (to - from) * random();

/**
 * Reparte las salpicaduras por la pantalla.
 *
 * @param amount de 0, unas gotas, a 1, casi todo cubierto
 */
export function splatLayout(kind: SplatKind, amount: number, random: Random): Blot[] {
    const level = Math.min(Math.max(amount, 0), 1);
    const spread = (count: number, make: (index: number) => Omit<Blot, 'x'>): Blot[] =>
        // Por columnas: al azar puro se amontonan.
        Array.from({ length: count }, (_, i) => ({ x: (i + random()) / count * WIDTH, ...make(i) }));

    if (kind === 'rain') {
        return spread(Math.round(30 + level * 80), () => ({
            y: between(random, -40, HEIGHT * 0.95), size: 7 + random() ** 3 * 22, angle: 0,
            delay: random() * 2600, drip: 0, slide: random() < 0.35 ? between(random, 30, 150) : between(random, 0, 5),
        }));
    }
    if (kind === 'petals') {
        return spread(Math.round(8 + level * 34), () => ({
            y: between(random, -20, HEIGHT * 0.85), size: between(random, 20, 46), angle: random() * 360,
            delay: random() * 1500, drip: 0, slide: between(random, 14, 60),
        }));
    }
    // Las grandes, por arriba: abajo está el cuadro de texto.
    const big = spread(Math.round(2 + level * 6), (i) => ({
        y: between(random, 60, HEIGHT * 0.62), size: between(random, 75, 135) * (0.8 + level * 0.6), angle: random() * 360,
        delay: i === 0 ? 0 : random() * 260, drip: kind === 'mud' ? between(random, 20, 70) : between(random, 90, 330), slide: kind === 'mud' ? 26 : 9,
    }));
    const small = spread(Math.round(8 + level * 26), () => ({
        y: between(random, 0, HEIGHT), size: 5 + random() ** 2 * 24, angle: random() * 360,
        delay: random() * 320, drip: random() < 0.25 ? between(random, 20, 90) : 0, slide: 5,
    }));
    return [...small, ...big];
}

const HIT_MS = 150;
/** Lo que tarda en irse. */
export const SPLAT_FADE = 1200;

/** Cómo está una salpicadura a los `ms` de lanzarla, si se va a los `total`. */
export function blotAt(blot: Blot, ms: number, total: number): { scale: number; slide: number; drip: number; alpha: number } {
    const age = ms - blot.delay;
    if (age <= 0 || ms >= total) return { scale: 0, slide: 0, drip: 0, alpha: 0 };
    const hit = Math.min(age / HIT_MS, 1);
    const seconds = age / 1000;
    return {
        // Se aplasta contra el cristal: se pasa un poco y vuelve.
        scale: hit < 1 ? hit * (1 + 0.6 * Math.sin(hit * Math.PI)) : 1,
        slide: blot.slide * seconds ** 1.3,
        drip:  blot.drip * (1 - Math.exp(-seconds / 1.7)),
        alpha: Math.min((total - ms) / SPLAT_FADE, 1),
    };
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

/** Mancha de radio 1, de bordes redondeados y con algún brazo. */
function blobPath(random: Random): string {
    const count = 28;
    const points = Array.from({ length: count }, (_, i) => {
        const angle = i / count * Math.PI * 2;
        const radius = i % 2 ? between(random, 0.74, 0.84) : random() < 0.28 ? between(random, 1.15, 1.6) : between(random, 0.78, 0.92);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    });
    const middle = (i: number) => {
        const [a, b] = [points[i % count], points[(i + 1) % count]];
        return `${((a[0] + b[0]) / 2).toFixed(3)} ${((a[1] + b[1]) / 2).toFixed(3)}`;
    };
    return `M${middle(count - 1)}${points.map(([x, y], i) => `Q${x.toFixed(3)} ${y.toFixed(3)} ${middle(i)}`).join('')}z`;
}

function shape(kind: SplatKind, blot: Blot, random: Random): string {
    if (kind === 'rain') return '<ellipse class="splat__body" rx=".8" ry="1"/><ellipse class="splat__shine" cx="-.26" cy="-.38" rx=".2" ry=".3"/>';
    if (kind === 'petals') return `<path class="splat__body" d="M0 1C-.9 .4-.8-.7-.18-.95L0-.72 .18-.95C.8-.7 .9 .4 0 1z"/><path class="splat__vein" d="M0 .8Q.08 0 0-.55"/>`;
    const small = blot.size < 30;
    return `<path class="splat__body" d="${small ? 'M-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0z' : blobPath(random)}"/>`;
}

/** Una tanda de manchas en pantalla. */
export class Splat {
    readonly element = document.createElement('div');
    readonly #pieces: { blot: Blot; group: SVGGElement; drip: SVGPathElement | null }[];
    #ms = 0;
    readonly #total: number;

    constructor(kind: SplatKind, amount: number, ms: number, random: Random = Math.random) {
        this.#total = ms;
        const blots = splatLayout(kind, amount, random);
        this.element.className = `splat splat--${kind}`;
        this.element.innerHTML = `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${blots.map((blot) => `
            <g>${blot.drip ? `<path class="splat__drip" stroke-width="${Math.max(blot.size * 0.17, 4).toFixed(1)}"/>` : ''}<g transform="rotate(${blot.angle.toFixed(0)}) scale(${blot.size.toFixed(1)})">${shape(kind, blot, random)}</g>${blot.size >= 30 && kind !== 'petals' ? `<path class="splat__shine" transform="scale(${blot.size.toFixed(1)})" d="M-.48-.12Q-.4-.46-.08-.52"/>` : ''}</g>`).join('')}</svg>`;
        const groups = [...this.element.querySelectorAll<SVGGElement>('svg > g')];
        this.#pieces = blots.map((blot, i) => ({ blot, group: groups[i], drip: groups[i].querySelector<SVGPathElement>('.splat__drip') }));
        this.step(0);
    }

    /** Avanza. False cuando ya no queda nada que ver. */
    step(seconds: number): boolean {
        this.#ms += seconds * 1000;
        for (const { blot, group, drip } of this.#pieces) {
            const now = blotAt(blot, this.#ms, this.#total);
            group.setAttribute('transform', `translate(${blot.x.toFixed(1)} ${(blot.y + now.slide).toFixed(1)}) scale(${now.scale.toFixed(3)})`);
            group.style.opacity = now.alpha.toFixed(3);
            drip?.setAttribute('d', `M${(blot.size * 0.2).toFixed(1)} 0V${(blot.size * 0.55 + now.drip).toFixed(1)}`);
        }
        return this.#ms < this.#total;
    }
}
