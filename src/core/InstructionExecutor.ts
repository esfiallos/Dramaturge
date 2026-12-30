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
import { baseName, NORMAL_VOLUME } from './audio.ts';
import { conditionHolds } from './conditions.ts';
import { asText, valuesIn, withValues } from './values.ts';
import { pickEnding } from './endings.ts';
import { parseDuration } from './duration.ts';
import { TIMING } from '../modules/stage/presets.ts';
import { t } from './i18n.ts';
import { lookUp } from './items.ts';
import { splitArgs, storyCommand } from './storyCommands.ts';
import { plainText } from './markup.ts';
import { positionToX } from './stagePosition.ts';
import type { GameContent } from './content.ts';
import type { CameraSnapshot, PageLine, SpriteSlotState } from './State.ts';
import { CAMERA_HOME } from '../modules/stage/camera.ts';
import type { DuelLineView } from '../modules/Duel.ts';
import type {
    DuelLine,
    Instruction,
    InstructionHandlers,
    InstructionOf,
    FilterLayer,
    ParallelChild,
    StageInstruction,
    Timing,
} from './parser/Instruction.ts';
import type {
    BacklogEntry,
    DispatchResult,
    EngineAudio,
    EngineHooks,
    EngineRenderer,
    PuzzleResult,
} from './EngineHooks.ts';

export type * from './EngineHooks.ts';

// ─── Utilidades de módulo ─────────────────────────────────────────────────────

const DEPLOYMENT_BASE_URL  = import.meta.env.BASE_URL;
const BACKLOG_MAX_ENTRIES  = 80;

function buildAssetUrl(relativePath: string): string {
    return `${DEPLOYMENT_BASE_URL}${relativePath.replace(/^\//, '')}`;
}

// ─── InstructionExecutor ──────────────────────────────────────────────────────

/** Se posan mientras la historia sigue. */
const AMBIENT: ReadonlySet<string> = new Set<ParallelChild['type']>(['AUDIO', 'AUDIO_STOP', 'FX_VIGNETTE', 'FX_SPLAT', 'BG_MOTION', 'FRAME', 'MOOD', 'WEATHER', 'FILTER']);

/** Altura de la cara si el Renderer no la conoce. */
const USUAL_FACE_HEIGHT = 0.6;

/** La cara queda esta fracción por encima del centro, a salvo del cuadro de texto. */
const FACE_ABOVE_CENTER = 0.16;

export interface ExecutorDependencies {
    content: GameContent;
    renderer: EngineRenderer;
    audio: EngineAudio;
}

type HandlerResult = Promise<DispatchResult>;

/** Una animación en marcha, como la devuelve el Renderer. */
type Started = { finished: Promise<unknown> } | void;

/**
 * Ejecuta instrucciones individuales del lenguaje Koedan.
 *
 * Mantiene `visualState` (lo que hay en escena, para guardar y cargar),
 * los personajes en memoria y el historial de diálogos (backlog).
 *
 * @example
 * const executor = new InstructionExecutor({ content, renderer, audio }, engineHooks);
 * await executor.dispatch(instruction);
 */
export class InstructionExecutor {

    // ── Dependencias externas ──────────────────────────────────────────────

    readonly #content: GameContent;
    readonly #renderer: EngineRenderer;
    readonly #audio: EngineAudio;
    readonly #hooks: EngineHooks;

    // ── Estado de escena ───────────────────────────────────────────────────

    /** Actores cargados en memoria. */
    #loadedCharacters = new Map<string, Character>();

    /** Cambia al reiniciar: lo que estaba cargando ya no debe tocar el estado. */
    #epoch = 0;

    // ── Historial de diálogos ──────────────────────────────────────────────

    #backlog: BacklogEntry[] = [];

    /** Lo que se lee ahora en el cuadro; null si está retirado. */
    #line: string | null = null;

    /** La página viene de una partida guardada: puede traer ya la línea que se va a repetir. */
    #isPageRestored = false;

    constructor({ content, renderer, audio }: ExecutorDependencies, hooks: EngineHooks) {
        this.#content  = content;
        this.#renderer = renderer;
        this.#audio    = audio;
        this.#hooks    = hooks;
    }

    // ── API pública ────────────────────────────────────────────────────────

