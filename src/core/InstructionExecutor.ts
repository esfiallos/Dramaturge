// src/core/InstructionExecutor.ts
//
// Ejecuta instrucciones individuales del lenguaje Koedan.
//
// RESPONSABILIDAD:
//   Saber CÓMO ejecutar cada tipo de instrucción.
//   No sabe CUÁNDO ejecutar ni gestiona el flujo de avance — eso es Engine.
//
// RELACIÓN CON ENGINE:
//   Engine crea un InstructionExecutor en su constructor y le pasa un
//   objeto de hooks (EngineHooks) con las funciones que el ejecutor necesita
//   llamar de vuelta en el engine (bloquear, avanzar, notificar fin de texto).
//
// PARA AÑADIR UNA INSTRUCCIÓN NUEVA:
//   1. parser/Instruction.ts — interfaz de la instrucción
//   2. parser/Grammar.ts     — regex con named groups
//   3. parser/Parser.ts      — entrada en PARSE_RULES
//   4. Aquí                  — handler en #handlers (si falta, no compila)

import { Character } from './models/Character.ts';
import type { DramaturgeDB } from './database/db.ts';
import type { SpriteSlotState } from './State.ts';
import type {
    ComparisonOp,
    Condition,
    Instruction,
    InstructionHandlers,
    InstructionOf,
} from './parser/Instruction.ts';
import type {
    BacklogEntry,
    DispatchResult,
    EngineAudio,
    EngineHooks,
    EngineRenderer,
    PuzzleResult,
    SpriteSlot,
} from './EngineHooks.ts';

export type * from './EngineHooks.ts';

// ─── Utilidades de módulo ─────────────────────────────────────────────────────

const DEPLOYMENT_BASE_URL  = import.meta.env.BASE_URL;
const BACKLOG_MAX_ENTRIES  = 80;

function buildAssetUrl(relativePath: string): string {
    return `${DEPLOYMENT_BASE_URL}${relativePath.replace(/^\//, '')}`;
}

/** '2s', '500ms', '1.5s' → milisegundos */
function parseDurationToMs(durationString: string): number {
    if (durationString.endsWith('ms')) return parseInt(durationString);
    return Math.round(parseFloat(durationString) * 1000);
}

/** Convierte un valor a su tipo nativo para comparaciones de condiciones. */
function coerceToNativeType(rawValue: unknown): unknown {
    if (rawValue === 'true')  return true;
    if (rawValue === 'false') return false;
    const asNumber = Number(rawValue);
    return Number.isNaN(asNumber) ? rawValue : asNumber;
}

function compare(left: unknown, op: ComparisonOp, right: unknown): boolean {
    switch (op) {
        case '==': return left == right;
        case '!=': return left != right;
        case '>':  return Number(left) >  Number(right);
        case '<':  return Number(left) <  Number(right);
        case '>=': return Number(left) >= Number(right);
        case '<=': return Number(left) <= Number(right);
        default: {
            const unknownOp: never = op;
            console.warn(`[Executor] Operador desconocido: "${unknownOp as string}"`);
            return false;
        }
    }
}

// ─── InstructionExecutor ──────────────────────────────────────────────────────

export interface ExecutorDependencies {
    db: DramaturgeDB;
    renderer: EngineRenderer;
    audio: EngineAudio;
}

type HandlerResult = Promise<DispatchResult | void>;

/**
 * Ejecuta instrucciones individuales del lenguaje Koedan.
 *
 * Gestiona el estado visual de la escena: qué personajes están cargados,
 * qué slot ocupa cada uno, y el historial de diálogos (backlog).
 *
 * @example
 * const executor = new InstructionExecutor({ db, renderer, audio }, engineHooks);
 * await executor.dispatch(instruction);
 */
export class InstructionExecutor {

    // ── Dependencias externas ──────────────────────────────────────────────

    readonly #db: DramaturgeDB;
    readonly #renderer: EngineRenderer;
    readonly #audio: EngineAudio;
    readonly #hooks: EngineHooks;

    // ── Estado de escena ───────────────────────────────────────────────────

    /** Actores cargados en memoria. */
    #loadedCharacters = new Map<string, Character>();

