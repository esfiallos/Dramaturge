// src/core/State.ts

import type { FilterKind, FilterLayer, FrameStyle, Mood, Weather } from './parser/Instruction.ts';

// ─── Tipos ────────────────────────────────────────────────────────────────────

/** Valor de un flag de historia tras parsear `set flag.key = value`. */
export type FlagValue = boolean | number | string;

/** Slots de guardado disponibles. */
export type SaveSlotId = 'autosave' | `slot_${number}`;

export interface AudioSettings {
    /** 0.0 a 1.0 */
    bgmVolume: number;
    /** 0.0 a 1.0 */
    sfxVolume: number;
    /** 0.0 a 1.0 */
    voiceVolume: number;
}

export interface ActiveBgmState {
    /** Nombre del archivo sin extensión */
    track: string;
    /** Volumen al momento de guardar (0.0 a 1.0) */
    vol: number;
}

export interface SpriteSlotState {
    /** ID del personaje ocupando el slot */
    actorId: string;
    /** Ruta completa del sprite activo */
    path: string;
    /** Posición horizontal (0–1). Ausente en partidas antiguas: la da su sitio. */
    x?: number;
    scale?: number;
    flip?: boolean;
}

/** Encuadre de la cámara. Ausente = plano general. */
export interface CameraSnapshot {
    zoom: number;
    x: number;
    y: number;
    roll: number;
}

/** Una línea de la página, tal como está en el guion. */
export interface PageLine {
    /** null en la narración. */
    actor: string | null;
    text: string;
    /** Lo que valían sus datos al leerla: `{flag.nombre}`. */
    values?: Record<string, string>;
}

export type TextboxMode = 'dialogue' | 'narrate';

export interface VisualState {
    /** Nombre del fondo activo o null */
    bg: string | null;
    /**
     * Personajes en escena por ID, de atrás hacia delante.
     * En partidas antiguas la clave es el sitio (`left`, `center`, `right`).
     */
    sprites: Record<string, SpriteSlotState>;
    /** Modo de textbox activo */
    mode: TextboxMode | null;
    /** BGM activo o null */
    bgm: ActiveBgmState | null;
    /** Sonidos en bucle, con su volumen. Ausente = ninguno. */
    loops?: Record<string, number>;
    camera?: CameraSnapshot;
    vignette?: boolean;
    /** Movimiento continuo del fondo. Ausente = quieto. */
    motion?: 'drift' | 'sway';
    /** Marco alrededor de la escena. Ausente = ninguno. */
    frame?: FrameStyle;
    /** Emoción que tiñe la escena. Ausente = calma. */
    mood?: Mood;
    /** El tiempo que hace. Ausente = despejado. */
    weather?: { kind: Weather; intensity: number };
    /** Ilustración a pantalla completa. Ausente = ninguna. */
    cg?: string;
    /** Cómo se ve cada capa. Ausente = tal cual. */
    filters?: Partial<Record<FilterLayer, { kind: FilterKind; color?: string }>>;
    /** Lo escrito en la página, con el texto a página completa. Ausente = cuadro normal. */
    page?: PageLine[];
    /** La página se lee directa sobre la escena, sin papel detrás. */
    overlay?: true;
}

/** Snapshot plano de una partida: lo que se serializa a Dexie o a JSON. */
export interface GameStateSnapshot {
    /** Formato de la partida. Ausente en las anteriores a la 2, que no tienen `script`. */
    saveVersion?: number;
    currentFile: string;
    /** Instrucción por la que se sigue al cargar. */
    currentIndex: number;
    highWaterMark: number;
    /** Huellas de la escena al guardar: sitúan la partida si el guion cambia. Ver `anchor.ts`. */
    script?: string | null;
    flags: Record<string, FlagValue>;
    inventory: string[];
    /** Puntaje acumulado de puzzles (DRM-079). Ausente en saves anteriores. */
    score: number;
    /** Monedas de pista. Ausente en partidas antiguas. */
    coins?: number;
    audioSettings: AudioSettings;
    /** Acertijo ya contestado cuyo texto de resultado se estaba leyendo. */
    answeredPuzzle?: string | null;
    /** Acto en curso. Ausente en partidas antiguas. */
    act?: string | null;
    /** Nombre del final al que se ha llegado. */
    ending?: string | null;
    /** Pistas abiertas de cada acertijo. */
    hintsOpened?: Record<string, number>;
    /** Fallos en cada acertijo. */
    puzzleFails?: Record<string, number>;
    /** Personajes ya presentados, en orden: tienen ficha. */
    met?: string[];
    /** Datos descubiertos de sus fichas: `valeria.secreto`. */
    revealed?: string[];
    visualState: VisualState;
    savedAt: number | null;
    playTime: number;
    /** La escena al guardar, en pequeño (`data:image/…`). Ausente en partidas antiguas. */
    thumbnail?: string | null;
}

