// src/modules/Typewriter.ts
//
// Escribe el texto carácter a carácter. El texto completo está colocado desde
// el principio, con lo que falta invisible: ninguna palabra salta de línea.

import { parseMarkup } from '../core/markup.ts';
import { richText, styledSpan } from './richText.ts';

/** Velocidades que elige el jugador, en ms por carácter. */
export const TEXT_SPEEDS = Object.freeze({ slow: 48, normal: 30, fast: 15, instant: 0 });
export type TextSpeed = keyof typeof TEXT_SPEEDS;

/** Respiros tras la puntuación, en múltiplos del tiempo de un carácter. */
const COMMA_REST    = 5;
const SENTENCE_REST = 11;

/** Tras un tirón, el texto avanza como mucho esto en un fotograma. */
const MAX_FRAME_MS = 100;

const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });

/** Separa en caracteres visibles: un emoji o una letra con tilde cuentan como uno. */
export function graphemes(text: string): string[] {
    return Array.from(segmenter.segment(text), ({ segment }) => segment);
}

/** En qué momento (ms) aparece cada carácter, con respiros tras la puntuación. */
export function revealTimes(chars: string[], charMs: number): number[] {
    let time = 0;
    return chars.map((char, index) => {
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

/** Un tramo con su estilo: lo ya escrito y lo que falta. */
interface Stretch {
    chars: string[];
    /** Cuántos caracteres hay antes de él. */
    start: number;
    shown: HTMLSpanElement;
    hidden: HTMLSpanElement;
}

export class Typewriter {
    charMs: number = TEXT_SPEEDS.normal;
    /** Cuánto se alarga lo que elige el jugador; 1, nada. */
    drag = 1;

    #frame = 0;
    #text  = '';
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

        const stretches = this.#lay(text);
        const chars = stretches.flatMap((stretch) => stretch.chars);
        const times = revealTimes(chars, this.charMs * this.drag);

        let count = 0, elapsed = 0;
        let last: number | null = null;
        const tick = (now: number) => {
            elapsed += Math.min(now - (last ?? now), MAX_FRAME_MS);
            last = now;
            const before = count;
            while (count < chars.length && times[count] <= elapsed) count++;
            if (count === chars.length) {
                this.finish();
                return;
            }
            for (const { chars: own, start, shown, hidden } of stretches) {
                if (count <= start || before >= start + own.length || count === before) continue;
                shown.textContent  = own.slice(0, count - start).join('');
                hidden.textContent = own.slice(count - start).join('');
            }
            this.#frame = requestAnimationFrame(tick);
        };
        this.#frame = requestAnimationFrame(tick);
    }

    /** Coloca el texto entero, invisible. */
    #lay(text: string): Stretch[] {
        let start = 0;
        return parseMarkup(text).runs.map((run) => {
            const span   = styledSpan(run.style);
            const shown  = document.createElement('span');
            const hidden = document.createElement('span');
            hidden.style.visibility = 'hidden';
            hidden.textContent = run.text;
            span.append(shown, hidden);
            this.element.append(span);
            const chars = graphemes(run.text);
            const stretch = { chars, start, shown, hidden };
            start += chars.length;
            return stretch;
        });
    }

    /** Muestra el texto completo y avisa. */
    finish(): void {
        const done = this.#onDone;
        if (!done) return;
        cancelAnimationFrame(this.#frame);
        this.#onDone = null;
        this.element.replaceChildren(...richText(this.#text));
        done();
    }
}