    /** ActorId que ocupa cada slot de sprite en pantalla. */
    #occupiedSlots: Record<SpriteSlot, string | null> = { left: null, center: null, right: null };

    // ── Historial de diálogos ──────────────────────────────────────────────

    #backlog: BacklogEntry[] = [];

    // ── Tracking de modo de texto ──────────────────────────────────────────

    #lastRenderedTextMode: 'dialogue' | 'narrate' | null = null;

    constructor({ db, renderer, audio }: ExecutorDependencies, hooks: EngineHooks) {
        this.#db       = db;
        this.#renderer = renderer;
        this.#audio    = audio;
        this.#hooks    = hooks;
    }

    // ── API pública ────────────────────────────────────────────────────────

    /** El historial de diálogos. Engine lo expone hacia el exterior (MenuSystem). */
    get backlog(): BacklogEntry[] { return this.#backlog; }

    /** Personajes cargados en memoria. */
    get loadedCharacters(): Map<string, Character> { return this.#loadedCharacters; }

    /** Slots ocupados por actores. */
    get occupiedSlots(): Record<SpriteSlot, string | null> { return this.#occupiedSlots; }

    /**
     * Limpia el estado de escena para una partida nueva.
     * Llamar desde Engine.reset().
     */
    reset(): void {
        this.#loadedCharacters.clear();
        this.#occupiedSlots        = { left: null, center: null, right: null };
        this.#backlog              = [];
        this.#lastRenderedTextMode = null;
    }

    /**
     * Restaura los sprites activos al cargar una partida guardada.
     * Llamar desde Engine.resumeFromState().
     */
    async restoreSprites(savedSprites: Record<string, SpriteSlotState>): Promise<void> {
        for (const [slot, { actorId, path }] of Object.entries(savedSprites)) {
            await this.#getOrLoadCharacter(actorId);
            this.#occupiedSlots[slot as SpriteSlot] = actorId;
            await this.#renderer.renderSprite(actorId, path, slot, 'none');
        }
    }

    // ── Despachador ────────────────────────────────────────────────────────

    /**
     * Un handler por tipo de instrucción. El tipo `InstructionHandlers` exige
     * que estén todos: si se añade un tipo a `Instruction.ts` y falta su
     * handler aquí, el typecheck falla.
     *
     * Cada handler es responsable de llamar `this.#hooks.advance()` para
     * encadenar la instrucción siguiente, o `this.#hooks.setBlocked(true)`
     * para esperar input del jugador. Puede devolver `{ jump }` para que el
     * Engine salte a otro índice.
     *
     * Regla invariable: nunca llamar Engine.next() desde aquí —
     * siempre `this.#hooks.advance()` para evitar romper el re-entrancy guard.
     */
    #handlers: InstructionHandlers<HandlerResult> = {

        // ── Personajes ─────────────────────────────────────────────────────

        PAWN_LOAD: async (instruction) => {
            await this.#loadCharactersIntoMemory(instruction.names);
            await this.#hooks.advance();
        },

        SPRITE_SHOW: async (instruction) => {
            await this.#showCharacterSprite(instruction);
            await this.#hooks.advance();
        },

        SPRITE_HIDE: async (instruction) => {
            await this.#hideCharacterSprite(instruction);
            await this.#hooks.advance();
        },

        // ── Escena y audio ─────────────────────────────────────────────────

        BG_CHANGE: async (instruction) => {
            await this.#renderer.changeBackground(
                instruction.target, instruction.effect, instruction.time);
            this.#hooks.getState().visualState.bg = instruction.target;
            await this.#hooks.advance();
        },

        AUDIO: async (instruction) => {
            await this.#handleAudioInstruction(instruction);
            await this.#hooks.advance();
        },

        // ── Diálogo y narración ────────────────────────────────────────────

        DIALOGUE: (instruction) => this.#renderDialogueLine(instruction),

        NARRATE: (instruction) => this.#renderNarrationLine(instruction),

        // ── Control de flujo ───────────────────────────────────────────────

        WAIT: async (instruction) => {
            await this.#waitIfNotSkipping(instruction.duration);
            await this.#hooks.advance();
        },

        PUZZLE: (instruction) => this.#openAndResolvePuzzle(instruction),

        GOTO: (instruction) => this.#navigateToScene(instruction),

        // ── Efectos de pantalla ────────────────────────────────────────────

        FX_SHAKE: async (instruction) => {
            await this.#renderer.fxShake(parseDurationToMs(instruction.duration));
            await this.#hooks.advance();
        },

        FX_FLASH: async (instruction) => {
            await this.#renderer.fxFlash(
                instruction.color, parseDurationToMs(instruction.duration));
            await this.#hooks.advance();
        },

        FX_VIGNETTE: async (instruction) => {
            this.#renderer.fxVignette(instruction.state === 'on');
            await this.#hooks.advance();
        },

        // ── Estado del juego ───────────────────────────────────────────────

        SET_FLAG: async (instruction) => {
            this.#hooks.getState().setFlag(instruction.key, instruction.value);
            await this.#hooks.advance();
        },

        INVENTORY_ADD: async (instruction) => {
            this.#hooks.getState().addItem(instruction.item);
            await this.#hooks.advance();
        },

        INVENTORY_REMOVE: async (instruction) => {
            this.#hooks.getState().removeItem(instruction.item);
            await this.#hooks.advance();
        },

        UNLOCK: async (instruction) => {
            await this.#unlockGalleryCg(instruction);
            await this.#hooks.advance();
        },

        // ── Condicionales ──────────────────────────────────────────────────

        COND_JUMP: async (instruction) => {
            // Engine ajusta currentIndex antes de llamar a dispatch,
            // pero la evaluación de la condición vive aquí porque
            // accede al state y al inventario.
            if (!this.#evaluateCondition(instruction.condition)) {
                // Señalizamos el salto devolviendo el targetIndex.
                // Engine lo aplica antes del siguiente advance.
                return { jump: instruction.targetIndex };
            }
            await this.#hooks.advance();
        },

        JUMP: async (instruction) => ({ jump: instruction.targetIndex }),

        // ── Líneas no reconocidas ──────────────────────────────────────────

        UNKNOWN: async (instruction) => {
            console.warn(`[Executor] Línea no reconocida (línea ${instruction.line + 1}): "${instruction.raw}". Saltando.`);
            await this.#hooks.advance();
        },
    };