/** Fila de la tabla `saves` de IndexedDB. */
export interface SaveData extends GameStateSnapshot {
    slotId: SaveSlotId;
}

/**
 * Snapshot de entrada al reconstruir un estado. Todo es opcional porque los
 * saves antiguos o importados pueden no tener los campos más nuevos.
 */
export type GameStateInput = Partial<Omit<GameStateSnapshot, 'audioSettings' | 'visualState'>> & {
    audioSettings?: Partial<AudioSettings>;
    visualState?: Partial<VisualState>;
};

const DEFAULT_FILE = 'inicio.dan';

/** Se sube al cambiar lo que guarda una partida de forma que un motor anterior no la entienda. */
export const SAVE_VERSION = 2;

// ─── GameState ────────────────────────────────────────────────────────────────

/**
 * Estado serializable completo de una partida.
 *
 * Es el único objeto que viaja entre el Engine y el SaveManager.
 * Todos sus campos deben ser primitivos, arrays u objetos planos —
 * sin instancias de clases, Promises ni referencias al DOM.
 *
 * El Engine lo mantiene sincronizado; SaveManager lo persiste en Dexie.
 *
 * @example
 * const state = new GameState();
 * state.setFlag('cap01_completo', 'true');
 * state.addItem('llave_maestra');
 * const snapshot = state.toJSON(); // listo para Dexie
 */
export class GameState {

    // ── Progreso narrativo ─────────────────────────────────────────────────

    /** Archivo .dan activo, necesario para reanudar la partida. */
    currentFile: string;

    /** Índice de la próxima instrucción a ejecutar. */
    currentIndex: number;

    /** Solo en partidas antiguas: cuántas instrucciones se habían leído. Ahora lo recuerda `ReadProgress`. */
    highWaterMark: number;

    /** Huellas de la escena en la que valen esos dos índices. Null en partidas antiguas. */
    script: string | null;

    // ── Historia y objetos ─────────────────────────────────────────────────

    /** Flags de historia activados con `set flag.key = value`. */
    flags: Record<string, FlagValue>;

    /**
     * Inventario del jugador. Array sin duplicados.
     * Modificado con `set inventory.add` y `set inventory.remove`.
     */
    inventory: string[];

    /**
     * Puntaje acumulado de la partida (estilo *picarats*).
     * Lo suman los puzzles resueltos; alimenta las condiciones `if score …`
     * y, en E6, la elección del final.
     */
    score: number;

    /** Acertijo ya contestado cuyo texto de resultado se está leyendo: al cargar no se repite. */
    answeredPuzzle: string | null;

    /** Monedas para abrir pistas: las dan `coins +1` y `set coins += 1`. */
    coins: number;

    /** Pistas abiertas de cada acertijo: volver a entrar no las devuelve gratis. */
    hintsOpened: Record<string, number>;

    /** Fallos en cada acertijo: cargar o volver a entrar no devuelve el premio entero. */
    puzzleFails: Record<string, number>;

    met: string[];
    revealed: string[];

    /** Lo pone `act`; se lee en las ranuras y en la pausa. */
    act: string | null;
    /** Nombre del final al que ha llevado `ending`. */
    ending: string | null;

    // ── Preferencias persistentes ──────────────────────────────────────────

    audioSettings: AudioSettings;

    // ── Estado visual y de audio para restaurar al cargar ─────────────────

    visualState: VisualState;

    // ── Metadata del save ──────────────────────────────────────────────────

    /** Timestamp del último guardado. */
    savedAt: number | null;

