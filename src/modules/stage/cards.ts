// src/modules/stage/cards.ts — tarjetas de presentación y avisos de la escena.

import { TIMING } from './presets.ts';

export interface CardContent {
    kind: 'character' | 'place';
    title: string;
    /** El título de un personaje («Chef genio») o la frase de un lugar. */
    detail: string;
}

/** Cuánto se ve una tarjeta si el guion no lo dice: lo que se tarda en leerla. */
export const cardMs = ({ title, detail }: CardContent) => TIMING.cardBase + (title.length + detail.length) * TIMING.cardLetter;

function line(className: string, text: string): HTMLElement {
    const element = document.createElement('p');
    element.className = className;
    element.textContent = text;
    return element;
}

/** Entra y sale según `--shown`, de 0 a 1. */
export class Card {
    readonly element = document.createElement('div');
    shown = 0;

    constructor({ kind, title, detail }: CardContent) {
        this.element.className = `scene-card scene-card--${kind}`;
        this.element.setAttribute('role', 'status');
        const lines = [line('scene-card__title', title)];
        // El título del personaje va encima del nombre; la frase del lugar, debajo.
        if (detail) lines[kind === 'character' ? 'unshift' : 'push'](line('scene-card__detail', detail));
        this.element.append(...lines);
        this.apply();
    }

    readonly apply = () => { this.element.style.setProperty('--shown', String(this.shown)); };
}

/** Opacidad de un aviso a los `ms` de aparecer. */
export function noticeOpacity(ms: number): number {
    return Math.max(0, Math.min(1, ms / 250, (TIMING.notice - ms) / 400));
}
