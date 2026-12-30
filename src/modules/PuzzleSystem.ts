// src/modules/PuzzleSystem.ts
//
// Reglas de los acertijos: carga el archivo, comprueba la respuesta, cuenta
// intentos y pistas, y devuelve el resultado al motor. No dibuja nada: eso es de PuzzleView.
//
//   ask (pantalla del acertijo) → verdict (pantalla de resolución) → close
//        ↑______ si falla y quedan intentos ______|

import { Character } from '../core/models/Character.ts';
import type { GameContent } from '../core/content.ts';
import type { PuzzleResult } from '../core/EngineHooks.ts';
import type { GameState } from '../core/State.ts';
import { isCorrect } from './puzzle/answers.ts';
import { t } from '../core/i18n.ts';
import { type ItemData, lookUp } from '../core/items.ts';
import { mapPuzzle } from './puzzle/texts.ts';
import type { PuzzleTools } from './puzzle/plugins.ts';
import { loadPuzzle } from './puzzle/load.ts';
import { type PuzzleAnswer, type PuzzleData, type PuzzleHost, scoreWith } from './puzzle/types.ts';

/** Sprites de quien acompaña el acertijo, sin extensión. `null` si no hay imagen. */
export type HostSprites = Record<keyof PuzzleHost['poses'], string | null>;

export interface Verdict {
    passed: boolean;
    /** Puntos ganados; 0 si falló. */
    score: number;
    /** Puntos que lleva la partida, con estos. */
    total: number;
    /** Tras un fallo que ha rebajado el premio, lo que vale ahora. */
    worth?: number;
    /** Intentos que quedan tras un fallo; `Infinity` si no hay límite. */
    attemptsLeft: number;
    /** Es de historia y no ha acertado: solo queda volver a intentarlo. */
    mustRetry?: boolean;
    /** Por qué era esa la respuesta o, al fallar, qué pasa con lo que presentó. */
    explanation?: string;
}

/** Lo que la pantalla necesita de la partida. */
export interface PuzzleSession {
    inventory: string[];
    /** Lo que lleva, con nombre e imagen. */
    items: ItemData[];
    /** Es de historia: no se puede dejar. */
    mustSolve: boolean;
    flags: PuzzleTools['flags'];
    playSound: PuzzleTools['playSound'];
    host: HostSprites;
    hintsOpened: number;
    /** Fallos en este acertijo, en toda la partida. */
    fails: number;
    /** Monedas que se llevan. */
    coins: number;
    /** Abre la siguiente pista y la paga. */
    onHint: () => void;
    /** Vuelve tras un fallo: se conserva lo que había en pantalla. */
    retry: boolean;
}

export interface PuzzleView {
    ask(puzzle: PuzzleData, session: PuzzleSession): Promise<PuzzleAnswer>;
    /** Resuelve true si el jugador quiere volver a intentarlo. */
    showVerdict(verdict: Verdict, host: HostSprites): Promise<boolean>;
    /** Vuelve a la escena; resuelve cuando ya es visible. */
    close(): Promise<void>;
    /** La partida se descartó: cierra sin resolver. */
    cancel(): void;
}

/** Pedir algo que no lleva lo dejaría encerrado para siempre: entonces se puede dejar. */
function canSolve({ id, answer }: PuzzleData, state: GameState): boolean {
    if (answer.type !== 'item' || state.hasItem(answer.item)) return true;
    console.warn(`[PuzzleSystem] ${id} es de historia y pide "${answer.item}", que el jugador no lleva: se le deja seguir.`);
    return false;
}

const replyTo = (spec: PuzzleData['answer'], answer: PuzzleAnswer): string | undefined =>
    (spec.type === 'item' ? spec.replies?.find(({ item }) => item === answer)?.text : undefined);

export class PuzzleSystem {
    readonly #characters: GameContent['characters'];
    readonly #items: GameContent['items'];
    readonly #view: PuzzleView;
    readonly #defaultHost: PuzzleHost;
    readonly #getState: () => GameState;
    readonly #playSound: PuzzleTools['playSound'];
    readonly #load: (id: string) => Promise<PuzzleData>;
    /** Cambia al cancelar: lo que estaba cargando ya no se abre. */
    #run = 0;

    constructor({ characters, items }: Pick<GameContent, 'characters' | 'items'>, view: PuzzleView, defaultHost: PuzzleHost, getState: () => GameState, load = loadPuzzle,
        playSound: PuzzleTools['playSound'] = () => {}) {
        this.#characters = characters;
        this.#items = items;
        this.#view = view;
        this.#defaultHost = defaultHost;
        this.#getState = getState;
        this.#load = load;
        this.#playSound = playSound;
    }

    /** Se inyecta como `engine.puzzleResolver`. */
    async open(puzzleId: string): Promise<PuzzleResult> {
        const run = this.#run;
        const state = this.#getState();
        let puzzle: PuzzleData;
        try {
            puzzle = mapPuzzle(await this.#load(puzzleId), t);
        } catch (error) {
            console.error('[PuzzleSystem]', (error as Error).message);
            return { passed: false, score: 0 };
        }
        const [host, items] = await Promise.all([this.#loadHost(puzzle), lookUp(state.inventory, this.#items)]);
        if (run !== this.#run) return { passed: false, score: 0 };

        const mustSolve = Boolean(puzzle.required) && canSolve(puzzle, state);
        let attemptsLeft = mustSolve ? Infinity : Math.max(1, puzzle.attempts ?? Infinity);
        let passed = false;
        let score = 0;
        let retry = false;
        const worth = () => scoreWith(puzzle, state.hintsOpened[puzzleId] ?? 0, state.puzzleFails[puzzleId] ?? 0);

        do {
            const answer = await this.#view.ask(puzzle, {
                inventory: [...state.inventory], items, mustSolve, flags: { ...state.flags }, playSound: this.#playSound, host, retry,
                hintsOpened: state.hintsOpened[puzzleId] ?? 0,
                fails: state.puzzleFails[puzzleId] ?? 0,
                coins: state.coins,
                onHint: () => {
                    state.coins -= puzzle.hintCoins ?? 0;
                    state.hintsOpened[puzzleId] = (state.hintsOpened[puzzleId] ?? 0) + 1;
                },
            });
            passed = isCorrect(puzzle.answer, answer);
            const before = worth();
            score = passed ? before : 0;
            // Dejarlo no es fallar: no rebaja el premio.
            if (!passed && answer !== null) state.puzzleFails[puzzleId] = (state.puzzleFails[puzzleId] ?? 0) + 1;
            // Rendirse cierra el acertijo: no tiene sentido ofrecer otro intento.
            attemptsLeft = passed || answer === null ? 0 : attemptsLeft - 1;
            const explanation = passed ? puzzle.explanation : replyTo(puzzle.answer, answer);
            retry = await this.#view.showVerdict(
                {
                    passed, score, total: state.score + score, attemptsLeft,
                    ...(worth() < before && { worth: worth() }),
                    ...(!passed && mustSolve && { mustRetry: true }),
                    ...(explanation && { explanation }),
                }, host);
        } while (retry);

        await this.#view.close();
        return { passed, score };
    }

    cancel(): void {
        this.#run++;
        this.#view.cancel();
    }

    async #loadHost(puzzle: PuzzleData): Promise<HostSprites> {
        const host = puzzle.host ?? this.#defaultHost;
        const data = await this.#characters.get(host.character);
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
