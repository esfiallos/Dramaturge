// src/modules/stage/curtain.ts — el telón: cómo se pasa de una escena o de un fondo a otro.
//
// Dos clases de telón. El fundido y el iris se cierran y se abren sobre negro (o blanco).
// Cortinilla, reloj y película quemada llevan la imagen de lo que se veía y la van
// retirando: debajo ya está lo nuevo.
//
// `closed` va de 1 (tapa todo) a 0 (no se ve) y lo anima el Director.

import type { Side } from './effects.ts';
import type { TransitionEffect } from '../../core/parser/Instruction.ts';

export interface Point { x: number; y: number }
interface Size { width: number; height: number }

export const CENTER: Readonly<Point> = Object.freeze({ x: 0.5, y: 0.5 });

/** Las que se llevan la imagen anterior, en vez de cubrirla con un color. */
export const isPicture = (effect: TransitionEffect) => effect === 'wipe' || effect === 'clock' || effect === 'burn';

// ─── Iris ─────────────────────────────────────────────────────────────────────

/** Tamaño del círculo mientras se detiene, respecto al alto de la pantalla. */
const HOLD_RADIUS = 0.17;
/** Al cerrarse: cuándo llega a la pausa y cuándo termina. */
const HOLD_FROM = 0.5;
const HOLD_TO = 0.8;

/** Del centro del círculo a la esquina más lejana, en píxeles. */
export const reachOf = ({ x, y }: Point, { width, height }: Size) =>
    Math.hypot(Math.max(x, 1 - x) * width, Math.max(y, 1 - y) * height);

/**
 * Radio del hueco, en píxeles. Al cerrarse se detiene un instante sobre lo que
 * señala, como en los dibujos animados; al abrirse va de una vez.
 */
export function irisRadius(closed: number, closing: boolean, reach: number, height: number): number {
    const soft = (t: number) => t * t * (3 - 2 * t);
    if (!closing) return reach * soft(1 - closed);
    const hold = Math.min(HOLD_RADIUS * height, reach);
    if (closed <= HOLD_FROM) return reach + (hold - reach) * soft(closed / HOLD_FROM);
    return closed <= HOLD_TO ? hold : hold * (1 - soft((closed - HOLD_TO) / (1 - HOLD_TO)));
}

// ─── Película quemada ─────────────────────────────────────────────────────────

const BURN_POINTS = 96;

/** Borde del agujero, en píxeles. `gone`: 0 intacta, 1 consumida. Irregular, y cada vez más. */
export function burnEdge(gone: number, at: Point, size: Size): Point[] {
    // Al final, hasta la parte que menos avanza ha pasado de la esquina.
    const radius = reachOf(at, size) * 1.45 * gone;
    return Array.from({ length: BURN_POINTS }, (_, i) => {
        const angle = i / BURN_POINTS * Math.PI * 2;
        const ragged = 0.13 * Math.sin(angle * 3 + 1 + gone * 2) + 0.07 * Math.sin(angle * 7 + 4) + 0.04 * Math.sin(angle * 17 + gone * 9) + 0.03 * Math.sin(angle * 31);
        const r = radius * (1 + ragged);
        return { x: at.x * size.width + Math.cos(angle) * r, y: at.y * size.height + Math.sin(angle) * r };
    });
}

const pathOf = (points: Point[]) => `M${points.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

// ─── Telón ────────────────────────────────────────────────────────────────────

const WIPE_TOWARDS: Record<Side, string> = { left: 'to right', right: 'to left', up: 'to bottom', down: 'to top' };
/** Borde difuminado de la cortinilla, en % del recorrido. */
const WIPE_SOFT = 4;

export interface CurtainLook {
    effect: TransitionEffect;
    /** Centro del iris o de la quemadura, en fracciones de la pantalla. */
    at?: Point;
    /** De dónde viene la cortinilla. */
    side?: Side;
    /** Lo que se veía, para las que se lo llevan. */
    picture?: HTMLElement[];
}

export class Curtain {
    closed = 0;
    /** El iris se cierra y se abre de forma distinta. */
    closing = true;
    #look: CurtainLook = { effect: 'black' };
    readonly #picture = document.createElement('div');
    readonly #embers: SVGPathElement[] = [];
    #fire: SVGSVGElement | null = null;

    constructor(readonly element: HTMLElement) {
        this.#picture.className = 'curtain__picture';
    }

    get effect(): TransitionEffect {
        return this.#look.effect;
    }

    /** Prepara el telón antes de moverlo. */
    dress(look: CurtainLook): void {
        this.#look = look;
        this.closing = true;
        this.#fire?.remove();
        this.#fire = null;
        const { style } = this.element;
        style.background = isPicture(look.effect) ? 'none' : look.effect === 'white' ? '#fff' : '#000';
        this.#picture.style.maskImage = this.#picture.style.clipPath = '';
        this.#picture.replaceChildren(...look.picture ?? []);
        this.element.replaceChildren(...look.picture ? [this.#picture] : []);
        if (look.effect === 'burn') this.#light();
    }

    /** Deja de tapar, sin animación. */
    drop(): void {
        this.closed = 0;
        this.dress({ effect: 'black' });
        this.apply();
    }

    readonly apply = (): void => {
        const { closed, element } = this;
        const { effect, at = CENTER, side = 'left' } = this.#look;
        if (effect === 'black' || effect === 'white') {
            element.style.opacity = String(closed);
            return;
        }
        element.style.opacity = closed > 0 ? '1' : '0';
        if (closed === 0) return;
        const size = { width: element.clientWidth, height: element.clientHeight };
        const gone = 1 - closed;
        const center = `${at.x * 100}% ${at.y * 100}%`;

        if (effect === 'iris') {
            const radius = irisRadius(closed, this.closing, reachOf(at, size), size.height);
            element.style.background = radius > 0 ? `radial-gradient(circle at ${center}, transparent ${radius}px, #000 ${radius + 1.5}px)` : '#000';
        } else if (effect === 'wipe') {
            const line = gone * (100 + WIPE_SOFT);
            this.#picture.style.maskImage = `linear-gradient(${WIPE_TOWARDS[side]}, transparent ${line - WIPE_SOFT}%, #000 ${line}%)`;
        } else if (effect === 'clock') {
            const angle = gone * 360;
            this.#picture.style.maskImage = `conic-gradient(transparent ${angle}deg, #000 ${angle + 0.4}deg)`;
        } else {
            const hole = pathOf(burnEdge(gone, at, size));
            this.#picture.style.clipPath = `path(evenodd, "M0 0H${size.width}V${size.height}H0Z${hole}")`;
            for (const ember of this.#embers) ember.setAttribute('d', gone > 0 ? hole : '');
        }
    };

    /** Borde de la quemadura: carbón por fuera y brasa por dentro. */
    #light(): void {
        const make = (name: string) => document.createElementNS('http://www.w3.org/2000/svg', name);
        this.#fire = make('svg') as SVGSVGElement;
        this.#fire.setAttribute('class', 'curtain__fire');
        this.#embers.length = 0;
        for (const name of ['char', 'glow', 'ember']) {
            const path = make('path') as SVGPathElement;
            path.setAttribute('class', `curtain__${name}`);
            this.#embers.push(path);
            this.#fire.append(path);
        }
        this.element.append(this.#fire);
    }
}
