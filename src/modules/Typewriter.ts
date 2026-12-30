// src/modules/Typewriter.ts
//
// Escribe el texto carácter a carácter. El texto completo está colocado desde
// el principio, con lo que falta invisible: ninguna palabra salta de línea.

import { graphemes } from '../core/graphemes.ts';
import { parseMarkup, type Run } from '../core/markup.ts';
import { movingLetters, richText, styledSpan } from './richText.ts';

export { graphemes };

/** Velocidades que elige el jugador, en ms por carácter. */
export const TEXT_SPEEDS = Object.freeze({ slow: 48, normal: 30, fast: 15, instant: 0 });
export type TextSpeed = keyof typeof TEXT_SPEEDS;

/** Respiros tras la puntuación, en múltiplos del tiempo de un carácter. */
const COMMA_REST    = 5;
const SENTENCE_REST = 11;
/** `{lento}`: cada carácter tarda esto más. */
const SLOW_PACE     = 3;

/** Tras un tirón, el texto avanza como mucho esto en un fotograma. */
const MAX_FRAME_MS = 100;

/** En qué momento (ms) aparece cada carácter, con respiros tras la puntuación. `pace`: cuánto se alarga cada uno. */
export function revealTimes(chars: string[], normalMs: number, pace: (index: number) => number = () => 1): number[] {
    let time = 0;
    return chars.map((char, index) => {
        const charMs = normalMs * pace(index);
        time += charMs;
        const shownAt = time;
        // Solo al final de una palabra: ni en «3,5» ni entre los puntos de «...».
        if (/\s/.test(chars[index + 1] ?? '')) {
            if (/[.!?…]/.test(char)) time += charMs * SENTENCE_REST;
            else if (/[,;:—]/.test(char)) time += charMs * COMMA_REST;
        }
        return shownAt;
    });
}

/** Cuándo aparece cada carácter de un texto con pausas y tramos lentos, y cuándo acaba. */
export function schedule(runs: Pick<Run, 'text' | 'style' | 'pause'>[], charMs: number): { times: number[]; end: number } {
    const chars: string[] = [];
    const slow: boolean[] = [];
    /** Antes de qué carácter se detiene, y cuánto (ms). */
    const pauses = new Map<number, number>();
    for (const { text, style, pause } of runs) {
        if (pause !== undefined) pauses.set(chars.length, (pauses.get(chars.length) ?? 0) + pause * 1000);
        for (const char of graphemes(text)) {
            chars.push(char);
            slow.push(Boolean(style.slow));
        }
    }
    let waited = 0;
    const times = revealTimes(chars, charMs, (index) => (slow[index] ? SLOW_PACE : 1))
        .map((time, index) => time + (waited += pauses.get(index) ?? 0));
    return { times, end: (times.at(-1) ?? 0) + (pauses.get(chars.length) ?? 0) };
}

/** Un tramo con su estilo, ya colocado. */
interface Stretch {
    size: number;
    /** Cuántos caracteres hay antes de él. */
    start: number;
    /** Deja a la vista sus primeros caracteres. */
    show: (count: number) => void;
}

export class Typewriter {
    charMs: number = TEXT_SPEEDS.normal;
    /** Cuánto se alarga lo que elige el jugador; 1, nada. */
    drag = 1;

    #frame = 0;
    #text  = '';
    /** Lo colocado que aún se está escribiendo. */
    #stretches: Stretch[] = [];
    #onDone: (() => void) | null = null;

    constructor(private element: HTMLElement) {}

    /** Escribe en otro sitio desde ahora. Lo que había en el anterior se queda. */
    into(element: HTMLElement): void {
        cancelAnimationFrame(this.#frame);
        this.#onDone = null;
        this.element = element;
    }

    /** true mientras quedan caracteres por aparecer. */
    get isTyping(): boolean {
        return this.#onDone !== null;
    }

    /** Vacía el cuadro y abandona el texto en curso sin avisar. */
    clear(): void {
        cancelAnimationFrame(this.#frame);
        this.#onDone = null;
        this.#stretches = [];
        this.element.replaceChildren();
    }

    /** @param text puede llevar estilos: `{rojo}no{/rojo}` */
    type(text: string, onDone: () => void): void {
        this.clear();
        this.#text   = text;
        this.#onDone = onDone;
        if (this.charMs <= 0) {
            this.finish();
            return;
        }

        const { runs } = parseMarkup(text);
        this.#stretches = this.#lay(runs);
        const { times, end } = schedule(runs, this.charMs * this.drag);

        let count = 0, elapsed = 0;
        let last: number | null = null;
        const tick = (now: number) => {
            elapsed += Math.min(now - (last ?? now), MAX_FRAME_MS);
            last = now;
            const before = count;
            while (count < times.length && times[count] <= elapsed) count++;
            if (elapsed >= end) {
                this.finish();
                return;
            }
            for (const { size, start, show } of this.#stretches) {
                if (count > start && before < start + size && count !== before) show(count - start);
            }
            this.#frame = requestAnimationFrame(tick);
        };
        this.#frame = requestAnimationFrame(tick);
    }

    /** Coloca el texto entero, invisible. */
    #lay(runs: Run[]): Stretch[] {
        let start = 0;
        return runs.filter(({ pause }) => pause === undefined).map((run) => {
            const chars = graphemes(run.text);
            const place = (show: Stretch['show']): Stretch => {
                start += chars.length;
                return { size: chars.length, start: start - chars.length, show };
            };
            if (run.isBreak) {
                this.element.append(document.createElement('br'));
                return place(() => {});
            }
            const span = styledSpan(run.style);
            this.element.append(span);
            if (run.style.motion) {
                const { nodes, letters } = movingLetters(run.text, start);
                for (const letter of letters) letter.style.visibility = 'hidden';
                span.append(...nodes);
                return place((count) => { for (const letter of letters.slice(0, count)) letter.style.visibility = ''; });
            }
            const shown  = document.createElement('span');
            const hidden = document.createElement('span');
            hidden.style.visibility = 'hidden';
            hidden.textContent = run.text;
            span.append(shown, hidden);
            return place((count) => {
                shown.textContent  = chars.slice(0, count).join('');
                hidden.textContent = chars.slice(count).join('');
            });
        });
    }

    /** Muestra el texto completo y avisa. */
    finish(): void {
        const done = this.#onDone;
        if (!done) return;
        cancelAnimationFrame(this.#frame);
        this.#onDone = null;
        // Lo que ya se movía sigue donde iba: volver a pintarlo daría un salto.
        if (this.#stretches.length) for (const { size, show } of this.#stretches) show(size);
        else this.element.replaceChildren(...richText(this.#text, true));
        this.#stretches = [];
        done();
    }
}
