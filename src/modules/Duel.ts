// src/modules/Duel.ts — cómo avanza un duelo: rondas, tiempo y reintentos. Puro: sin DOM ni relojes.
//
// Quien lo dibuja (`DuelPanel`) le dice cuánto tiempo pasa con `tick` y qué se responde con `answer`.

import type { DuelSide } from '../core/parser/Instruction.ts';

export interface DuelRoundView {
    /** Lo que se lee: aquí está la pista. */
    text: string;
    attacker: DuelSide;
    sprites: Record<DuelSide, string | null>;
    /** Tiempo para responder. */
    ms: number;
    options: { text: string; ok: boolean }[];
}

export interface DuelQuestion {
    left: string;
    right: string;
    rounds: DuelRoundView[];
}

/**
 * - `intro`: entran los dos.
 * - `reading`: se lee el ataque; aún no hay opciones ni corre el tiempo.
 * - `asking`: hay que responder.
 * - `hit`: acierto, camino de la ronda siguiente.
 * - `failed`: se espera a que quiera intentarlo de nuevo.
 * - `won` y `over`: ganado, y ya se puede seguir con la historia.
 */
export type DuelPhase = 'intro' | 'reading' | 'asking' | 'hit' | 'failed' | 'won' | 'over';

const INTRO_MS = 1100;
const HIT_MS = 750;
const WON_MS = 1300;
/** Lo que se tarda en leer el ataque antes de que salgan las opciones. */
const readingMs = (text: string) => Math.min(2600, 650 + text.length * 28);

export class Duel {
    readonly #rounds: DuelRoundView[];
    readonly #random: () => number;
    #phase: DuelPhase = 'intro';
    #index = 0;
    /** Lo que lleva la fase. En `asking`, lo gastado del tiempo para responder. */
    #elapsed = 0;
    /** Posiciones de las opciones, barajadas: no basta con recordar dónde estaba la buena. */
    #order: number[] = [];
    #picked: number | null = null;

    constructor(rounds: DuelRoundView[], random: () => number = Math.random) {
        this.#rounds = rounds;
        this.#random = random;
        this.#shuffle();
    }

    get phase(): DuelPhase { return this.#phase; }
    get index(): number { return this.#index; }
    get round(): DuelRoundView { return this.#rounds[this.#index]; }
    get options(): { text: string; ok: boolean }[] { return this.#order.map((at) => this.round.options[at]); }
    /** La respuesta que se dio, en el orden en que se enseñan. Null si se acabó el tiempo. */
    get picked(): number | null { return this.#picked; }
    /** Tiempo que queda para responder, de 1 a 0. */
    get remaining(): number { return this.#phase === 'asking' ? Math.max(0, 1 - this.#elapsed / this.round.ms) : 1; }

    /** @param pace a qué ritmo corre el tiempo de respuesta: 0.5, el doble de tiempo; 0, sin límite */
    tick(ms: number, pace = 1): void {
        this.#elapsed += this.#phase === 'asking' ? ms * pace : ms;
        if (this.#elapsed < this.#duration()) return;
        switch (this.#phase) {
            case 'intro':   return this.#enter('reading');
            case 'reading': return this.#enter('asking');
            case 'asking':  return this.#enter('failed');
            case 'won':     return this.#enter('over');
            case 'hit':
                if (this.#index + 1 === this.#rounds.length) return this.#enter('won');
                return this.#start(this.#index + 1);
        }
    }

    answer(position: number): void {
        const option = this.options[position];
        if (this.#phase !== 'asking' || !option) return;
        this.#picked = position;
        this.#enter(option.ok ? 'hit' : 'failed');
    }

    /** Desde la primera ronda. */
    retry(): void {
        if (this.#phase === 'failed') this.#start(0);
    }

    #duration(): number {
        switch (this.#phase) {
            case 'intro':   return INTRO_MS;
            case 'reading': return readingMs(this.round.text);
            case 'asking':  return this.round.ms;
            case 'hit':     return HIT_MS;
            case 'won':     return WON_MS;
            default:        return Infinity;
        }
    }

    #start(index: number): void {
        this.#index = index;
        this.#picked = null;
        this.#shuffle();
        this.#enter('reading');
    }

    #enter(phase: DuelPhase): void {
        this.#phase = phase;
        this.#elapsed = 0;
    }

    #shuffle(): void {
        const order = this.round.options.map((_option, at) => at);
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(this.#random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
        }
        this.#order = order;
    }
}