    /** El historial de diálogos. Engine lo expone hacia el exterior (App). */
    get backlog(): BacklogEntry[] { return this.#backlog; }

    /** Personajes cargados en memoria. */
    get loadedCharacters(): Map<string, Character> { return this.#loadedCharacters; }

    /**
     * Limpia el estado de escena para una partida nueva.
     * Llamar desde Engine.reset().
     */
    reset(): void {
        this.#epoch++;
        this.#loadedCharacters.clear();
        this.#backlog = [];
        this.#line = null;
        this.#isPageRestored = false;
    }

    /** Hay una línea a la vista. */
    get isLineShown(): boolean { return this.#line !== null; }

    /** La partida se guardó con el texto a página completa. Llamar al cargarla. */
    resumePage(): void { this.#isPageRestored = true; }

    /**
     * Restaura los sprites activos al cargar una partida guardada.
     * Llamar desde Engine.resumeFromState().
     */
    async restoreSprites(savedSprites: Record<string, SpriteSlotState>): Promise<void> {
        const sprites: Record<string, SpriteSlotState> = {};
        for (const [key, saved] of Object.entries(savedSprites)) {
            // En partidas antiguas la clave es el sitio y no hay `x`.
            const x = saved.x ?? positionToX(key);
            const { actorId, path, scale = 1, flip = false } = saved;
            await this.#getOrLoadCharacter(actorId);
            sprites[actorId] = { actorId, path, x, scale, flip };
            await this.#renderer.renderSprite(actorId, path, String(x), { effect: 'none', scale, flip });
        }
        this.#hooks.getState().visualState.sprites = sprites;
    }

    // ── Despachador ────────────────────────────────────────────────────────

    /**
     * Un handler por tipo de instrucción. El tipo `InstructionHandlers` exige
     * que estén todos: si se añade un tipo a `Instruction.ts` y falta su
     * handler aquí, el typecheck falla.
     *
     * Cada handler devuelve qué hace el Engine después: `'next'`, `'wait'`
     * (tras `setBlocked(true)`, en espera del jugador) o `{ jump }`.
     */
    #handlers: InstructionHandlers<HandlerResult> = {

        // ── Escenario: animaciones que se esperan ──────────────────────────

        SPRITE_SHOW: (instruction) => this.#perform(instruction),
        SPRITE_HIDE: (instruction) => this.#perform(instruction),
        SPRITE_MOVE: (instruction) => this.#perform(instruction),
        BG_CHANGE:   (instruction) => this.#perform(instruction),
        BG_MOTION:   (instruction) => this.#perform(instruction),
        CAMERA_ZOOM:  (instruction) => this.#perform(instruction),
        CAMERA_PAN:   (instruction) => this.#perform(instruction),
        CAMERA_ROLL:  (instruction) => this.#perform(instruction),
        CAMERA_SHAKE: (instruction) => this.#perform(instruction),
        CAMERA_RESET: (instruction) => this.#perform(instruction),
        FX_SHAKE:    (instruction) => this.#perform(instruction),
        FX_FLASH:    (instruction) => this.#perform(instruction),
        FX_VIGNETTE: (instruction) => this.#perform(instruction),
        FX_SPLAT:    (instruction) => this.#perform(instruction),
        FRAME:       (instruction) => this.#perform(instruction),
        MOOD:        (instruction) => this.#perform(instruction),
        WEATHER:     (instruction) => this.#perform(instruction),
        CG_SHOW:     (instruction) => this.#perform(instruction),
        CG_HIDE:     (instruction) => this.#perform(instruction),
        FILTER:      (instruction) => this.#perform(instruction),
        VIDEO:       (instruction) => this.#perform(instruction),
        CUSTOM:      (instruction) => this.#perform(instruction),
        CARD:        (instruction) => this.#perform(instruction),
        CARD_PLACE:  (instruction) => this.#perform(instruction),
        PARALLEL:    (instruction) => this.#perform(...instruction.children),

        WAIT: async (instruction) => {
            if (!this.#hooks.getSkipMode()) {
                this.#line = null;
                await this.#renderer.hideTextBox();
                await this.#renderer.pause(parseDuration(instruction.duration));
            }
            return 'next';
        },

        // ── Personajes y audio ─────────────────────────────────────────────

        PAWN_LOAD: async (instruction) => {
            for (const id of instruction.names) await this.#getOrLoadCharacter(id);
            return 'next';
        },

        AUDIO: async (instruction) => {
            this.#playAudio(instruction);
            return 'next';
        },
        AUDIO_STOP: async (instruction) => {
            this.#stopAudio(instruction);
            return 'next';
        },

        // ── Diálogo y narración ────────────────────────────────────────────

        DIALOGUE: (instruction) => this.#renderDialogueLine(instruction),
        NARRATE:  (instruction) => this.#typeLine('narrate', null, instruction.text),

        TEXT_MODE: async ({ mode }) => {
            const { visualState } = this.#hooks.getState();
            const now = !visualState.page ? 'adv' : visualState.overlay ? 'screen' : 'nvl';
            if (mode === now) return 'next';
            const result = await this.#turnPage(mode === 'adv' ? undefined : []);
            if (mode === 'screen') visualState.overlay = true;
            else delete visualState.overlay;
            return result;
        },
        NVL_CLEAR: async () => (this.#hooks.getState().visualState.page ? this.#turnPage([]) : 'next'),

        // ── Control de flujo ───────────────────────────────────────────────

        PUZZLE: (instruction) => this.#openAndResolvePuzzle(instruction),
        CHOICE: (instruction) => this.#offerChoice(instruction),
        DUEL:   (instruction) => this.#fight(instruction),
        GOTO:   (instruction) => this.#navigateToScene(instruction),
        ENDING: (instruction) => this.#goToEnding(instruction),

        COND_JUMP: async (instruction) =>
            conditionHolds(instruction.condition, this.#hooks.getState()) ? 'next' : { jump: instruction.targetIndex },
        JUMP: async (instruction) => ({ jump: instruction.targetIndex }),

        // ── Estado del juego ───────────────────────────────────────────────

        ACT: async (instruction) => {
            this.#hooks.getState().act = instruction.title;
            return 'next';
        },

        SET_FLAG: async (instruction) => {
            this.#hooks.getState().setFlag(instruction.key, instruction.value);
            return 'next';
        },

        ADD_VALUE: async ({ key, counter, op, amount }) => {
            const state = this.#hooks.getState();
            const change = op === '+=' ? Number(amount) : -Number(amount);
            if (key) state.addToFlag(key, change);
            else if (counter === 'coins' && change > 0) this.#giveCoins(change);
            else if (counter) state[counter] = Math.max(0, state[counter] + change);
            return 'next';
        },
        INPUT: (instruction) => this.#askText(instruction),

        INVENTORY_ADD: async ({ item }) => {
            const epoch = this.#epoch;
            const state = this.#hooks.getState();
            const isNew = !state.hasItem(item);
            state.addItem(item);
            if (!isNew || this.#hooks.getSkipMode()) return 'next';
            const [{ name }] = await lookUp([item], this.#content.items);
            if (epoch === this.#epoch) this.#renderer.showNotice(t('Consigues: {objeto}', { objeto: name }));
            return 'next';
        },

        INVENTORY_REMOVE: async (instruction) => {
            this.#hooks.getState().removeItem(instruction.item);
            return 'next';
        },

        COINS: async ({ amount }) => {
            this.#giveCoins(Number(amount));
            return 'next';
        },

        REVEAL: async (instruction) => {
            const epoch     = this.#epoch;
            const character = await this.#getOrLoadCharacter(instruction.actor);
            if (!character || epoch !== this.#epoch) return 'next';
            const fact = character.facts.find(({ id }) => id === instruction.fact);
            if (!fact) console.warn(`[Executor] reveal: "${instruction.actor}" no tiene el dato "${instruction.fact}".`);
            else if (this.#hooks.getState().reveal(character.id, fact.id) && !this.#hooks.getSkipMode()) {
                this.#renderer.showNotice(t('Nuevo dato de {name}: {fact}', { name: character.name, fact: fact.label }));
            }
            return 'next';
        },

        UNLOCK: async (instruction) => {
            await this.#unlockGalleryCg(instruction.cgId, instruction.title);
            return 'next';
        },

        // ── Líneas no reconocidas ──────────────────────────────────────────

        UNKNOWN: async (instruction) => {
            console.warn(`[Executor] Línea no reconocida (línea ${instruction.line + 1}): "${instruction.raw}". Saltando.`);
            return 'next';
        },
    };

    #giveCoins(count: number): void {
        this.#hooks.getState().coins += count;
        if (!this.#hooks.getSkipMode()) this.#renderer.showNotice(t('Consigues {monedas}', { monedas: this.#hooks.coinsText(count) }));
    }

    /** Ejecuta una instrucción Koedan con su handler. */
    async dispatch(instruction: Instruction): Promise<DispatchResult> {
        const handler = this.#handlers[instruction.type] as
            ((instruction: Instruction) => HandlerResult) | undefined;

        if (!handler) {
            // Solo posible con datos no producidos por el parser (p. ej. un tipo inventado).
            console.warn(`[Executor] Instrucción desconocida: "${instruction.type}". Saltando.`);
            return 'next';
        }
        return handler(instruction);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ESCENARIO
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Retira el cuadro de texto, pone en marcha las acciones y espera a que
     * terminen todas. Si ninguna se espera, el cuadro se queda.
     */
    async #perform(...instructions: ParallelChild[]): Promise<DispatchResult> {
        const epoch = this.#epoch;
        const waits = (instruction: ParallelChild) => !AMBIENT.has(instruction.type) && !('nowait' in instruction && instruction.nowait);
        if (instructions.some(waits)) {
            this.#line = null;
            await this.#renderer.hideTextBox(this.#ms(undefined));
        }
        if (epoch !== this.#epoch) return 'next';

        await Promise.all(instructions.map(async (instruction) => {
            if (instruction.type === 'AUDIO') return this.#playAudio(instruction);
            if (instruction.type === 'AUDIO_STOP') return this.#stopAudio(instruction);
            const started = await this.#start(instruction);
            if (started && waits(instruction)) await started.finished;
        }));
        return 'next';
    }

    /**
     * Duración en ms: la del guion, 0 al saltar texto leído, o `undefined`
     * para que el Renderer use la suya por defecto.
     */
    #ms(time: string | undefined): number | undefined {
        if (this.#hooks.getSkipMode()) return 0;
        return time === undefined ? undefined : parseDuration(time);
    }

    /**
     * Pone en marcha una acción de escena. El estado se actualiza antes de
     * animar: si se guarda a mitad, la partida ya tiene el resultado.
     */
    async #start(instruction: StageInstruction): Promise<Started> {
        const { visualState } = this.#hooks.getState();

        switch (instruction.type) {
            case 'SPRITE_SHOW':
                return this.#showCharacter(instruction);

            case 'SPRITE_HIDE':
                delete visualState.sprites[instruction.actor];
                return this.#renderer.hideSprite(instruction.actor, {
                    effect: instruction.effect, side: instruction.side, ms: this.#ms(instruction.time),
                });

            case 'SPRITE_MOVE':
                return this.#moveCharacter(instruction);

            case 'BG_CHANGE':
                visualState.bg = instruction.target;
                return this.#renderer.changeBackground(
                    instruction.target, instruction.effect, this.#hooks.getSkipMode() ? 0 : instruction.time,
                    { side: instruction.side, at: instruction.at });

            case 'CG_SHOW':
                return this.#showPicture(instruction);

            case 'CG_HIDE':
                delete visualState.cg;
                return this.#renderer.hidePicture(instruction.effect, this.#hooks.getSkipMode() ? 0 : instruction.time, { side: instruction.side, at: instruction.at });

            case 'FILTER':
                return this.#setFilter(instruction);

            case 'VIDEO':
                // Al saltar texto leído ya se vio.
                if (this.#hooks.getSkipMode()) return;
                return this.#renderer.playVideo(buildAssetUrl(`assets/video/${instruction.video}`),
                    Number(instruction.vol ?? 1) * this.#hooks.getState().audioSettings.sfxVolume);

            case 'CUSTOM':
                return this.#runCustom(instruction);

            case 'BG_MOTION':
                visualState.motion = instruction.motion === 'off' ? undefined : instruction.motion;
                return this.#renderer.setBackgroundMotion(visualState.motion ?? null, this.#hooks.getSkipMode());

            case 'CAMERA_ZOOM': {
                const zoom = Number(instruction.zoom);
                return this.#moveCamera(instruction, { zoom, ...this.#focusOn(instruction.target, zoom) });
            }

            case 'CAMERA_PAN':
                return this.#moveCamera(instruction, { x: Number(instruction.x), y: Number(instruction.y) });

            case 'CAMERA_ROLL':
                return this.#moveCamera(instruction, { roll: Number(instruction.degrees) });

            case 'CAMERA_RESET':
                return this.#moveCamera(instruction, { ...CAMERA_HOME });

            case 'CAMERA_SHAKE':
                return this.#renderer.fxShake(this.#ms(instruction.time)!,
                    instruction.intensity === undefined ? undefined : Number(instruction.intensity));

            case 'FX_SHAKE':
                return this.#renderer.fxShake(this.#ms(instruction.duration)!);

            case 'FX_FLASH':
                return this.#renderer.fxFlash(instruction.color, this.#ms(instruction.duration)!);

            case 'FX_VIGNETTE':
                visualState.vignette = instruction.state === 'on';
                return this.#renderer.fxVignette(visualState.vignette);

            case 'FRAME':
                visualState.frame = instruction.style === 'off' ? undefined : instruction.style;
                return this.#renderer.setFrame(visualState.frame ?? null, this.#ms(instruction.time));

            case 'MOOD':
                visualState.mood = instruction.mood === 'off' ? undefined : instruction.mood;
                return this.#renderer.setMood(visualState.mood ?? null, this.#ms(instruction.time));

            case 'WEATHER': {
                const { kind, amount } = instruction;
                visualState.weather = kind === 'off' ? undefined : { kind, intensity: Math.min(Number(amount ?? 0.5), 1) };
                return this.#renderer.setWeather(visualState.weather ?? null, this.#ms(instruction.time));
            }

            case 'FX_SPLAT':
                return this.#renderer.fxSplat(instruction.kind,
                    instruction.amount === undefined ? undefined : Number(instruction.amount), this.#ms(instruction.time));

            case 'CARD':
                return this.#presentCharacter(instruction);

            case 'CARD_PLACE': {
                const epoch = this.#epoch;
                const place = await this.#content.places?.get(instruction.place);
                if (!place) console.warn(`[Executor] card: el lugar "${instruction.place}" no existe.`);
                if (!place || epoch !== this.#epoch) return;
                return this.#renderer.showCard({ kind: 'place', title: place.name, detail: place.caption ?? '' }, this.#ms(instruction.time));
            }
        }
    }

    /** Dónde está la imagen, sin extensión: la del catálogo o `cg/<id>`. */
    async #findPicture(id: string): Promise<{ path: string; title?: string }> {
        const cg = await this.#content.cgs?.get(id);
        return { path: buildAssetUrl(`assets/${cg?.image?.replace(/\.\w+$/, '') ?? `cg/${id}`}`), title: cg?.title };
    }

    async #showPicture({ cgId, effect, side, at, time }: InstructionOf<'CG_SHOW'>): Promise<Started> {
        const epoch = this.#epoch;
        this.#hooks.getState().visualState.cg = cgId;
        const { path, title } = await this.#findPicture(cgId);
        if (epoch !== this.#epoch) return;
        void this.#unlockGalleryCg(cgId, title).catch((error) => console.error('[Executor] No se pudo guardar la ilustración en la galería:', error));
        return this.#renderer.showPicture(path, effect, this.#hooks.getSkipMode() ? 0 : time, { side, at });
    }

    /** La ilustración que se veía al guardar. Llamar al cargar la partida. */
    async restorePicture(id: string): Promise<void> {
        const epoch = this.#epoch;
        const { path } = await this.#findPicture(id);
        if (epoch === this.#epoch) await this.#renderer.showPicture(path, 'none');
    }

    /** `all` es una capa más, encima de las otras; quitarlo de `all` las limpia todas. */
    #setFilter({ kind, color, layer = 'all', time }: InstructionOf<'FILTER'>): void {
        const { visualState } = this.#hooks.getState();
        const filters = { ...visualState.filters };
        const ms = this.#ms(time);
        if (kind !== 'off') {
            filters[layer] = { kind, ...(color && { color }) };
            void this.#renderer.setFilter(layer, filters[layer], ms);
        } else for (const name of layer === 'all' ? Object.keys(filters) as FilterLayer[] : [layer]) {
            delete filters[name];
            void this.#renderer.setFilter(name, null, ms);
        }
        if (Object.keys(filters).length) visualState.filters = filters;
        else delete visualState.filters;
    }

    async #presentCharacter(instruction: InstructionOf<'CARD'>): Promise<Started> {
        const epoch     = this.#epoch;
        const character = await this.#getOrLoadCharacter(instruction.actor);
        if (!character || epoch !== this.#epoch) return;
        this.#hooks.getState().meet(character.id);
        return this.#renderer.showCard({ kind: 'character', title: character.name, detail: character.role }, this.#ms(instruction.time));
    }

    async #showCharacter(instruction: InstructionOf<'SPRITE_SHOW'>): Promise<Started> {
        const epoch     = this.#epoch;
        const character = await this.#getOrLoadCharacter(instruction.actor);
        if (!character || epoch !== this.#epoch) return;

        const { sprites } = this.#hooks.getState().visualState;
        const { scale = 1, flip = false } = sprites[instruction.actor] ?? {};
        const path = buildAssetUrl(character.getSprite(instruction.pose));
        sprites[instruction.actor] = {
            actorId: instruction.actor, path, x: positionToX(instruction.slot), scale, flip,
        };
        return this.#renderer.renderSprite(instruction.actor, path, instruction.slot, {
            effect: instruction.effect, side: instruction.side, ms: this.#ms(instruction.time), scale, flip,
        });
    }

    async #moveCharacter(instruction: InstructionOf<'SPRITE_MOVE'>): Promise<Started> {
        const { sprites } = this.#hooks.getState().visualState;
        const sprite = sprites[instruction.actor];
        if (!sprite) {
            console.warn(`[Executor] move: "${instruction.actor}" no está en escena.`);
            return;
        }

        const goal = {
            ...(instruction.slot  && { x: positionToX(instruction.slot) }),
            ...(instruction.scale && { scale: Number(instruction.scale) }),
            ...(instruction.flip  && { flip: !sprite.flip }),
        };
        Object.assign(sprite, goal);

        if (instruction.order) {
            // El orden de las claves es el de pintado: así se guarda y se restaura.
            const { [instruction.actor]: moved, ...others } = sprites;
            this.#hooks.getState().visualState.sprites = instruction.order === 'front'
                ? { ...others, [instruction.actor]: moved }
                : { [instruction.actor]: moved, ...others };
            this.#renderer.reorderSprite(instruction.actor, instruction.order);
        }
        return this.#renderer.moveSprite(instruction.actor, goal, this.#ms(instruction.time), instruction.ease);
    }

    #moveCamera(instruction: Timing, goal: Partial<CameraSnapshot>): Promise<Started> {
        const { visualState } = this.#hooks.getState();
        visualState.camera = { ...CAMERA_HOME, ...visualState.camera, ...goal };
        return this.#renderer.moveCamera(goal, this.#ms(instruction.time), instruction.ease);
    }

    /** Punto al que mira la cámara: un personaje (su cara), un sitio o una fracción. */
    #focusOn(target: string | undefined, zoom: number): { x: number; y: number } | null {
        if (target === undefined) return null;
        const sprite = this.#hooks.getState().visualState.sprites[target];
        if (!sprite) return { x: positionToX(target), y: 0.5 };
        const face = (this.#renderer.faceHeight(target) ?? USUAL_FACE_HEIGHT) * (sprite.scale ?? 1);
        return { x: sprite.x ?? 0.5, y: 1 - face + FACE_ABOVE_CENTER / Math.max(zoom, 1) };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // HANDLERS PRIVADOS
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Devuelve el personaje, cargándolo si todavía no está en memoria.
     *
     * Los personajes cargados con `pawn` no se guardan en el save: al cargar
     * una partida solo se restauran los que estaban en pantalla. Por eso
     * `show` y los diálogos cargan bajo demanda a cualquier otro personaje.
     *
     * @returns null si no existe
     */
    async #getOrLoadCharacter(characterId: string): Promise<Character | null> {
        const loaded = this.#loadedCharacters.get(characterId);
        if (loaded) return loaded;

        const characterData = await this.#content.characters.get(characterId);
        if (!characterData) {
            console.error(`[Executor] Personaje "${characterId}" no encontrado en public/characters.json.`);
            return null;
        }
        const character = new Character(characterData);
        this.#loadedCharacters.set(characterId, character);
        console.log(`[Executor] Personaje "${characterId}" cargado.`);
        return character;
    }

    /** Un comando propio que no existe o que falla no detiene la historia. */
    async #runCustom({ name, args }: InstructionOf<'CUSTOM'>): Promise<{ finished: Promise<unknown> } | void> {
        const command = storyCommand(name);
        if (!command) return console.warn(`[Executor] No hay ningún comando propio "${name}".`);
        const state = this.#hooks.getState();
        const isSkipping = this.#hooks.getSkipMode();
        return this.#renderer.runOnLayer((layer, signal) => command.run(splitArgs(args), {
            layer, signal,
            getFlag: (key) => state.flags[key],
            setFlag: (key, value) => { state.flags[key] = value; },
            hasItem: (item) => state.inventory.includes(item),
            playSound: (sound, volume) => { if (!isSkipping) this.#audio.playSE(sound, volume); },
        }), isSkipping);
    }

    #playAudio({ audioType, action, param, vol, time }: InstructionOf<'AUDIO'>): void {
        const { visualState } = this.#hooks.getState();
        const volume = vol !== undefined ? parseFloat(vol) : NORMAL_VOLUME[audioType];
        if (audioType === 'bgm') {
            this.#audio.playBGM(param, volume, this.#ms(time));
            visualState.bgm = { track: param, vol: volume };
        } else if (action === 'loop') {
            this.#audio.playLoop(param, volume, this.#ms(time));
            visualState.loops = { ...visualState.loops, [baseName(param)]: volume };
        } else if (!this.#hooks.getSkipMode()) {
            // Al saltar no: sonarían todos amontonados.
            this.#audio.playSE(param, volume, this.#ms(time));
        }
    }

    #stopAudio({ audioType, param, time }: InstructionOf<'AUDIO_STOP'>): void {
        const { visualState } = this.#hooks.getState();
        if (audioType === 'bgm') {
            this.#audio.stopBGM(this.#ms(time));
            visualState.bgm = null;
            return;
        }
        this.#audio.stopSE(param, this.#ms(time));
        const { [baseName(param ?? '')]: _stopped, ...rest } = visualState.loops ?? {};
        if (param && Object.keys(rest).length) visualState.loops = rest;
        else delete visualState.loops;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEXTO
    // ─────────────────────────────────────────────────────────────────────────

    async #renderDialogueLine(instruction: InstructionOf<'DIALOGUE'>): Promise<DispatchResult> {
        const epoch     = this.#epoch;
        const character = await this.#getOrLoadCharacter(instruction.actor);
        if (epoch !== this.#epoch) return 'wait';

        const onStage = this.#hooks.getState().visualState.sprites[instruction.actor];
        if (instruction.pose && character && onStage) {
            onStage.path = buildAssetUrl(character.getSprite(instruction.pose));
            // El gesto cambia mientras empieza a hablar: no se espera.
            void this.#renderer.updateSprite(instruction.actor, onStage.path, this.#ms(undefined));
        }

        // Al saltar texto leído, las voces solo estorban.
        if (instruction.vo && character && !this.#hooks.getSkipMode()) {
            const { ended } = await this.#audio.playVoice(`${character.voicePrefix}${instruction.vo}`);
            if (epoch !== this.#epoch) return 'wait';
            this.#hooks.onVoice(ended);
        }
        return this.#typeLine('dialogue', character ? character.name : instruction.actor, instruction.text, instruction.actor);
    }

    /** Descarga la voz del próximo diálogo mientras se lee el actual. */
    async preloadVoice({ actor, vo }: InstructionOf<'DIALOGUE'>): Promise<void> {
        const epoch = this.#epoch;
        const character = await this.#getOrLoadCharacter(actor);
        if (character && epoch === this.#epoch) this.#audio.preloadVoice(`${character.voicePrefix}${vo}`);
    }

    #remember(entry: BacklogEntry): void {
        this.#backlog.push(entry);
        if (this.#backlog.length > BACKLOG_MAX_ENTRIES) this.#backlog.shift();
    }

    /** Retira la página, o el cuadro, y deja lo que toque para la línea siguiente. */
    async #turnPage(page: PageLine[] | undefined): Promise<DispatchResult> {
        this.#hooks.getState().visualState.page = page;
        this.#line = null;
        await this.#renderer.hideTextBox(this.#ms(undefined));
        return 'next';
    }

    /** Lo que lee el jugador: en su idioma y con los valores de ahora. */
    #read(source: string): { text: string; values?: Record<string, string> } {
        const text = t(source);
        const values = valuesIn(text, this.#hooks.getState());
        return { text: withValues(text, values), values };
    }

    /** Escribe una línea y queda a la espera del jugador. `source`: como está en el guion, sin traducir. */
    async #typeLine(mode: 'dialogue' | 'narrate', speaker: string | null, source: string, actor: string | null = null): Promise<DispatchResult> {
        this.#hooks.getState().visualState.mode = mode;
        const { text, values } = this.#read(source);
        this.#line = text;
        const onDone = () => {
            this.#hooks.setBlocked(false);
            this.#hooks.onTextComplete(plainText(text)); // el ritmo de Auto no cuenta las etiquetas
        };
        if (this.#hooks.getState().visualState.page) return this.#typeOnPage({ actor, text: source, ...(values && { values }) }, speaker, onDone);

        this.#remember({ speaker, text });
        this.#hooks.setBlocked(true);
        await this.#renderer.typewriter(speaker, text, onDone, actor);
        return 'wait';
    }

    /** Añade la línea a la página. Si no cabe, empieza otra. */
    async #typeOnPage(line: PageLine, speaker: string | null, onDone: () => void): Promise<DispatchResult> {
        const epoch = this.#epoch;
        const { visualState } = this.#hooks.getState();
        let page = visualState.page!;
        // Al cargar se repite la línea que se leía, que ya está en la página guardada.
        const last = page.at(-1);
        if (this.#isPageRestored && last?.actor === line.actor && last.text === line.text) page = page.slice(0, -1);
        this.#isPageRestored = false;

        this.#hooks.setBlocked(true);
        const before = await Promise.all(page.map(async ({ actor, text, values }) =>
            ({ speaker: actor && ((await this.#getOrLoadCharacter(actor))?.name ?? actor), text: withValues(t(text), values) })));
        if (epoch !== this.#epoch) return 'wait';

        const text = withValues(t(line.text), line.values);
        const entry: BacklogEntry = { speaker, text, page: [...before, { speaker, text }], ...(visualState.overlay && { overlay: true }) };
        this.#remember(entry);
        visualState.page = [...page, line];
        await this.#renderer.typeOnPage(entry.page!, onDone, line.actor, (kept) => {
            entry.page = entry.page!.slice(-kept);
            visualState.page = visualState.page!.slice(-kept);
        }, visualState.overlay);
        return 'wait';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // FLUJO
    // ─────────────────────────────────────────────────────────────────────────

    async #openAndResolvePuzzle(instruction: InstructionOf<'PUZZLE'>): Promise<DispatchResult> {
        const epoch = this.#epoch;
        const { answeredPuzzle, flags } = this.#hooks.getState();
        if (answeredPuzzle === instruction.puzzleId) {
            // Partida guardada leyendo el resultado: se vuelve a él, no al acertijo.
            return this.#showPuzzleResult(instruction, flags[`${instruction.puzzleId}_result`] === true);
        }
        this.#hooks.setBlocked(true);

        const puzzleResolver = this.#hooks.getPuzzleResolver();
        let result: PuzzleResult = { passed: false, score: 0 };

        if (puzzleResolver) {
            const rawResult = await puzzleResolver(instruction.puzzleId);
            if (epoch !== this.#epoch) return 'wait';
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

        state.answeredPuzzle = instruction.puzzleId;
        return this.#showPuzzleResult(instruction, puzzlePassed);
    }

    /** El texto de acierto o fallo es narración normal (DRM-133). */
    #showPuzzleResult({ passText, failText }: InstructionOf<'PUZZLE'>, passed: boolean): Promise<DispatchResult> {
        return this.#typeLine('narrate', null, passed ? passText : failText);
    }

    /** Ofrece las opciones cuya condición se cumple y sigue por la elegida. */
    async #offerChoice(instruction: InstructionOf<'CHOICE'>): Promise<DispatchResult> {
        const options = instruction.options.filter(({ condition }) => !condition || conditionHolds(condition, this.#hooks.getState()));
        if (!options.length) {
            console.warn(`[Executor] La elección de la línea ${instruction.line + 1} no tiene opciones que ofrecer. Saltando.`);
            return { jump: instruction.targetIndex };
        }
        const epoch = this.#epoch;
        this.#hooks.stopSkip();

        const prompt = await this.#clearCenter();
        if (epoch !== this.#epoch) return 'wait';

        const choiceResolver = this.#hooks.getChoiceResolver();
        if (!choiceResolver) console.warn('[Executor] choice: choiceResolver no inyectado. Se toma la primera opción.');
        const index = await choiceResolver?.({ prompt, options: options.map(({ text }) => this.#read(text).text) }) ?? 0;
        if (epoch !== this.#epoch) return 'wait';

        const picked = options[index] ?? options[0];
        this.#remember({ speaker: null, text: this.#read(picked.text).text, chosen: true });
        return { jump: picked.targetIndex };
    }

    /** Un duelo no cambia la partida: al cargar en medio, empieza de nuevo. */
    async #fight(duel: InstructionOf<'DUEL'>): Promise<DispatchResult> {
        // Una ronda sin respuesta buena encerraría al jugador.
        const rounds = duel.rounds.filter(({ options }) => options.some(({ ok }) => ok));
        if (rounds.length < duel.rounds.length || !rounds.length) console.warn(`[Executor] duel (línea ${duel.line + 1}): hay rondas que no se pueden ganar, o no hay ninguna. Se saltan.`);
        const resolver = this.#hooks.getDuelResolver();
        if (!resolver) console.warn('[Executor] duel: duelResolver no inyectado. Saltando.');
        if (!rounds.length || !resolver) return 'next';

        const epoch = this.#epoch;
        this.#hooks.stopSkip();
        const [left, right] = await Promise.all([this.#getOrLoadCharacter(duel.left), this.#getOrLoadCharacter(duel.right)]);
        await this.#clearCenter();
        if (epoch !== this.#epoch) return 'wait';

        const { sprites } = this.#hooks.getState().visualState;
        const sideOf = (actor: string) => (actor === duel.right ? 'right' : actor === duel.left ? 'left' : null);
        const cast = { left, right };
        /** Con la pose que se pide o, si no, la que tenga en escena. */
        const spriteOf = (character: Character | null, pose?: string) => (!character ? null
            : (!pose && Object.values(sprites).find(({ actorId }) => actorId === character.id)?.path) || character.findSprite(pose));
        const start = { left: spriteOf(left, duel.leftPose), right: spriteOf(right, duel.rightPose) };
        const reactions = (side: 'left' | 'right') => {
            const { ok, fail } = duel.poses?.[duel[side]] ?? {};
            return { ok: ok ? spriteOf(cast[side], ok) : null, fail: fail ? spriteOf(cast[side], fail) : null };
        };
        await Promise.all([duel.before, ...rounds.flatMap(({ hit, miss, after }) => [hit, miss, after])].flat()
            .map((line) => (line?.type === 'DIALOGUE' ? this.#getOrLoadCharacter(line.actor) : null)));
        if (epoch !== this.#epoch) return 'wait';
        const lines = (list?: DuelLine[]) => list?.map((line) => this.#duelLine(line, (actor, pose) => {
            const side = sideOf(actor);
            return side && { side, sprite: spriteOf(cast[side], pose) };
        }));
        await resolver({
            left: left?.name ?? duel.left, right: right?.name ?? duel.right,
            sprites: start, reactions: { left: reactions('left'), right: reactions('right') },
            before: lines(duel.before),
            rounds: rounds.map(({ actor, pose, text, time, options, hit, miss, after }) => {
                const attacker = actor === duel.left && duel.left !== duel.right ? 'left' : 'right';
                return {
                    attacker, text: this.#read(text).text, ms: time ?? duel.time ? parseDuration((time ?? duel.time)!) : TIMING.duel,
                    sprites: { ...start, ...(pose && { [attacker]: spriteOf(attacker === 'left' ? left : right, pose) }) },
                    options: options.map((option) => ({ text: this.#read(option.text).text, ok: Boolean(option.ok) })),
                    hit: lines(hit), miss: lines(miss), after: lines(after),
                };
            }),
        });
        return epoch === this.#epoch ? 'next' : 'wait';
    }

    /** Una línea dentro de un duelo: la enseña su pantalla, no el cuadro de siempre. */
    #duelLine(line: DuelLine, lookOf: (actor: string, pose: string) => DuelLineView['look'] | null): DuelLineView {
        const { text } = this.#read(line.text);
        if (line.type === 'NARRATE') return { speaker: null, text, onShow: () => this.#remember({ speaker: null, text }) };
        const character = this.#loadedCharacters.get(line.actor);
        const speaker = character?.name ?? line.actor;
        const look = lookOf(line.actor, line.pose);
        return {
            speaker, text, ...(look && { look }),
            onShow: () => {
                this.#remember({ speaker, text });
                if (line.vo && character) void this.#audio.playVoice(`${character.voicePrefix}${line.vo}`);
            },
        };
    }

    /** La narración y la página ocupan el centro, donde se responde: se retiran y se leen con la pregunta. */
    async #clearCenter(): Promise<string | null> {
        await this.#renderer.uncover(); // tras un vídeo, la pantalla sigue en negro
        const { mode, page } = this.#hooks.getState().visualState;
        const prompt = mode === 'narrate' || page ? this.#line : null;
        if (prompt !== null) {
            this.#line = null;
            await this.#renderer.hideTextBox();
        }
        return prompt;
    }

    /** El jugador escribe un dato. Se guarda tal cual: `007` no es un 7. */
    async #askText({ key, text, fallback, line }: InstructionOf<'INPUT'>): Promise<DispatchResult> {
        const epoch = this.#epoch;
        this.#hooks.stopSkip();
        await this.#clearCenter();
        if (epoch !== this.#epoch) return 'wait';

        const initial = fallback === undefined ? '' : t(fallback);
        const resolver = this.#hooks.getTextResolver();
        if (!resolver) console.warn(`[Executor] input (línea ${line + 1}): textResolver no inyectado. Se toma el valor por defecto.`);
        const answer = await resolver?.({ prompt: this.#read(text).text, fallback: initial }) || initial;
        if (epoch !== this.#epoch) return 'wait';

        this.#hooks.getState().flags[key] = answer;
        this.#remember({ speaker: null, text: asText(answer), chosen: true });
        return 'next';
    }

    async #navigateToScene(instruction: InstructionOf<'GOTO'>): Promise<DispatchResult> {
        const sceneLoader = this.#hooks.getSceneLoader();
        if (!sceneLoader) {
            this.#hooks.getState().currentFile = `${instruction.target}.dan`;
            console.warn(`[Executor] GOTO "${instruction.target}": sceneLoader no inyectado.`);
            return 'wait';
        }
        const { target, effect, side, at, time } = instruction;
        if (effect) this.#line = null; // el telón se lleva el cuadro
        const loaded = await sceneLoader(target, effect ? { effect, side, at, time } : null);
        return loaded === false ? 'retry' : 'next'; // ya con el guion nuevo
    }

    /** Sin final que toque, la historia sigue por donde iba. */
    async #goToEnding({ id, line }: InstructionOf<'ENDING'>): Promise<DispatchResult> {
        const epoch = this.#epoch;
        const endings = await this.#content.endings.all();
        if (epoch !== this.#epoch) return 'wait';

        const state = this.#hooks.getState();
        const ending = id ? endings.find((item) => item.id === id) : pickEnding(endings, state);
        if (!ending) {
            console.warn(id ? `[Executor] ENDING: no existe el final "${id}".` : '[Executor] ENDING: no se cumple ninguna regla de endings.json.');
            return 'next';
        }
        state.ending = ending.name;
        this.#hooks.onEnding(ending.id);
        if (!ending.scene) return 'next';
        return this.#navigateToScene({ type: 'GOTO', target: ending.scene, effect: 'black', line });
    }

    async #unlockGalleryCg(id: string, title = id): Promise<void> {
        const alreadyUnlocked = await this.#content.gallery?.get(id);
        if (alreadyUnlocked) return;

        const cgPath = `${DEPLOYMENT_BASE_URL}assets/cg/${id}`;
        await this.#content.gallery?.put({
            id,
            title,
            path:       cgPath,
            unlockedAt: Date.now(),
        });
        console.log(`[Executor] CG desbloqueado: "${id}"`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // UTILIDADES PRIVADAS
    // ─────────────────────────────────────────────────────────────────────────

    #incrementPuzzleCounter(puzzlePassed: boolean): void {
        const counterKey   = puzzlePassed ? 'puzzles_solved' : 'puzzles_failed';
        const state        = this.#hooks.getState();
        const currentCount = state.getFlag(counterKey, 0) ?? 0;
        state.setFlag(counterKey, String(Number(currentCount) + 1));
    }
}
