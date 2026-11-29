// src/core/InstructionExecutor.js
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

/** @typedef {import('./parser/Instruction.ts').Instruction} Instruction */
/** @typedef {import('./parser/Instruction.ts').Condition} Condition */
/**
 * @template R
 * @typedef {import('./parser/Instruction.ts').InstructionHandlers<R>} InstructionHandlers
 */
/**
 * @template {Instruction['type']} T
 * @typedef {import('./parser/Instruction.ts').InstructionOf<T>} InstructionOf
 */
/** @typedef {{ jump: number } | null} DispatchResult */

// ─── Utilidades de módulo ─────────────────────────────────────────────────────

const DEPLOYMENT_BASE_URL  = import.meta.env.BASE_URL;
const BACKLOG_MAX_ENTRIES  = 80;

/**
 * @param {string} relativePath
 * @returns {string}
 */
function buildAssetUrl(relativePath) {
    return `${DEPLOYMENT_BASE_URL}${relativePath.replace(/^\//, '')}`;
}

/**
 * @param {string} durationString — '2s', '500ms', '1.5s'
 * @returns {number} — milisegundos
 */
function parseDurationToMs(durationString) {
    if (durationString.endsWith('ms')) return parseInt(durationString);
    return Math.round(parseFloat(durationString) * 1000);
}

// ─── Typedefs ─────────────────────────────────────────────────────────────────

/**
 * @typedef {'left' | 'center' | 'right'} SpriteSlot
 */

/**
 * @typedef {Object} BacklogEntry
 * @property {string|null} speaker
 * @property {string}      text
 */

/**
 * Resultado de resolver un puzzle.
 * @typedef {Object} PuzzleResult
 * @property {boolean} passed - Si el jugador lo resolvió
 * @property {number}  score  - Puntos que suma al puntaje acumulado (0 si falló)
 */

/**
 * Abre un puzzle y espera la respuesta del jugador. Por compatibilidad,
 * puede devolver solo un booleano (equivale a `{ passed, score: 0 }`).
 * @typedef {(puzzleId: string) => Promise<boolean | PuzzleResult>} PuzzleResolver
 */

/**
 * Conjunto de funciones que InstructionExecutor necesita llamar en Engine.
 * Engine las construye y las pasa al crear el executor.
 *
 * Usando un objeto de hooks en lugar de una referencia directa al Engine
 * se evita el acoplamiento circular y queda explícito qué puede hacer
 * el executor con el engine — nada más.
 *
 * @typedef {Object} EngineHooks
 * @property {() => import('./State.ts').GameState}  getState         - Estado actual
 * @property {() => boolean}                         getSkipMode      - Si skip está activo
 * @property {() => PuzzleResolver|null}             getPuzzleResolver
 * @property {() => Function|null}                   getSceneLoader
 * @property {() => Promise<void>}                   advance          - Avanza al siguiente paso
 * @property {(blocked: boolean) => void}            setBlocked       - Bloquea o desbloquea
 * @property {() => void}                            onTextComplete   - Fin de typewriter
 */