    /**
     * Ejecuta una instrucción Koedan con su handler.
     * @returns `{ jump }` si hay que saltar, o null
     */
    async dispatch(instruction: Instruction): Promise<DispatchResult> {
        const handler = this.#handlers[instruction.type] as
            ((instruction: Instruction) => HandlerResult) | undefined;

        if (!handler) {
            // Solo posible con datos no producidos por el parser (p. ej. un tipo inventado).
            console.warn(`[Executor] Instrucción desconocida: "${instruction.type}". Saltando.`);
            await this.#hooks.advance();
            return null;
        }

        const result = await handler(instruction);
        return result || null;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // HANDLERS PRIVADOS
    // ─────────────────────────────────────────────────────────────────────────

    async #loadCharactersIntoMemory(characterIds: string[]): Promise<void> {
        for (const characterId of characterIds) {
            await this.#getOrLoadCharacter(characterId);
        }
    }

    /**
     * Devuelve el personaje, cargándolo de la DB si todavía no está en memoria.
     *
     * Los personajes cargados con `pawn` no se guardan en el save: al cargar
     * una partida solo se restauran los que estaban en pantalla. Por eso
     * `show` y los diálogos cargan bajo demanda a cualquier otro personaje.
     *
     * @returns null si no existe en la DB
     */
    async #getOrLoadCharacter(characterId: string): Promise<Character | null> {
        const loaded = this.#loadedCharacters.get(characterId);
        if (loaded) return loaded;

