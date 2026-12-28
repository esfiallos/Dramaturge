// src/modules/stage/moods.ts — emociones: cambian la luz, los bordes y el pulso de la escena hasta quitarlas.

import type { Mood } from '../../core/parser/Instruction.ts';
import type { Director } from './Director.ts';
import { SADNESS_DRAG, TIMING } from './presets.ts';
import type { Stage } from './Stage.ts';

export const MOODS: readonly Mood[] = ['joy', 'sadness', 'anxiety'];
/** Cuánto hay de cada una, de 0 a 1: al cambiar, una se va mientras llega la otra. */
export type MoodLevels = Record<Mood, number>;

/** Lo que una emoción le hace a la imagen. */
export interface Unrest {
    /** Temblor y desdoblamiento, en fracciones del alto de la pantalla. */
    x: number;
    y: number;
    split: number;
    zoom: number;
    /** Velocidad del fondo vivo: 1, la normal. */
    pace: number;
}

export const CALM: Readonly<Unrest> = Object.freeze({ x: 0, y: 0, split: 0, zoom: 1, pace: 1 });

export interface MoodLook extends Unrest {
    saturate: number;
    brightness: number;
    contrast: number;
    /** Opacidad de la luz cálida, de los bordes fríos y de los bordes que laten. */
    glow: number;
    gloom: number;
    pulse: number;
}

const wave = (seconds: number, period: number, phase = 0) => Math.sin(seconds / period * 2 * Math.PI + phase);

/** Segundos entre latidos. Dos golpes suaves en cada uno: lejos de los tres destellos por segundo que marean. */
const BEAT = 1;
/** Latido, de 0 a 1: un golpe fuerte y otro más flojo. */
export function heartbeat(seconds: number): number {
    const at = (seconds % BEAT) / BEAT;
    const bump = (center: number, width: number) => Math.exp(-(((at - center) / width) ** 2));
    return Math.min(bump(0.16, 0.07) + 0.6 * bump(0.42, 0.08), 1);
}

export function moodLook({ joy, sadness, anxiety }: MoodLevels, seconds: number): MoodLook {
    const beat = heartbeat(seconds);
    return {
        saturate:   1 + 0.28 * joy - 0.68 * sadness - 0.25 * anxiety,
        brightness: 1 + 0.07 * joy - 0.2 * sadness - 0.06 * anxiety,
        contrast:   1 + 0.14 * anxiety,
        glow:  joy * (0.88 + 0.12 * wave(seconds, 5)),
        gloom: sadness * (0.92 + 0.08 * wave(seconds, 9)),
        pulse: anxiety * (0.5 + 0.5 * beat),
        // Periodos que no encajan: tiembla sin ritmo.
        x: anxiety * 0.0016 * (wave(seconds, 0.13) + wave(seconds, 0.31, 1)),
        y: anxiety * 0.0013 * (wave(seconds, 0.17, 2) + wave(seconds, 0.29)),
        split: anxiety * (0.0035 + 0.0055 * beat),
        zoom:  1 + anxiety * 0.014 * beat,
        pace:  1 - 0.6 * sadness + 0.8 * anxiety,
    };
}

const SPARKS = 34;
/** Un destello que sube despacio. Posición en porcentaje de la pantalla. */
export function sparkAt(index: number, seconds: number): { x: number; y: number; alpha: number } {
    const own = (seed: number) => { const n = Math.sin((index + 1) * seed) * 43758.5; return n - Math.floor(n); };
    const life = (seconds / (7 + own(12.9) * 7) + own(78.2)) % 1;
    return {
        x: own(37.7) * 100 + 2 * wave(seconds, 5 + own(5.1) * 4, index),
        y: 105 - life * 95,
        alpha: Math.sin(life * Math.PI) * (0.75 + 0.25 * wave(seconds, 1.7 + own(9.3), index)),
    };
}

export class MoodLayer {
    readonly element = document.createElement('div');
    readonly #levels: MoodLevels = { joy: 0, sadness: 0, anxiety: 0 };
    readonly #sparks: HTMLElement[];
    readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
    #mood: Mood | null = null;
    #fade: number = TIMING.mood;
    #seconds = 0;
    #stop: (() => void) | null = null;

    constructor(readonly canvas: HTMLElement, readonly stage: Stage, readonly director: Director) {
        this.element.id = 'scene-mood';
        this.element.innerHTML = `<div class="mood__glow"></div><div class="mood__sparks">${'<i></i>'.repeat(SPARKS)}</div>
            <div class="mood__gloom"></div><div class="mood__pulse"></div>`;
        this.#sparks = [...this.element.querySelectorAll('i')];
        this.element.hidden = true;
    }

    /** La emoción que manda desde ahora; null vuelve a la calma. `ms`: lo que tarda en notarse del todo. */
    set(mood: Mood | null, ms: number = TIMING.mood): void {
        this.#mood = mood;
        this.#fade = ms;
        this.stage.drag = mood === 'sadness' ? SADNESS_DRAG : 1;
        if (!mood && !this.#stop) return;
        this.element.hidden = false;
        this.#stop ??= this.director.loop((seconds) => this.#step(seconds));
        if (ms === 0) this.#step(0);
    }

    #step(seconds: number): void {
        this.#seconds += seconds;
        const change = this.#fade > 0 ? seconds * 1000 / this.#fade : 1;
        for (const mood of MOODS) {
            const level = this.#levels[mood] + (mood === this.#mood ? change : -change);
            this.#levels[mood] = Math.min(Math.max(level, 0), 1);
        }
        if (!this.#mood && MOODS.every((mood) => this.#levels[mood] === 0)) return this.clear();
        this.#apply();
    }

    #apply(): void {
        const look = moodLook(this.#levels, this.#seconds);
        if (this.#calm.matches) Object.assign(look, { x: 0, y: 0, zoom: 1, split: this.#levels.anxiety * 0.005 });
        this.canvas.style.filter = `saturate(${look.saturate.toFixed(3)}) brightness(${look.brightness.toFixed(3)}) contrast(${look.contrast.toFixed(3)})`;
        this.stage.setUnrest(look);
        for (const name of ['glow', 'gloom', 'pulse'] as const) this.element.style.setProperty(`--${name}`, look[name].toFixed(3));
        if (this.#levels.joy > 0) this.#sparks.forEach((spark, i) => {
            const { x, y, alpha } = sparkAt(i, this.#seconds);
            spark.style.transform = `translate(${x.toFixed(2)}cqw, ${y.toFixed(2)}cqh)`;
            spark.style.opacity = Math.max(alpha, 0).toFixed(2);
        });
    }

    /** Vuelve a la calma de golpe. */
    clear(): void {
        this.#stop?.();
        this.#stop = null;
        this.#mood = null;
        this.#seconds = 0;
        for (const mood of MOODS) this.#levels[mood] = 0;
        this.canvas.style.filter = '';
        this.stage.drag = 1;
        this.stage.setUnrest(CALM);
        this.element.hidden = true;
    }
}
