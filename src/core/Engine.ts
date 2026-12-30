// src/core/Engine.ts
//
// RESPONSABILIDAD:
//   Saber CUÁNDO avanzar y gestionar el flujo de ejecución.
//   El CÓMO ejecutar cada instrucción vive en InstructionExecutor.
//
// ARQUITECTURA:
//   Engine ──── crea ────▶ InstructionExecutor
//         ◀── hooks ──────        │
//                                 │  (handlers de instrucciones)
//
//   Engine expone la API pública (next, reset, loadScript...).
//   InstructionExecutor gestiona personajes, sprites, backlog y diálogos.
//   La comunicación entre ambos es exclusivamente a través de EngineHooks.

import { AUDIO_FADE } from './audio.ts';
import { marksOf, readingIds, relocate } from './anchor.ts';
import type { PointNames } from './interface.ts';
import { coinsText } from './points.ts';
import { ReadProgress } from './ReadProgress.ts';
import { GameState, type AudioSettings, type SaveSlotId, type VisualState } from './State.ts';
import { InstructionExecutor } from './InstructionExecutor.ts';
import type { GameContent } from './content.ts';
import type { SaveManager } from './SaveManager.ts';
import type { FilterLayer, Instruction } from './parser/Instruction.ts';
import type {
    BacklogEntry,
    ChoiceResolver,
    DuelResolver,
    TextResolver,
    EngineAudio,
    EngineHooks,
    EngineRenderer,
    PuzzleResolver,
    SceneLoader,
} from './EngineHooks.ts';

export type { PuzzleResolver, SceneLoader };

// ─── Constantes ───────────────────────────────────────────────────────────────

/** Si se guarda durante una de estas, al cargar se empieza por ella. */
const REPEATED_ON_LOAD: ReadonlySet<Instruction['type']> = new Set(['DIALOGUE', 'NARRATE', 'PUZZLE', 'CHOICE', 'DUEL', 'INPUT', 'GOTO', 'ENDING']);

const AUTOSAVE_DEBOUNCE_MS     = 2500;
const SKIP_ADVANCE_INTERVAL_MS = 30;
/** Modo automático: pausa mínima tras una línea y tiempo de lectura por carácter. */
const AUTO_ADVANCE_BASE_MS     = 1000;
const AUTO_ADVANCE_CHAR_MS     = 25;
/** Instrucciones que se miran por delante para descargar la próxima voz. */
const VOICE_LOOKAHEAD = 12;
/** Respiro entre el final de una voz y la línea siguiente, en modo Auto. */
const AFTER_VOICE_MS = 600;

// ─── Engine ───────────────────────────────────────────────────────────────────

/**
 * Núcleo del motor. Gestiona el flujo de ejecución y el estado de la partida.
 *
 * No sabe cómo ejecutar instrucciones individuales — delega en InstructionExecutor.
 * No sabe cómo renderizar ni reproducir audio — delega en Renderer y AudioManager.
 *
 * Dependencias externas inyectadas tras instanciar:
 * - `puzzleResolver` — abre puzzles y devuelve el resultado
 * - `choiceResolver` — muestra una elección y devuelve la opción elegida
 * - `textResolver` — pide un texto al jugador y lo devuelve
 * - `sceneLoader`    — carga y ejecuta otra escena .dan
 *
 * @example
 * const engine = new Dramaturge(createContent(), renderer, audio, state, saveManager);
 * engine.puzzleResolver = (id) => puzzleSystem.open(id);
 * engine.sceneLoader    = (target, fade) => sceneManager.goto(target, fade);
 * await engine.loadScript(parsedInstructions);
 * await engine.next();
 */
export class Dramaturge {

    // ── Dependencias ───────────────────────────────────────────────────────

    renderer: EngineRenderer;
    audio: EngineAudio;
    state: GameState;
    readonly #saveManager: SaveManager | null;
    readonly #executor: InstructionExecutor;

    // ── Callbacks externos ─────────────────────────────────────────────────

    puzzleResolver: PuzzleResolver | null = null;
    choiceResolver: ChoiceResolver | null = null;
    textResolver: TextResolver | null = null;
    duelResolver: DuelResolver | null = null;
    sceneLoader: SceneLoader | null = null;
    /** Avisa de cada línea leída. */
    onLineRead: (() => void) | null = null;
    /** Cómo llama la novela a las monedas de pista. */
    coinNames: PointNames | undefined;
    /** Avisa al llegar a un final, con su ID. */
    onEnding: ((id: string) => void) | null = null;
    /** Avisa al agotar el guion sin un goto pendiente: fin de la historia disponible. */
    onScriptEnd: (() => void) | null = null;