        const characterData = await this.#db.characters.get(characterId);
        if (!characterData) {
            console.error(`[Executor] Personaje "${characterId}" no encontrado en DB.`);
            return null;
        }
        const character = new Character(characterData);
        this.#loadedCharacters.set(characterId, character);
        console.log(`[Executor] Personaje "${characterId}" cargado.`);
        return character;
    }

    async #showCharacterSprite(instruction: InstructionOf<'SPRITE_SHOW'>): Promise<void> {
        const character = await this.#getOrLoadCharacter(instruction.actor);
        if (!character) return;

        const spritePath = buildAssetUrl(character.getSprite(instruction.pose));
        const slot       = instruction.slot as SpriteSlot;

        this.#removeCharacterFromOccupiedSlots(instruction.actor);
        this.#occupiedSlots[slot] = instruction.actor;

        await this.#renderer.renderSprite(
            instruction.actor, spritePath, instruction.slot, instruction.effect);

        this.#hooks.getState().visualState.sprites[instruction.slot] = {
            actorId: instruction.actor,
            path:    spritePath,
        };
    }

    async #hideCharacterSprite(instruction: InstructionOf<'SPRITE_HIDE'>): Promise<void> {
        const occupiedSlot = this.#findSlotOccupiedByCharacter(instruction.actor);
        if (!occupiedSlot) return;

        await this.#renderer.hideSprite(instruction.actor, occupiedSlot, instruction.effect);

        this.#occupiedSlots[occupiedSlot] = null;
        delete this.#hooks.getState().visualState.sprites[occupiedSlot];
    }

    async #handleAudioInstruction(instruction: InstructionOf<'AUDIO'>): Promise<void> {
        if (instruction.audioType === 'bgm') {
            const volume = instruction.vol !== undefined ? parseFloat(instruction.vol) : 0.5;
            this.#audio.playBGM(instruction.param, volume);
            this.#hooks.getState().visualState.bgm = { track: instruction.param, vol: volume };
        } else if (instruction.audioType === 'se') {
            this.#audio.playSE(instruction.param, instruction.vol !== undefined ? parseFloat(instruction.vol) : 0.8);
        }
    }

    async #renderDialogueLine(instruction: InstructionOf<'DIALOGUE'>): Promise<void> {
        const character = await this.#getOrLoadCharacter(instruction.actor);

        if (this.#lastRenderedTextMode === 'narrate') {
            await this.#renderer.modeTransition(false);
        }

        this.#lastRenderedTextMode              = 'dialogue';
        this.#hooks.getState().visualState.mode = 'dialogue';

        if (instruction.pose && character) {
            const posePath   = buildAssetUrl(character.getSprite(instruction.pose));
            const activeSlot = this.#findSlotOccupiedByCharacter(instruction.actor);
            if (activeSlot) this.#renderer.updateSprite(instruction.actor, posePath);
        }

        if (instruction.vo && character) {
            this.#audio.playVoice(`${character.voicePrefix}${instruction.vo}.mp3`);
        }

        const speakerName = character ? character.name : instruction.actor;
        this.#pushToBacklog({ speaker: speakerName, text: instruction.text });

        this.#hooks.setBlocked(true);
        await this.#renderer.typewriter(speakerName, instruction.text, () => {
            this.#hooks.setBlocked(false);
            this.#hooks.onTextComplete();
        });
    }

    async #renderNarrationLine(instruction: InstructionOf<'NARRATE'>): Promise<void> {
        if (this.#lastRenderedTextMode === 'dialogue') {
            await this.#renderer.modeTransition(true);
        }

        this.#lastRenderedTextMode              = 'narrate';
        this.#hooks.getState().visualState.mode = 'narrate';

        this.#pushToBacklog({ speaker: null, text: instruction.text });

        this.#hooks.setBlocked(true);
        await this.#renderer.typewriter(null, instruction.text, () => {
            this.#hooks.setBlocked(false);
            this.#hooks.onTextComplete();
        });
    }

    async #waitIfNotSkipping(duration: string): Promise<void> {
        if (this.#hooks.getSkipMode()) return;

        this.#hooks.setBlocked(true);
        await new Promise(resolve => setTimeout(resolve, parseDurationToMs(duration)));
        this.#hooks.setBlocked(false);
    }

    async #openAndResolvePuzzle(instruction: InstructionOf<'PUZZLE'>): Promise<void> {
        this.#hooks.setBlocked(true);

        const puzzleResolver = this.#hooks.getPuzzleResolver();
        let result: PuzzleResult = { passed: false, score: 0 };

        if (puzzleResolver) {
            const rawResult = await puzzleResolver(instruction.puzzleId);
            result = typeof rawResult === 'boolean'
                ? { passed: rawResult, score: 0 }
                : { passed: Boolean(rawResult?.passed), score: Number(rawResult?.score) || 0 };
        } else {
            console.warn(`[Executor] Puzzle "${instruction.puzzleId}": puzzleResolver no inyectado.`);
        }

        const puzzlePassed = result.passed;
        const state = this.#hooks.getState();
        state.setFlag(`${instruction.puzzleId}_result`, String(puzzlePassed));
        if (puzzlePassed) state.addScore(result.score);
        this.#incrementPuzzleCounter(puzzlePassed);
        console.log(`[Executor] Puzzle "${instruction.puzzleId}" → ${puzzlePassed ? 'PASS' : 'FAIL'} (+${puzzlePassed ? result.score : 0} pts, total ${state.score})`);

        state.visualState.mode = 'narrate';
        const resultText       = puzzlePassed ? instruction.passText : instruction.failText;

        await this.#renderer.typewriter(null, resultText, () => {
            this.#hooks.setBlocked(false);
            this.#hooks.onTextComplete();
        });
    }

    async #navigateToScene(instruction: InstructionOf<'GOTO'>): Promise<void> {
        const sceneLoader = this.#hooks.getSceneLoader();
        if (!sceneLoader) {
            this.#hooks.getState().currentFile = `${instruction.target}.dan`;
            console.warn(`[Executor] GOTO "${instruction.target}": sceneLoader no inyectado.`);
            return;
        }
        await sceneLoader(instruction.target, instruction.fadeColor ?? null);
    }

    async #unlockGalleryCg(instruction: InstructionOf<'UNLOCK'>): Promise<void> {
        const alreadyUnlocked = await this.#db.gallery?.get(instruction.cgId);
        if (alreadyUnlocked) return;

        const cgPath = `${DEPLOYMENT_BASE_URL}assets/cg/${instruction.cgId}`;
        await this.#db.gallery?.put({
            id:         instruction.cgId,
            title:      instruction.title ?? instruction.cgId,
            path:       cgPath,
            unlockedAt: Date.now(),
        });
        console.log(`[Executor] CG desbloqueado: "${instruction.cgId}"`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // EVALUADOR DE CONDICIONES
    // ─────────────────────────────────────────────────────────────────────────

    #evaluateCondition(condition: Condition): boolean {
        const state = this.#hooks.getState();

        switch (condition.type) {
            case 'IF_INVENTORY':
                return state.hasItem(condition.item);

            case 'IF_FLAG':
                return compare(
                    coerceToNativeType(state.getFlag(condition.key, null)),
                    condition.op,
                    coerceToNativeType(condition.value),
                );

            case 'IF_SCORE':
                return compare(state.score, condition.op, Number(condition.value));

            default: {
                // Si se añade un tipo a Condition sin evaluarlo aquí, no compila.
                const unhandledCondition: never = condition;
                console.warn(`[Executor] Tipo de condición desconocido: "${(unhandledCondition as Condition).type}"`);
                return false;
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // UTILIDADES PRIVADAS
    // ─────────────────────────────────────────────────────────────────────────

    #findSlotOccupiedByCharacter(actorId: string): SpriteSlot | null {
        const slots = Object.keys(this.#occupiedSlots) as SpriteSlot[];
        return slots.find(slot => this.#occupiedSlots[slot] === actorId) ?? null;
    }

    #removeCharacterFromOccupiedSlots(actorId: string): void {
        const previousSlot = this.#findSlotOccupiedByCharacter(actorId);
        if (previousSlot) this.#occupiedSlots[previousSlot] = null;
    }

    #pushToBacklog(entry: BacklogEntry): void {
        this.#backlog.push(entry);
        if (this.#backlog.length > BACKLOG_MAX_ENTRIES) this.#backlog.shift();
    }

    #incrementPuzzleCounter(puzzlePassed: boolean): void {
        const counterKey   = puzzlePassed ? 'puzzles_solved' : 'puzzles_failed';
        const state        = this.#hooks.getState();
        const currentCount = state.getFlag(counterKey, 0) ?? 0;
        state.setFlag(counterKey, String(Number(currentCount) + 1));
    }
}
