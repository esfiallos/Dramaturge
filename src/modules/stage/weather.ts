// src/modules/stage/weather.ts — clima: lluvia, niebla, nieve y brasas delante de la escena hasta que se quiten.

import type { Weather } from '../../core/parser/Instruction.ts';
import type { Director } from './Director.ts';
import { TIMING } from './presets.ts';

export const WEATHERS: readonly Weather[] = ['rain', 'fog', 'snow', 'embers'];
/** Partículas con intensidad 1. */
const COUNT: Record<Weather, number> = { rain: 480, fog: 9, snow: 220, embers: 90 };
/** Con «movimiento reducido»: la mitad de partículas y mucho más lentas. */
const CALM = { count: 0.5, pace: 0.2 };

/** Posición en fracciones de la pantalla. `size` y `alpha`, de 0 a 1. */
export interface Particle { x: number; y: number; size: number; alpha: number }

/** Número propio de cada partícula, siempre el mismo. */
function own(index: number, seed: number): number {
    const n = Math.sin((index + 1) * seed) * 43758.5453;
    return n - Math.floor(n);
}
const turn = (value: number) => value - Math.floor(value);

/** Inclinación de la lluvia: cuánto avanza de lado por cada alto que cae. */
const SLANT = 0.12;

/** Dónde está cada partícula en cada momento. Las de `size` mayor están más cerca. */
export function particleAt(kind: Weather, index: number, seconds: number): Particle {
    const near = own(index, 12.9);
    const start = own(index, 78.2);
    const side = own(index, 37.7);
    switch (kind) {
        case 'rain': {
            const y = turn(seconds * (1.5 + near * 1.1) + start) * 1.2 - 0.1;
            return { x: turn(side * 1.2 - y * SLANT) * 1.1 - 0.05, y, size: near, alpha: 0.25 + 0.45 * near };
        }
        case 'snow': {
            const y = turn(seconds * (0.05 + near * 0.09) + start) * 1.1 - 0.05;
            const sway = Math.sin(seconds * (0.5 + side * 0.6) + index) * 0.02;
            return { x: turn(side + sway + seconds * 0.008) * 1.06 - 0.03, y, size: near, alpha: 0.4 + 0.5 * near };
        }
        case 'embers': {
            const life = turn(seconds / (5 + side * 6) + start);
            const flicker = 0.75 + 0.25 * Math.sin(seconds * (6 + near * 5) + index);
            return { x: side + Math.sin(seconds * 0.7 + index) * 0.03, y: 1.05 - life * (0.7 + near * 0.4), size: near, alpha: Math.sin(life * Math.PI) * flicker };
        }
        case 'fog': {
            const pace = (0.006 + near * 0.012) * (index % 2 ? 1 : -1);
            return { x: turn(start + seconds * pace) * 1.8 - 0.4, y: 0.45 + side * 0.6, size: near, alpha: 0.45 + 0.2 * Math.sin(seconds * 0.25 + index) };
        }
    }
}

/** Cuánto hay de un clima, y hacia dónde va. */
interface Level { from: number; to: number; now: number }

/** Mancha difusa para la niebla y las brasas: pintarla una vez ahorra un degradado por partícula. */
function softDot(color: string): HTMLCanvasElement {
    const dot = document.createElement('canvas');
    dot.width = dot.height = 128;
    const paint = dot.getContext('2d')!;
    const glow = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, `rgb(${color} / 1)`);
    glow.addColorStop(0.4, `rgb(${color} / .5)`);
    glow.addColorStop(1, `rgb(${color} / 0)`);
    paint.fillStyle = glow;
    paint.fillRect(0, 0, 128, 128);
    return dot;
}

export class WeatherLayer {
    readonly element = document.createElement('canvas');
    readonly #levels = new Map<Weather, Level>();
    readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
    readonly #mist = softDot('214 222 236');
    readonly #glow = softDot('255 168 74');
    #fade = 0;
    #elapsed = 0;
    #seconds = 0;
    #stop: (() => void) | null = null;