    // ── Estado de ejecución ────────────────────────────────────────────────

    instructions: Instruction[] = [];

    /** Índice de la próxima instrucción a ejecutar. */
    currentIndex = 0;

    /** true mientras el engine espera input del jugador. */
    isBlocked = false;

    // ── Modos de lectura ───────────────────────────────────────────────────

    autoMode = false;
    skipMode = false;

    /** Lo leído en cualquier partida: el modo skip no pasa de ahí. */
    readLines = new ReadProgress(null);

    /** Con qué se recuerda cada instrucción de la escena. */
    #ids: string[] = [];

    // ── Guards y timers ────────────────────────────────────────────────────

    /** true mientras se ejecutan instrucciones, incluidas sus animaciones. */
    #isAdvancing = false;

    /**
     * Cambia al reiniciar. Una ejecución que esperaba una animación comprueba
     * al volver si sigue siendo la suya: si no, la escena vieja no continúa.
     */
    #run = 0;

    /**
     * Por dónde seguir al cargar una partida guardada ahora. No es `currentIndex`:
     * la frase en pantalla se vuelve a mostrar, y un acertijo o cambio de escena a medias se repite.
     */
    #resumeIndex = 0;

    /** Índice de la última frase mostrada; -1 si ninguna en esta escena. */
    #lineIndex = -1;

    /** Línea antigua que se está releyendo; null, la de ahora. */
    #past: number | null = null;

    /** Huellas de la escena cargada. */
    #marks = '';

    /** true entre cargar una partida y ejecutar su primera instrucción. */
    #isResuming = false;

    #readingModeTimer: ReturnType<typeof setTimeout> | null = null;
    #autosaveTimer: ReturnType<typeof setTimeout> | null = null;

    /** Callback cuando el skip para automáticamente. */
    #onSkipStop: (() => void) | null = null;

    /** Fin de la voz del bloque actual; null si no tiene. */
    #voiceEnded: Promise<void> | null = null;

    /**
     * Timestamp de inicio de la sesión actual.
     * Se resetea cada vez que #syncStateSnapshot() acumula el tiempo.
     */
    #sessionStartTimestamp = Date.now();

    constructor(
        content: GameContent,
        renderer: EngineRenderer,
        audio: EngineAudio,
        state: GameState | null = null,
        saveManager: SaveManager | null = null,
    ) {
        this.renderer     = renderer;
        this.audio        = audio;
        this.state        = state ?? new GameState();
        this.#saveManager = saveManager;

        this.#executor = new InstructionExecutor(
            { content, renderer, audio },
            this.#buildEngineHooks(),
        );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // API PÚBLICA
    // ─────────────────────────────────────────────────────────────────────────

    /** Cambia al dejar la partida: quien esperaba algo comprueba si sigue siendo la suya. */
    get run(): number {
        return this.#run;
    }

    /**
     * Milisegundos transcurridos desde el inicio de la sesión actual.
     * Usado por la pantalla de pausa para mostrar el tiempo jugado.
     */
    get sessionElapsedMs(): number {
        return Date.now() - this.#sessionStartTimestamp;
    }

    /**
     * Historial de diálogos y narraciones (máx 80 entradas).
     * Lo muestra la pantalla de historial.
     */
    get backlog(): BacklogEntry[] {
        return this.#executor.backlog;
    }