    /** Segundos acumulados de juego. */
    playTime: number;

    /** La escena en pequeño, para reconocer la partida en las ranuras. */
    thumbnail: string | null;

    constructor(snapshot: GameStateInput = {}) {
        this.currentFile   = snapshot.currentFile   ?? DEFAULT_FILE;
        this.currentIndex  = snapshot.currentIndex  ?? 0;
        this.highWaterMark = snapshot.highWaterMark ?? 0;
        this.script        = snapshot.script        ?? null;
        this.flags         = snapshot.flags         ?? {};
        this.inventory     = snapshot.inventory     ?? [];
        this.score         = snapshot.score         ?? 0;
        this.coins         = snapshot.coins         ?? 0;
        this.answeredPuzzle = snapshot.answeredPuzzle ?? null;
        this.hintsOpened   = snapshot.hintsOpened   ?? {};
        this.puzzleFails   = snapshot.puzzleFails   ?? {};
        this.met           = [...snapshot.met ?? []];
        this.revealed      = [...snapshot.revealed ?? []];
        this.act           = snapshot.act           ?? null;
        this.ending        = snapshot.ending        ?? null;
        this.savedAt       = snapshot.savedAt       ?? null;
        this.playTime      = snapshot.playTime      ?? 0;
        this.thumbnail     = snapshot.thumbnail     ?? null;

        this.audioSettings = {
            bgmVolume:   snapshot.audioSettings?.bgmVolume   ?? 0.5,
            sfxVolume:   snapshot.audioSettings?.sfxVolume   ?? 0.8,
            voiceVolume: snapshot.audioSettings?.voiceVolume ?? 1.0,
        };

        this.visualState = {
            bg:      snapshot.visualState?.bg      ?? null,
            sprites: snapshot.visualState?.sprites ?? {},
            mode:    snapshot.visualState?.mode    ?? null,
            bgm:     snapshot.visualState?.bgm     ?? null,
            ...(snapshot.visualState?.loops && { loops: { ...snapshot.visualState.loops } }),
            ...(snapshot.visualState?.camera && { camera: { ...snapshot.visualState.camera } }),
            ...(snapshot.visualState?.vignette && { vignette: true }),
            ...(snapshot.visualState?.motion && { motion: snapshot.visualState.motion }),
            ...(snapshot.visualState?.frame && { frame: snapshot.visualState.frame }),
            ...(snapshot.visualState?.mood && { mood: snapshot.visualState.mood }),
            ...(snapshot.visualState?.weather && { weather: { ...snapshot.visualState.weather } }),
            ...(snapshot.visualState?.cg && { cg: snapshot.visualState.cg }),
            ...(snapshot.visualState?.filters && { filters: { ...snapshot.visualState.filters } }),
            ...(snapshot.visualState?.page && { page: [...snapshot.visualState.page] }),
            ...(snapshot.visualState?.overlay && { overlay: true as const }),
        };
    }

    // ── Inventario ─────────────────────────────────────────────────────────

    /** Añade un ítem al inventario si no existe ya. */
    addItem(itemKey: string): void {
        if (!this.inventory.includes(itemKey)) {
            this.inventory.push(itemKey);
        }
    }

    /** Elimina un ítem del inventario. */
    removeItem(itemKey: string): void {
        this.inventory = this.inventory.filter(key => key !== itemKey);
    }

    hasItem(itemKey: string): boolean {
        return this.inventory.includes(itemKey);
    }

    // ── Fichas ─────────────────────────────────────────────────────────────

    /** El personaje ya tiene ficha. */
    meet(actor: string): void {
        if (!this.met.includes(actor)) this.met.push(actor);
    }

    /** Descubre un dato. False si ya se sabía. */
    reveal(actor: string, fact: string): boolean {
        this.meet(actor);
        const key = `${actor}.${fact}`;
        if (this.revealed.includes(key)) return false;
        this.revealed.push(key);
        return true;
    }

    // ── Puntaje ────────────────────────────────────────────────────────────

    /** Suma puntos al puntaje acumulado. Ignora valores no numéricos. */
    addScore(points: number): void {
        if (Number.isFinite(points)) this.score += points;
    }

    // ── Flags ──────────────────────────────────────────────────────────────

