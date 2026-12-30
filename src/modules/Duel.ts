// src/modules/Duel.ts — cómo avanza un duelo: rondas, tiempo, reacciones y recuento. Puro: sin DOM ni relojes.
//
// Quien lo dibuja (`DuelPanel`) le dice cuánto tiempo pasa con `tick`, qué se responde
// con `answer` y cuándo se ha leído cada línea con `nextLine`.

import type { DuelSide } from '../core/parser/Instruction.ts';

/** Algo que se lee entre preguntas, sin límite de tiempo. */
export interface DuelLineView {
    /** Null en la narración. */
    speaker: string | null;
    text: string;
    /** El gesto con el que habla, si es uno de los dos rivales. */
    look?: { side: DuelSide; sprite: string | null };
    /** Al empezar a leerla: su voz y el historial. */
    onShow?: () => void;
}

export interface DuelRoundView {
    /** Lo que se lee: aquí está la pista. */
    text: string;
    attacker: DuelSide;
    sprites: Record<DuelSide, string | null>;
    /** Tiempo para responder. */
    ms: number;
    options: { text: string; ok: boolean }[];
    /** Lo que se cuenta después, según cómo salga, y lo que se cuenta siempre. */
    hit?: DuelLineView[];
    miss?: DuelLineView[];
    after?: DuelLineView[];
}

export interface DuelQuestion {
    left: string;
    right: string;
    /** Cómo entran, y con qué gesto recibe cada uno lo bueno y lo malo. */
    sprites: Record<DuelSide, string | null>;
    reactions: Record<DuelSide, { ok: string | null; fail: string | null }>;
    /** Lo que se lee antes de la primera ronda. No se repite al reintentar. */
    before?: DuelLineView[];
    rounds: DuelRoundView[];
}

/**
 * - `enter`: entran los dos.
 * - `talk`: se lee `line`; espera al jugador.
 * - `announce`: se anuncia la ronda.
 * - `reading`: se lee el ataque; aún no hay opciones ni corre el tiempo.
 * - `asking`: hay que responder.
 * - `answered`: la respuesta se queda un momento a la vista.
 * - `react`: la escena enseña cómo ha salido.
 * - `tally`: recuento de rondas.
 * - `won` y `over`: ganado, y ya se puede seguir con la historia.
 * - `lost`: perdido; espera a que quiera intentarlo de nuevo.
 */
export type DuelPhase = 'enter' | 'talk' | 'announce' | 'reading' | 'asking' | 'answered' | 'react' | 'tally' | 'won' | 'lost' | 'over';

const PHASE_MS: Partial<Record<DuelPhase, number>> = { enter: 1000, announce: 1500, answered: 750, react: 1900, won: 2400 };
/** Lo que tarda en salir cada ronda en el recuento. */
export const TALLY_STEP_MS = 550;
/** Lo que se tarda en leer el ataque antes de que salgan las opciones. */
const readingMs = (text: string) => Math.min(2600, 650 + text.length * 28);

/** Más de la mitad: 2 de 3, 3 de 5. */
export const roundsToWin = (total: number): number => Math.floor(total / 2) + 1;

export class Duel {
    readonly #rounds: DuelRoundView[];
    readonly #random: () => number;
    #phase: DuelPhase = 'enter';
    #index = 0;
    /** Lo que lleva la fase. En `asking`, lo gastado del tiempo para responder. */
    #elapsed = 0;
    /** Posiciones de las opciones, barajadas: no basta con recordar dónde estaba la buena. */
    #order: number[] = [];
    #picked: number | null = null;
    #results: boolean[] = [];
    #lines: DuelLineView[];
    #afterLines: () => void;

    constructor(rounds: DuelRoundView[], before: DuelLineView[] = [], random: () => number = Math.random) {
        this.#rounds = rounds;
        this.#random = random;
        this.#lines = [...before];
        this.#afterLines = () => this.#start(0);
        this.#shuffle();
    }

    get phase(): DuelPhase { return this.#phase; }
    get index(): number { return this.#index; }
    get round(): DuelRoundView { return this.#rounds[this.#index]; }
    get options(): { text: string; ok: boolean }[] { return this.#order.map((at) => this.round.options[at]); }
    /** La respuesta que se dio, en el orden en que se enseñan. Null si se acabó el tiempo. */
    get picked(): number | null { return this.#picked; }
    /** Cómo ha salido cada ronda jugada. */
    get results(): readonly boolean[] { return this.#results; }
    get wins(): number { return this.#results.filter(Boolean).length; }
    get needed(): number { return roundsToWin(this.#rounds.length); }
    /** Lo que se está leyendo, en `talk`. */
    get line(): DuelLineView | null { return this.#phase === 'talk' ? this.#lines[0] : null; }
    /** Tiempo que queda para responder, de 1 a 0. */
    get remaining(): number {
        if (this.#phase === 'answered') return this.#left;
        return this.#phase === 'asking' ? Math.max(0, 1 - this.#elapsed / this.round.ms) : 1;
    }
    #left = 1;

    /** @param pace a qué ritmo corre el tiempo de respuesta: 0.5, el doble de tiempo; 0, sin límite */
    tick(ms: number, pace = 1): void {
        this.#elapsed += this.#phase === 'asking' ? ms * pace : ms;
        if (this.#elapsed < this.#duration()) return;
        switch (this.#phase) {
            case 'enter':    return this.#talk();
            case 'announce': return this.#enter('reading');
            case 'reading':  return this.#enter('asking');
            case 'asking':   return this.#settle(null);
            case 'answered': return this.#enter('react');
            case 'react':    return this.#tellRound();
            case 'tally':    return this.#enter(this.wins >= this.needed ? 'won' : 'lost');
            case 'won':      return this.#enter('over');
        }
    }

    answer(position: number): void {
        if (this.#phase === 'asking' && this.options[position]) this.#settle(position);
    }

    /** La línea ya se ha leído. */
    nextLine(): void {
        if (this.#phase !== 'talk') return;
        this.#lines.shift();
        this.#talk();
    }

    /** Desde la primera ronda. */
    retry(): void {
        if (this.#phase !== 'lost') return;
        this.#results = [];
        this.#start(0);
    }

    #duration(): number {
        switch (this.#phase) {
            case 'reading': return readingMs(this.round.text);
            case 'asking':  return this.round.ms;
            case 'tally':   return 1100 + TALLY_STEP_MS * this.#rounds.length;
            default:        return PHASE_MS[this.#phase] ?? Infinity;
        }
    }

    #settle(position: number | null): void {
        this.#left = this.remaining;
        this.#picked = position;
        this.#results.push(position !== null && this.options[position].ok);
        this.#enter('answered');
    }

    #tellRound(): void {
        const { hit, miss, after } = this.round;
        this.#lines = [...(this.#results.at(-1) ? hit : miss) ?? [], ...after ?? []];
        const next = this.#index + 1;
        this.#afterLines = () => (next === this.#rounds.length ? this.#enter('tally') : this.#start(next));
        this.#talk();
    }

    #talk(): void {
        if (this.#lines.length) this.#enter('talk');
        else this.#afterLines();
    }

    #start(index: number): void {
        this.#index = index;
        this.#picked = null;
        this.#shuffle();
        this.#enter('announce');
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
