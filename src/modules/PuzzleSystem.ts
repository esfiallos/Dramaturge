// src/modules/PuzzleSystem.ts
//
// Reglas de los acertijos: carga los datos, comprueba la respuesta, cuenta los
// intentos y devuelve el resultado al motor. No dibuja nada: eso es de PuzzleView.
//
//   ask (pantalla del acertijo) → verdict (pantalla de resolución) → close
//        ↑______ si falla y quedan intentos ______|

import { Character } from '../core/models/Character.ts';
import type { DramaturgeDB, PuzzleData, PuzzleHost } from '../core/database/db.ts';
import type { PuzzleResult } from '../core/EngineHooks.ts';
import type { GameState } from '../core/State.ts';

/** Índice de opción, texto o itemKey, según el tipo. `null`: el jugador no respondió. */
export type PuzzleAnswer = number | string | null;

/** Sprites de quien acompaña el acertijo, sin extensión. `null` si no hay imagen. */
export type HostSprites = Record<keyof PuzzleHost['poses'], string | null>;

export interface Verdict {
    passed: boolean;
    /** Puntos ganados; 0 si falló. */
    score: number;
    /** Intentos que quedan tras un fallo. */
    attemptsLeft: number;
}

export interface PuzzleView {
    ask(puzzle: PuzzleData, inventory: string[], host: HostSprites): Promise<PuzzleAnswer>;
    /** Resuelve true si el jugador quiere volver a intentarlo. */
    showVerdict(verdict: Verdict, host: HostSprites): Promise<boolean>;
    /** Vuelve a la escena; resuelve cuando ya es visible. */
    close(): Promise<void>;
    /** La partida se descartó: cierra sin resolver. */
    cancel(): void;
}

const normalize = (text: unknown) => String(text).trim().toLocaleLowerCase('es')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function isCorrect(puzzle: PuzzleData, answer: PuzzleAnswer): boolean {
    if (answer === null) return false;
    switch (puzzle.type) {
        case 'MULTIPLE_CHOICE': return answer === puzzle.answer;
        case 'FREE_TEXT':       return normalize(answer) === normalize(puzzle.answer);
        case 'INVENTORY':       return answer === puzzle.requiredItem;
    }
}

export class PuzzleSystem {
    readonly #db: DramaturgeDB;
    readonly #view: PuzzleView;
    readonly #defaultHost: PuzzleHost;
    readonly #getState: () => GameState;

    constructor(db: DramaturgeDB, view: PuzzleView, defaultHost: PuzzleHost, getState: () => GameState) {
        this.#db = db;
        this.#view = view;
        this.#defaultHost = defaultHost;
        this.#getState = getState;
    }

    /** Se inyecta como `engine.puzzleResolver`. */
    async open(puzzleId: string): Promise<PuzzleResult> {
        const puzzle = await this.#db.puzzles.get(puzzleId);
        if (!puzzle) {
            console.error(`[PuzzleSystem] Puzzle "${puzzleId}" no encontrado en DB.`);
            return { passed: false, score: 0 };
        }

        const host = await this.#loadHost(puzzle);
        let attemptsLeft = Math.max(1, puzzle.attempts ?? 1);
        let passed = false;
        let retry = true;

        while (retry) {
            const answer = await this.#view.ask(puzzle, [...this.#getState().inventory], host);
            passed = isCorrect(puzzle, answer);
            // Rendirse cierra el acertijo: no tiene sentido ofrecer otro intento.
            attemptsLeft = answer === null ? 0 : attemptsLeft - 1;
            retry = await this.#view.showVerdict(
                { passed, score: passed ? Number(puzzle.score) || 0 : 0, attemptsLeft: passed ? 0 : attemptsLeft }, host);
        }

        await this.#view.close();
        return { passed, score: passed ? Number(puzzle.score) || 0 : 0 };
    }

    cancel(): void {
        this.#view.cancel();
    }

    async #loadHost(puzzle: PuzzleData): Promise<HostSprites> {
        const host = puzzle.host ?? this.#defaultHost;
        const data = await this.#db.characters.get(host.character);
        if (!data) console.warn(`[PuzzleSystem] Personaje "${host.character}" no encontrado; el acertijo irá sin retrato.`);
        const character = data && new Character(data);
        const sprite = (pose: string) => {
            try {
                return character?.getSprite(pose) ?? null;
            } catch (error) {
                console.warn(error instanceof Error ? error.message : error);
                return null;
            }
        };
        return { thinking: sprite(host.poses.thinking), pass: sprite(host.poses.pass), fail: sprite(host.poses.fail) };
    }
}