    constructor(readonly director: Director) {
        this.element.id = 'scene-weather';
        this.element.hidden = true;
    }

    /** El tiempo que hace desde ahora; null lo despeja. `ms`: lo que tarda en cambiar. */
    set(kind: Weather | null, intensity = 0.5, ms: number = TIMING.weather): void {
        if (!kind && !this.#stop) return;
        if (kind && !this.#levels.has(kind)) this.#levels.set(kind, { from: 0, to: 0, now: 0 });
        for (const [name, level] of this.#levels) {
            level.from = level.now;
            level.to = name === kind ? Math.min(Math.max(intensity, 0), 1) : 0;
        }
        this.#fade = ms;
        this.#elapsed = 0;
        this.element.hidden = false;
        this.#stop ??= this.director.loop((seconds) => this.#step(seconds));
        if (ms === 0) this.#step(0);
    }

    /** Despeja de golpe. */
    clear(): void {
        this.#stop?.();
        this.#stop = null;
        this.#levels.clear();
        this.element.hidden = true;
    }

    /** Una copia con lo que se ve: clonar un canvas lo deja vacío. */
    copy(): HTMLCanvasElement {
        const copy = this.element.cloneNode() as HTMLCanvasElement;
        if (!this.element.hidden && this.element.width) copy.getContext('2d')!.drawImage(this.element, 0, 0);
        return copy;
    }

    #step(seconds: number): void {
        this.#seconds += seconds * (this.#calm.matches ? CALM.pace : 1);
        this.#elapsed += seconds * 1000;
        const progress = this.#fade > 0 ? Math.min(this.#elapsed / this.#fade, 1) : 1;
        for (const [kind, level] of this.#levels) {
            level.now = level.from + (level.to - level.from) * progress;
            if (progress === 1 && level.to === 0) this.#levels.delete(kind);
        }
        if (!this.#levels.size) return this.clear();
        this.#paint();
    }

    #paint(): void {
        const { element } = this;
        // La lluvia no necesita más detalle, y a pantalla 4K cuesta cuatro veces menos.
        const width = element.clientWidth, height = element.clientHeight;
        if (element.width !== width || element.height !== height) Object.assign(element, { width, height });
        const paint = element.getContext('2d')!;
        paint.clearRect(0, 0, width, height);
        for (const [kind, { now }] of this.#levels) {
            const amount = COUNT[kind] * now * (this.#calm.matches ? CALM.count : 1);
            for (let i = 0; i < amount; i++) {
                const particle = particleAt(kind, i, this.#seconds);
                // La última entra poco a poco: al cambiar la intensidad nada aparece de golpe.
                particle.alpha = Math.max(particle.alpha, 0) * Math.min(amount - i, 1);
                this.#draw(paint, kind, particle, width, height);
            }
        }
        paint.globalAlpha = 1;
    }

    #draw(paint: CanvasRenderingContext2D, kind: Weather, { x, y, size, alpha }: Particle, width: number, height: number): void {
        paint.globalAlpha = alpha;
        const left = x * width, top = y * height;
        if (kind === 'rain') {
            const length = (0.04 + 0.08 * size) * height;
            paint.strokeStyle = '#d3e2f5';
            paint.lineWidth = Math.max((0.0015 + 0.002 * size) * height, 0.7);
            paint.beginPath();
            paint.moveTo(left, top);
            paint.lineTo(left - length * SLANT * width / height, top + length);
            paint.stroke();
        } else if (kind === 'snow') {
            paint.fillStyle = '#fff';
            paint.beginPath();
            paint.arc(left, top, (0.003 + 0.0085 * size * size) * height, 0, 2 * Math.PI);
            paint.fill();
        } else {
            const isFog = kind === 'fog';
            const wide = (isFog ? 1.1 + 0.6 * size : 0.02 + 0.028 * size) * height;
            const tall = isFog ? wide * 0.5 : wide;
            paint.drawImage(isFog ? this.#mist : this.#glow, left - wide / 2, top - tall / 2, wide, tall);
        }
    }
}
