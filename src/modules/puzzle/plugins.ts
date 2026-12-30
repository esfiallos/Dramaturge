// src/modules/puzzle/plugins.ts — piezas y respuestas propias de la novela.
//
// Se registran desde `src/extensions/`. A partir de ahí aparecen en el editor,
// se revisan, se traducen y se juegan como las del motor. Guía: docs/EXTENSIONES.md.

import type { FlagValue } from '../../core/State.ts';
import type { TextMap } from '../../core/texts.ts';
import { ANSWERS, type Entry, PIECES } from './catalog.ts';

/** Lo único que un acertijo propio ve de la partida. */
export interface PuzzleTools {
    inventory: readonly string[];
    flags: Readonly<Record<string, FlagValue>>;
    /** Un sonido de `assets/audio/se/`. */
    playSound(name: string, volume?: number): void;
}

/** `error`: así no se puede jugar. `warning`: conviene mirarlo. */
type Report = (message: string, severity?: 'error' | 'warning') => void;

interface Plugin<S> extends Entry<S> {
    /** Qué le falta para poder jugarse. */
    check?(spec: S, report: Report): void;
    /** Copia con los textos que lee el jugador pasados por `map`. */
    texts?(spec: S, map: TextMap): S;
}

export interface PiecePlugin<S extends { type: string }> extends Plugin<S> {
    draw(spec: S, tools: PuzzleTools): HTMLElement;
}

export interface AnswerPlugin<S extends { type: string }, A> extends Plugin<S> {
    isCorrect(spec: S, answer: A): boolean;
    /** Llama a `set` en cada cambio: con la respuesta, o con null si aún no está completa. */
    draw(spec: S, tools: PuzzleTools & { set(answer: A | null): void }): HTMLElement;
}

export const customPieces  = new Map<string, PiecePlugin<any>>();
export const customAnswers = new Map<string, AnswerPlugin<any, any>>();

function add<P>(type: string, plugin: P, catalog: object, registry: Map<string, P>): void {
    if (Object.hasOwn(catalog, type)) throw new Error(`Ya hay un tipo de acertijo "${type}".`);
    registry.set(type, plugin);
    Object.assign(catalog, { [type]: plugin });
}

/** Algo nuevo que ver en el enunciado. */
export function registerPiece<S extends { type: string }>(type: string, plugin: PiecePlugin<S>): void {
    add(type, plugin, PIECES, customPieces);
}

/** Una forma nueva de responder. */
export function registerAnswer<S extends { type: string }, A>(type: string, plugin: AnswerPlugin<S, A>): void {
    add(type, plugin, ANSWERS, customAnswers);
}