    /** Carga instrucciones parseadas y reinicia el cursor de ejecución. */
    async loadScript(parsedInstructions: Instruction[]): Promise<void> {
        this.instructions  = parsedInstructions;
        this.#marks        = marksOf(parsedInstructions);
        this.currentIndex  = 0;
        this.#resumeIndex  = 0;
        this.#lineIndex    = -1;
        this.#ids          = readingIds(this.#marks);
        this.readLines.convert(this.state.currentFile, this.#ids);
        // Una escena nueva se ve desde el principio, con su entrada.
        if (this.skipMode && !this.readLines.hasScene(this.state.currentFile)) this.#cancelSkipMode();
        console.log('[Engine] Script cargado. Instrucciones:', this.instructions.length);
    }

    /**
     * Avanza el script un paso. Punto de entrada único para el input del jugador.
     *
     * Si hay una animación en marcha → la completa.
     * Si se está escribiendo un texto → lo completa.
     * Si no → ejecuta hasta la próxima pausa.
     */
    async next(): Promise<void> {
        if (this.#isAdvancing) {
            this.renderer.finishAnimations();
            return;
        }
        if (this.#past !== null) return this.#showLine(this.#past + 1);

        if (this.isBlocked) {
            if (this.renderer.isSkipLocked) {
                this.renderer.flashTextBox();
                return;
            }
            this.renderer.flashTextBox();
            this.renderer.skipTypewriter();
            return;
        }

        await this.#advance();
    }

    /** El jugador está releyendo una línea antigua. */
    get isLookingBack(): boolean {
        return this.#past !== null;
    }

    /**
     * Enseña la línea anterior. Solo cambia el texto: la escena, la música y la
     * historia se quedan donde están, y al avanzar se vuelve a la línea de ahora.
     * @returns false si no hay ninguna anterior o la escena está en movimiento
     */
    lookBack(): boolean {
        if (this.#isAdvancing) return false;
        if (this.isBlocked) this.renderer.skipTypewriter();
        const at = (this.#past ?? this.#presentLine) - 1;
        if (at < 0) return false;
        this.#showLine(at);
        return true;
    }

    /** Lo ya leído, sin las opciones elegidas. */
    get #lines(): BacklogEntry[] {
        return this.backlog.filter(({ chosen }) => !chosen);
    }

    /** Posición de la línea de ahora; con el cuadro retirado, detrás de la última. */
    get #presentLine(): number {
        return this.#lines.length - (this.#executor.isLineShown ? 1 : 0);
    }

    #showLine(at: number): void {
        const present = this.#presentLine;
        this.#past = at < present ? at : null;
        this.renderer.showLine(this.#lines[Math.min(at, present)] ?? null, this.#past !== null);
    }

    #backToPresent(): void {
        if (this.#past !== null) this.#showLine(this.#presentLine);
    }

    /** Vacía el escenario al cambiar de escena; la música y la historia continúan. */
    clearStage(options?: { keepCover?: boolean }): void {
        const { mode, bgm } = this.state.visualState;
        this.state.visualState = { bg: null, sprites: {}, mode, bgm };
        this.renderer.clearScene(options);
    }

    /**
     * Restaura el engine desde un GameState guardado, con su escena ya cargada.
     * @returns false si el guion cambió y lo que se leía ya no está: se sigue por lo más cercano
     */
    async resumeFromState(savedState: GameState): Promise<boolean> {
        this.#stopVoice();
        this.state         = savedState;
        const place        = relocate(savedState.script, this.#marks, savedState.currentIndex);
        this.currentIndex  = place.index;
        this.#resumeIndex  = place.index;
        this.#isResuming   = true;
        // Partidas antiguas: llevaban dentro hasta dónde se había leído.
        if (savedState.highWaterMark) {
            const read = relocate(savedState.script, this.#marks, savedState.highWaterMark - 1).index + 1;
            this.readLines.add(savedState.currentFile, this.#ids.slice(0, read));
            savedState.highWaterMark = 0;
        }

        this.#restoreAudioVolumes(savedState.audioSettings);
        await this.#restoreVisualState(savedState.visualState);

        console.log(`[Engine] Reanudando desde índice ${this.currentIndex}${place.exact ? '' : ' (aproximado: el guion cambió)'}.`);
        return place.exact;
    }

    /**
     * Resetea el engine para iniciar una partida nueva.
     * Preserva las preferencias de audio del jugador.
     */
    reset(): void {
        this.#run++;
        this.#past = null;
        this.state.reset();
        this.instructions  = [];
        this.#marks        = '';
        this.#ids          = [];
        this.currentIndex  = 0;
        this.#resumeIndex  = 0;
        this.#isResuming   = false;
        this.isBlocked     = false;
        this.#isAdvancing  = false;
        this.autoMode      = false;
        this.skipMode      = false;
        this.#onSkipStop   = null;

        clearTimeout(this.#readingModeTimer ?? undefined);
        clearTimeout(this.#autosaveTimer ?? undefined); // si no, guardaría la partida vacía
        this.#stopVoice();
        this.#executor.reset();
        this.renderer.clearScene();

        console.log('[Engine] Reset completo. Partida nueva.');
    }

    /**
     * Activa o desactiva el modo automático.
     * Mutuamente excluyente con skipMode.
     * @returns estado resultante del modo auto
     */
    toggleAutoMode(): boolean {
        this.#backToPresent();
        this.autoMode = !this.autoMode;
        this.skipMode = false;
        if (!this.autoMode) clearTimeout(this.#readingModeTimer ?? undefined);
        return this.autoMode;
    }

    /**
     * Inicia el modo skip si lo que viene ya se leyó, o lo cancela si ya estaba activo.
     * @param onStop - llamado cuando el skip para
     * @returns true si el skip arrancó
     */
    triggerSkipMode(onStop?: () => void): boolean {
        if (this.skipMode) {
            this.#cancelSkipMode();
            onStop?.();
            return false;
        }

        if (!this.canSkip) {
            onStop?.();
            return false;
        }

        this.#backToPresent();
        this.skipMode    = true;
        this.autoMode    = false;
        this.#onSkipStop = onStop ?? null;

        if (!this.isBlocked) void this.next();
        return true;
    }

    /** ¿Lo siguiente que se va a leer ya se leyó, en esta partida o en otra? */
    get canSkip(): boolean {
        return this.#leadsToRead(this.currentIndex);
    }

    /**
     * Mira hacia delante hasta la próxima frase de cada rama, sin decidir por cuál seguirá la
     * historia: si alguna está leída, se avanza. Si luego toca la otra, el skip se para en ella.
     */
    #leadsToRead(from: number): boolean {
        const pending = [from];
        const visited = new Set<number>();
        while (pending.length) {
            const index = pending.pop()!;
            const instruction = this.instructions[index];
            if (!instruction || visited.has(index)) continue;
            visited.add(index);
            switch (instruction.type) {
                case 'DIALOGUE':
                case 'NARRATE':
                    if (this.#isRead(index)) return true;
                    break;
                case 'GOTO':
                    if (this.readLines.hasScene(`${instruction.target}.dan`)) return true;
                    break;
                case 'ENDING':    return true; // la escena la deciden sus reglas; si es nueva, se para al llegar
                case 'JUMP':      pending.push(instruction.targetIndex); break;
                case 'COND_JUMP': pending.push(instruction.targetIndex, index + 1); break;
                case 'CHOICE':    pending.push(instruction.targetIndex, ...instruction.options.map(({ targetIndex }) => targetIndex)); break;
                default:          pending.push(index + 1);
            }
        }
        return false;
    }

    #isRead(index: number): boolean {
        return this.readLines.has(this.state.currentFile, this.#ids[index]);
    }

    /**
     * Detiene todos los modos de lectura y fuerza un autosave inmediato.
     * Llamar al abrir el menú de pausa.
     */
    stopAllReadingModes(): void {
        this.autoMode = false;
        this.skipMode = false;
        clearTimeout(this.#readingModeTimer ?? undefined);
        clearTimeout(this.#autosaveTimer ?? undefined);

        if (this.#saveManager && this.state) {
            // Tras un salto, los índices guardados aún serían los de la escena anterior.
            this.#saveTo(this.#saveManager, 'autosave')
                .catch(err => console.error('[Engine] Autosave urgente falló:', err));
        }
    }

    // ── Save / Load ────────────────────────────────────────────────────────

    async saveToSlot(slotId: SaveSlotId = 'slot_1'): Promise<void> {
        if (!this.#saveManager) {
            console.warn('[Engine] saveToSlot: no hay SaveManager.');
            return;
        }
        await this.#saveTo(this.#saveManager, slotId);
    }

    async loadFromSlot(slotId: SaveSlotId = 'slot_1'): Promise<void> {
        if (!this.#saveManager) return;
        const savedState = await this.#saveManager.load(slotId);
        if (savedState) await this.resumeFromState(savedState);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CICLO DE AVANCE INTERNO
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Ejecuta instrucciones hasta que una pide esperar al jugador o se acaba el guion.
     * Cada una empieza cuando la anterior terminó, animación incluida.
     */
    async #advance(): Promise<void> {
        const run = this.#run;
        this.#isAdvancing = true;
        this.#stopVoice();
        // El resultado del acertijo ya se leyó, salvo que se acabe de cargar en él.
        if (!this.#isResuming) this.state.answeredPuzzle = null;
        this.#isResuming = false;
        try {
            while (this.currentIndex < this.instructions.length) {
                const instruction = this.instructions[this.currentIndex];
                this.#resumeIndex = REPEATED_ON_LOAD.has(instruction.type) ? this.currentIndex : this.currentIndex + 1;
                // La frase a la que responde una elección se vuelve a leer con ella.
                if ((instruction.type === 'CHOICE' || instruction.type === 'INPUT') && this.#lineIndex === this.currentIndex - 1) this.#resumeIndex = Math.max(this.#lineIndex, 0);
                if (instruction.type === 'DIALOGUE' || instruction.type === 'NARRATE') this.#lineIndex = this.currentIndex;
                this.currentIndex++;
                this.#skipOrStop(instruction);

                const result = await this.#executor.dispatch(instruction);
                if (run !== this.#run || result === 'wait') return;
                if (result === 'retry') {
                    this.currentIndex = this.#resumeIndex;
                    return;
                }
                if (typeof result === 'object') this.currentIndex = this.#resumeIndex = result.jump;
            }
            console.log('[Engine] Fin del script.');
            this.onScriptEnd?.();
        } finally {
            if (run === this.#run) this.#isAdvancing = false;
        }
    }

    /** Con el skip activo, una frase leída sale de golpe y una nueva lo detiene. */
    #skipOrStop({ type }: Instruction): void {
        if (!this.skipMode || (type !== 'DIALOGUE' && type !== 'NARRATE')) return;
        if (this.#isRead(this.currentIndex - 1)) this.renderer.activateInstantMode();
        else this.#cancelSkipMode();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CONSTRUCCIÓN DE HOOKS
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Crea el objeto de hooks que InstructionExecutor usa para comunicarse
     * con Engine. Se crea una vez en el constructor.
     *
     * Diseño intencional: hooks es un objeto plano con funciones, no una
     * referencia al Engine. Queda explícito qué puede hacer el executor
     * con el engine — nada más que lo listado en EngineHooks.
     */
    #buildEngineHooks(): EngineHooks {
        return {
            getState:          () => this.state,
            getSkipMode:       () => this.skipMode,
            getPuzzleResolver: () => this.puzzleResolver,
            getChoiceResolver: () => this.choiceResolver,
            getDuelResolver: () => this.duelResolver,
            getTextResolver:   () => this.textResolver,
            stopSkip:          () => { if (this.skipMode) this.#cancelSkipMode(); },
            getSceneLoader:    () => this.sceneLoader,
            coinsText:         (count) => coinsText(count, this.coinNames),
            onEnding:          (id) => this.onEnding?.(id),
            setBlocked:        (blocked) => { this.isBlocked = blocked; },
            onVoice:           (ended) => { this.#voiceEnded = ended; },
            onTextComplete:    (text) => this.#onTextLineComplete(text),
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CALLBACKS INTERNOS
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Llamado por InstructionExecutor cuando el jugador termina de leer
     * una línea de texto. La recuerda como leída, programa autosave
     * y gestiona el avance automático si hay modo activo.
     */
    #onTextLineComplete(text: string): void {
        // currentIndex ya apunta a la instrucción siguiente.
        this.readLines.add(this.state.currentFile, this.#ids.slice(this.currentIndex - 1, this.currentIndex));
        this.onLineRead?.();
        this.#syncStateSnapshot();
        this.#scheduleAutosave();
        this.#scheduleNextAdvanceIfReadingMode(text);
        this.#preloadNextVoice();
    }

    // ── Voz del bloque ─────────────────────────────────────────────────────

    /** La voz pertenece a su bloque: se corta al dejarlo. */
    #stopVoice(): void {
        this.#voiceEnded = null;
        this.audio.stopVoice();
    }

    #preloadNextVoice(): void {
        if (this.skipMode) return;
        const next = this.instructions.slice(this.currentIndex, this.currentIndex + VOICE_LOOKAHEAD)
            .find((instruction) => instruction.type === 'DIALOGUE');
        if (next?.type === 'DIALOGUE' && next.vo) void this.#executor.preloadVoice(next);
    }

    // ── Modo skip ──────────────────────────────────────────────────────────

    #cancelSkipMode(): void {
        this.skipMode = false;
        clearTimeout(this.#readingModeTimer ?? undefined);
        this.#onSkipStop?.();
        this.#onSkipStop = null;
    }

    // ── Autosave y scheduling ──────────────────────────────────────────────

    #syncStateSnapshot(): void {
        this.state.currentIndex  = this.#resumeIndex;
        this.state.script        = this.#marks;
        this.state.playTime     += Math.floor(this.sessionElapsedMs / 1000);
        this.#sessionStartTimestamp = Date.now();
    }

    #saveTo(saveManager: SaveManager, slotId: SaveSlotId): Promise<unknown> {
        this.#syncStateSnapshot();
        this.state.thumbnail = this.state.visualState.bg ? this.renderer.thumbnail() : null;
        return saveManager.save(this.state, slotId);
    }

    #scheduleAutosave(): void {
        const saveManager = this.#saveManager;
        if (!saveManager) return;
        clearTimeout(this.#autosaveTimer ?? undefined);
        this.#autosaveTimer = setTimeout(() => {
            // La escena pudo avanzar durante la espera.
            this.#saveTo(saveManager, 'autosave')
                .catch(err => console.error('[Engine] Autosave falló:', err));
        }, AUTOSAVE_DEBOUNCE_MS);
    }

    #scheduleNextAdvanceIfReadingMode(text: string): void {
        if (this.autoMode) {
            clearTimeout(this.#readingModeTimer ?? undefined);
            const advanceIn = (ms: number) => {
                this.#readingModeTimer = setTimeout(() => {
                    if (this.autoMode && !this.isBlocked) void this.next();
                }, ms);
            };
            const voice = this.#voiceEnded;
            const readingMs = AUTO_ADVANCE_BASE_MS + text.length * AUTO_ADVANCE_CHAR_MS;
            if (!voice) return advanceIn(readingMs);
            // Con voz se espera también a que termine de hablar.
            const readBy = Date.now() + readingMs;
            void voice.then(() => {
                if (voice === this.#voiceEnded) advanceIn(Math.max(readBy - Date.now(), AFTER_VOICE_MS));
            });

        } else if (this.skipMode) {
            if (this.canSkip) {
                clearTimeout(this.#readingModeTimer ?? undefined);
                this.#readingModeTimer = setTimeout(() => {
                    if (this.skipMode) void this.next();
                }, SKIP_ADVANCE_INTERVAL_MS);
            } else {
                this.#cancelSkipMode();
            }
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RESTAURACIÓN DE ESTADO AL CARGAR
    // ─────────────────────────────────────────────────────────────────────────

    #restoreAudioVolumes(settings: AudioSettings): void {
        this.audio.setVolume('bgm',   settings.bgmVolume);
        this.audio.setVolume('se',    settings.sfxVolume);
        this.audio.setVolume('voice', settings.voiceVolume);
    }

    async #restoreVisualState(visualState: Partial<VisualState> = {}): Promise<void> {
        if (visualState.bg) {
            await this.renderer.changeBackground(visualState.bg, 'none');
        }
        if (visualState.cg) await this.#executor.restorePicture(visualState.cg);
        for (const [layer, look] of Object.entries(visualState.filters ?? {})) this.renderer.setFilter(layer as FilterLayer, look, 0);
        if (visualState.camera) await this.renderer.moveCamera(visualState.camera, 0);
        if (visualState.motion) this.renderer.setBackgroundMotion(visualState.motion, true);
        if (visualState.frame) await this.renderer.setFrame(visualState.frame, 0);
        if (visualState.mood) this.renderer.setMood(visualState.mood, 0);
        if (visualState.weather) this.renderer.setWeather(visualState.weather, 0);
        if (visualState.page) this.#executor.resumePage();
        if (visualState.vignette) await this.renderer.fxVignette(true, 0);

        if (visualState.sprites) {
            await this.#executor.restoreSprites(visualState.sprites);
        }

        if (visualState.bgm?.track) {
            this.audio.playBGM(visualState.bgm.track, visualState.bgm.vol ?? 0.5);
        }
        for (const [name, volume] of Object.entries(visualState.loops ?? {})) this.audio.playLoop(name, volume, AUDIO_FADE.restore);

        if (visualState.mode === 'narrate') {
            this.renderer.applyNarrationMode(true);
        } else if (visualState.mode === 'dialogue') {
            this.renderer.applyNarrationMode(false);
        }
    }
}