// ─── InstructionExecutor ──────────────────────────────────────────────────────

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

    /** @type {import('./database/db.ts').DramaturgeDB} */
    #db;

    /** @type {import('../modules/Renderer.js').Renderer} */
    #renderer;

    /** @type {import('../modules/Audio.js').AudioManager} */
    #audio;

    /** @type {EngineHooks} */
    #hooks;

    // ── Estado de escena ───────────────────────────────────────────────────

    /** @type {Map<string, Character>} — actores cargados en memoria */
    #loadedCharacters = new Map();

    /**
     * ActorId que ocupa cada slot de sprite en pantalla.
     * @type {Record<SpriteSlot, string|null>}
     */
    #occupiedSlots = { left: null, center: null, right: null };

    // ── Historial de diálogos ──────────────────────────────────────────────

    /** @type {BacklogEntry[]} */
    #backlog = [];

    // ── Tracking de modo de texto ──────────────────────────────────────────

    /** @type {'dialogue' | 'narrate' | null} */
    #lastRenderedTextMode = null;

    /**
     * @param {{ db: import('./database/db.ts').DramaturgeDB, renderer: object, audio: object }} deps
     * @param {EngineHooks} hooks
     */
    constructor({ db, renderer, audio }, hooks) {
        this.#db       = db;
        this.#renderer = renderer;
        this.#audio    = audio;
        this.#hooks    = hooks;
    }

    // ── API pública ────────────────────────────────────────────────────────

    /**
     * El historial de diálogos. Engine lo expone hacia el exterior (MenuSystem).
     * @returns {BacklogEntry[]}
     */
    get backlog() { return this.#backlog; }

    /**
     * Personajes cargados en memoria.
     * Engine lo necesita en resumeFromState para restaurar sprites.
     * @returns {Map<string, Character>}
     */
    get loadedCharacters() { return this.#loadedCharacters; }

    /**
     * Slots ocupados por actores.
     * Engine lo necesita en resumeFromState para restaurar sprites.
     * @returns {Record<SpriteSlot, string|null>}
     */
    get occupiedSlots() { return this.#occupiedSlots; }

    /**
     * Limpia el estado de escena para una partida nueva.
     * Llamar desde Engine.reset().
     */
    reset() {
        this.#loadedCharacters.clear();
        this.#occupiedSlots        = { left: null, center: null, right: null };
        this.#backlog              = [];
        this.#lastRenderedTextMode = null;
    }

    /**
     * Restaura los sprites activos al cargar una partida guardada.
     * Llamar desde Engine.resumeFromState().
     *
     * @param {Record<SpriteSlot, { actorId: string, path: string }>} savedSprites
     */
    async restoreSprites(savedSprites) {
        for (const [slot, { actorId, path }] of Object.entries(savedSprites)) {
            await this.#getOrLoadCharacter(actorId);
            this.#occupiedSlots[slot] = actorId;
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
     *
     * @type {InstructionHandlers<Promise<DispatchResult | void>>}
     */
    #handlers = {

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
     *
     * @param   {Instruction} instruction
     * @returns {Promise<DispatchResult>} — `{ jump }` si hay que saltar, o null
     */
    async dispatch(instruction) {
        const handler = /** @type {((instruction: Instruction) => Promise<DispatchResult | void>) | undefined} */ (
            this.#handlers[instruction.type]);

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

    /** @param {string[]} characterIds */
    async #loadCharactersIntoMemory(characterIds) {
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
     * @param   {string} characterId
     * @returns {Promise<Character|null>} null si no existe en la DB
     */
    async #getOrLoadCharacter(characterId) {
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

    /** @param {InstructionOf<'SPRITE_SHOW'>} instruction */
    async #showCharacterSprite(instruction) {
        const character = await this.#getOrLoadCharacter(instruction.actor);
        if (!character) return;

        const spritePath = buildAssetUrl(character.getSprite(instruction.pose));

        this.#removeCharacterFromOccupiedSlots(instruction.actor);
        this.#occupiedSlots[instruction.slot] = instruction.actor;

        await this.#renderer.renderSprite(
            instruction.actor, spritePath, instruction.slot, instruction.effect);

        this.#hooks.getState().visualState.sprites[instruction.slot] = {
            actorId: instruction.actor,
            path:    spritePath,
        };
    }

    /** @param {InstructionOf<'SPRITE_HIDE'>} instruction */
    async #hideCharacterSprite(instruction) {
        const occupiedSlot = this.#findSlotOccupiedByCharacter(instruction.actor);
        if (!occupiedSlot) return;

        await this.#renderer.hideSprite(instruction.actor, occupiedSlot, instruction.effect);

        this.#occupiedSlots[occupiedSlot] = null;
        delete this.#hooks.getState().visualState.sprites[occupiedSlot];
    }

    /** @param {InstructionOf<'AUDIO'>} instruction */
    async #handleAudioInstruction(instruction) {
        if (instruction.audioType === 'bgm') {
            const volume = instruction.vol !== undefined ? parseFloat(instruction.vol) : 0.5;
            this.#audio.playBGM(instruction.param, volume);
            this.#hooks.getState().visualState.bgm = { track: instruction.param, vol: volume };
        } else if (instruction.audioType === 'se') {
            this.#audio.playSE(instruction.param, instruction.vol !== undefined ? parseFloat(instruction.vol) : 0.8);
        }
    }

    /** @param {InstructionOf<'DIALOGUE'>} instruction */
    async #renderDialogueLine(instruction) {
        const character = await this.#getOrLoadCharacter(instruction.actor);

        if (this.#lastRenderedTextMode === 'narrate') {
            await this.#renderer.modeTransition(false);
        }

        this.#lastRenderedTextMode                   = 'dialogue';
        this.#hooks.getState().visualState.mode      = 'dialogue';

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

    /** @param {InstructionOf<'NARRATE'>} instruction */
    async #renderNarrationLine(instruction) {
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

    /** @param {string} duration */
    async #waitIfNotSkipping(duration) {
        if (this.#hooks.getSkipMode()) return;

        this.#hooks.setBlocked(true);
        await new Promise(resolve => setTimeout(resolve, parseDurationToMs(duration)));
        this.#hooks.setBlocked(false);
    }

    /** @param {InstructionOf<'PUZZLE'>} instruction */
    async #openAndResolvePuzzle(instruction) {
        this.#hooks.setBlocked(true);

        const puzzleResolver = this.#hooks.getPuzzleResolver();
        /** @type {PuzzleResult} */
        let result = { passed: false, score: 0 };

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

    /** @param {InstructionOf<'GOTO'>} instruction */
    async #navigateToScene(instruction) {
        const sceneLoader = this.#hooks.getSceneLoader();
        if (!sceneLoader) {
            this.#hooks.getState().currentFile = `${instruction.target}.dan`;
            console.warn(`[Executor] GOTO "${instruction.target}": sceneLoader no inyectado.`);
            return;
        }
        await sceneLoader(instruction.target, instruction.fadeColor ?? null);
    }

    /** @param {InstructionOf<'UNLOCK'>} instruction */
    async #unlockGalleryCg(instruction) {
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

    /**
     * @param {Condition} condition
     * @returns {boolean}
     */
    #evaluateCondition(condition) {
        const state = this.#hooks.getState();

        if (condition.type === 'IF_INVENTORY') {
            return state.hasItem(condition.item);
        }

        if (condition.type === 'IF_FLAG') {
            const storedValue   = this.#coerceToNativeType(state.getFlag(condition.key, null));
            const expectedValue = this.#coerceToNativeType(condition.value);
            return this.#compare(storedValue, condition.op, expectedValue);
        }

        if (condition.type === 'IF_SCORE') {
            return this.#compare(state.score, condition.op, Number(condition.value));
        }

        /** @type {never} — si se añade un tipo a Condition sin evaluarlo aquí, no compila */
        const unhandledCondition = condition;
        console.warn(`[Executor] Tipo de condición desconocido: "${/** @type {any} */ (unhandledCondition).type}"`);
        return false;
    }

    /**
     * @param {*}      left
     * @param {string} op
     * @param {*}      right
     * @returns {boolean}
     */
    #compare(left, op, right) {
        switch (op) {
            case '==': return left == right;
            case '!=': return left != right;
            case '>':  return Number(left) >  Number(right);
            case '<':  return Number(left) <  Number(right);
            case '>=': return Number(left) >= Number(right);
            case '<=': return Number(left) <= Number(right);
            default:
                console.warn(`[Executor] Operador desconocido: "${op}"`);
                return false;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // UTILIDADES PRIVADAS
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Convierte un string a su tipo nativo para comparaciones de condiciones.
     * @param {*} rawValue
     * @returns {boolean|number|string}
     */
    #coerceToNativeType(rawValue) {
        if (rawValue === 'true')  return true;
        if (rawValue === 'false') return false;
        const asNumber = Number(rawValue);
        return isNaN(asNumber) ? rawValue : asNumber;
    }

    /**
     * @param {string} actorId
     * @returns {SpriteSlot|null}
     */
    #findSlotOccupiedByCharacter(actorId) {
        const slot = Object.keys(this.#occupiedSlots)
            .find(slotKey => this.#occupiedSlots[slotKey] === actorId);
        return /** @type {SpriteSlot|undefined} */ (slot) ?? null;
    }

    /** @param {string} actorId */
    #removeCharacterFromOccupiedSlots(actorId) {
        const previousSlot = this.#findSlotOccupiedByCharacter(actorId);
        if (previousSlot) this.#occupiedSlots[previousSlot] = null;
    }

    /** @param {BacklogEntry} entry */
    #pushToBacklog(entry) {
        this.#backlog.push(entry);
        if (this.#backlog.length > BACKLOG_MAX_ENTRIES) this.#backlog.shift();
    }

    /** @param {boolean} puzzlePassed */
    #incrementPuzzleCounter(puzzlePassed) {
        const counterKey   = puzzlePassed ? 'puzzles_solved' : 'puzzles_failed';
        const state        = this.#hooks.getState();
        const currentCount = state.getFlag(counterKey, 0) ?? 0;
        state.setFlag(counterKey, String(Number(currentCount) + 1));
    }
}