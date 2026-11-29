// src/core/EngineHooks.ts
//
// Contratos entre Engine, InstructionExecutor y el mundo exterior (DRM-014).

import type { GameState } from './State.ts';
import type { Renderer } from '../modules/Renderer.js';
import type { AudioManager } from '../modules/Audio.js';

// ─── Puertos hacia render y audio ─────────────────────────────────────────────

/**
 * La parte del Renderer que usan Engine e InstructionExecutor.
 * Los tests pueden implementar solo esto en lugar del Renderer completo.
 * (DRM-016 convertirá la API pública del Renderer en una interfaz propia.)
 */
export type EngineRenderer = Pick<Renderer,
    | 'isSkipLocked'
    | 'activateInstantMode'
    | 'renderSprite'
    | 'hideSprite'
    | 'updateSprite'
    | 'changeBackground'
    | 'typewriter'
    | 'skipTypewriter'
    | 'flashTextBox'
    | 'applyNarrationMode'
    | 'modeTransition'
    | 'fxShake'
    | 'fxFlash'
    | 'fxVignette'
    | 'clearScene'
>;

/** La parte del AudioManager que usan Engine e InstructionExecutor. */
export type EngineAudio = Pick<AudioManager, 'playBGM' | 'playSE' | 'playVoice' | 'setVolume'>;

// ─── Callbacks inyectados en el Engine ────────────────────────────────────────

/** Resultado de resolver un puzzle. */
export interface PuzzleResult {
    /** Si el jugador lo resolvió. */
    passed: boolean;
    /** Puntos que suma al puntaje acumulado (0 si falló). */
    score: number;
}

/**
 * Abre un puzzle y espera la respuesta del jugador. Por compatibilidad,
 * puede devolver solo un booleano (equivale a `{ passed, score: 0 }`).
 */
export type PuzzleResolver = (puzzleId: string) => Promise<boolean | PuzzleResult>;

/** Carga y ejecuta otra escena `.dan`. */
export type SceneLoader = (target: string, fadeColor: 'black' | 'white' | null) => Promise<void>;

// ─── Estado de escena ─────────────────────────────────────────────────────────

export type SpriteSlot = 'left' | 'center' | 'right';

/** Una línea del historial de diálogos. `speaker` es null en la narración. */
export interface BacklogEntry {
    speaker: string | null;
    text: string;
}

/** Lo que devuelve `dispatch()`: un salto que el Engine debe aplicar, o null. */
export type DispatchResult = { jump: number } | null;

// ─── EngineHooks ──────────────────────────────────────────────────────────────

/**
 * Funciones que InstructionExecutor puede llamar en Engine.
 * Engine las construye y las pasa al crear el executor.
 *
 * Usar un objeto de hooks en lugar de una referencia directa al Engine
 * evita el acoplamiento circular y deja explícito qué puede hacer
 * el executor con el engine — nada más.
 */
export interface EngineHooks {
    /** Estado actual de la partida. */
    getState(): GameState;
    /** Si el modo skip está activo. */
    getSkipMode(): boolean;
    getPuzzleResolver(): PuzzleResolver | null;
    getSceneLoader(): SceneLoader | null;
    /** Ejecuta la instrucción siguiente. Nunca llamar `engine.next()` desde el executor. */
    advance(): Promise<void>;
    /** Bloquea o desbloquea el avance por input del jugador. */
    setBlocked(blocked: boolean): void;
    /** Fin del typewriter de una línea de texto. */
    onTextComplete(): void;
}