    /**
     * Establece un flag parseando el valor a su tipo nativo.
     * `'true'`/`'false'` → boolean, numéricos → number, resto → string.
     *
     * @param rawValue — valor como string desde el Parser
     */
    setFlag(key: string, rawValue: string): void {
        if (rawValue === 'true')       this.flags[key] = true;
        else if (rawValue === 'false') this.flags[key] = false;
        else if (rawValue.trim() !== '' && !Number.isNaN(Number(rawValue))) this.flags[key] = Number(rawValue);
        else                           this.flags[key] = rawValue;
    }

    /** Suma a un dato, o resta. Si no era un número, cuenta desde 0. */
    addToFlag(key: string, amount: number): void {
        // Sin los restos de sumar decimales: 0.1 + 0.2.
        this.flags[key] = Number(((Number(this.getFlag(key, 0)) || 0) + amount).toFixed(6));
    }

    getFlag(key: string): FlagValue | null;
    getFlag<T>(key: string, fallback: T): FlagValue | T;
    getFlag(key: string, fallback: unknown = null): unknown {
        return this.flags[key] ?? fallback;
    }

    // ── Serialización ──────────────────────────────────────────────────────

    /** Devuelve un snapshot plano listo para Dexie o exportar a JSON. */
    toJSON(): GameStateSnapshot {
        return {
            saveVersion:   SAVE_VERSION,
            currentFile:   this.currentFile,
            currentIndex:  this.currentIndex,
            highWaterMark: this.highWaterMark,
            script:        this.script,
            flags:         { ...this.flags },
            inventory:     [...this.inventory],
            score:         this.score,
            coins:         this.coins,
            answeredPuzzle: this.answeredPuzzle,
            hintsOpened:   { ...this.hintsOpened },
            puzzleFails:   { ...this.puzzleFails },
            met:           [...this.met],
            revealed:      [...this.revealed],
            act:           this.act,
            ending:        this.ending,
            audioSettings: { ...this.audioSettings },
            visualState: {
                bg:      this.visualState.bg,
                sprites: { ...this.visualState.sprites },
                mode:    this.visualState.mode,
                bgm:     this.visualState.bgm ? { ...this.visualState.bgm } : null,
                ...(this.visualState.loops && { loops: { ...this.visualState.loops } }),
                ...(this.visualState.camera && { camera: { ...this.visualState.camera } }),
                ...(this.visualState.vignette && { vignette: true }),
                ...(this.visualState.motion && { motion: this.visualState.motion }),
                ...(this.visualState.frame && { frame: this.visualState.frame }),
                ...(this.visualState.mood && { mood: this.visualState.mood }),
                ...(this.visualState.weather && { weather: { ...this.visualState.weather } }),
                ...(this.visualState.cg && { cg: this.visualState.cg }),
                ...(this.visualState.filters && { filters: { ...this.visualState.filters } }),
                ...(this.visualState.page && { page: [...this.visualState.page] }),
                ...(this.visualState.overlay && { overlay: true as const }),
            },
            savedAt:  this.savedAt,
            playTime: this.playTime,
            thumbnail:     this.thumbnail,
        };
    }

    /**
     * Resetea todos los campos narrativos para una partida nueva.
     * Preserva `audioSettings` — son preferencias del jugador, no del juego.
     */
    reset(): void {
        const preservedAudioSettings = { ...this.audioSettings };

        this.currentFile   = DEFAULT_FILE;
        this.currentIndex  = 0;
        this.highWaterMark = 0;
        this.script        = null;
        this.flags         = {};
        this.inventory     = [];
        this.score         = 0;
        this.coins         = 0;
        this.answeredPuzzle = null;
        this.hintsOpened   = {};
        this.puzzleFails   = {};
        this.met           = [];
        this.revealed      = [];
        this.act           = null;
        this.ending        = null;
        this.visualState   = { bg: null, sprites: {}, mode: null, bgm: null };
        this.savedAt       = null;
        this.playTime      = 0;
        this.audioSettings = preservedAudioSettings;
    }

    /** Crea una instancia desde un snapshot plano (Dexie o JSON importado). */
    static fromJSON(snapshot: GameStateInput): GameState {
        return new GameState(snapshot);
    }
}
