// src/core/EngineHooks.ts
//
// Contratos entre Engine, InstructionExecutor y el mundo exterior (DRM-014).

import type { Transition } from './parser/Instruction.ts';
import type { GameState } from './State.ts';
import type { Renderer } from '../modules/Renderer.ts';
import type { AudioManager } from '../modules/Audio.js';

// ─── Puertos hacia render y audio ─────────────────────────────────────────────

/**
 * La parte del Renderer que usan Engine e InstructionExecutor.
 * Los tests pueden implementar solo esto en lugar del Renderer completo.
 */
export type EngineRenderer = Pick<Renderer,
    | 'finishAnimations'
    | 'pause'
    | 'clearScene'
    | 'coverScreen'
    | 'changeBackground'
    | 'renderSprite'
    | 'hideSprite'
    | 'moveSprite'
    | 'reorderSprite'
    | 'updateSprite'
    | 'faceHeight'
    | 'moveCamera'
    | 'fxShake'
    | 'fxFlash'
    | 'setBackgroundMotion'
    | 'fxVignette'
    | 'fxSplat'
    | 'setFrame'
    | 'setMood'
    | 'showCard'
    | 'showNotice'
    | 'typewriter'
    | 'skipTypewriter'
    | 'isSkipLocked'
    | 'activateInstantMode'
    | 'setTextSpeed'
    | 'hideTextBox'
    | 'flashTextBox'
    | 'applyNarrationMode'
>;

/** La parte del AudioManager que usan Engine e InstructionExecutor. */
export type EngineAudio = Pick<AudioManager, 'playBGM' | 'playSE' | 'playVoice' | 'stopVoice' | 'preloadVoice' | 'setVolume'>;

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

/** Lo que se le ofrece al jugador en una elección. */
export interface ChoiceQuestion {
    /** Narración a la que responde, si es lo último que se leyó: su cuadro taparía las opciones. */
    prompt: string | null;
    /** Textos de las opciones, con sus estilos. */
    options: string[];
}

/** Muestra las opciones y devuelve la posición de la elegida. */
export type ChoiceResolver = (question: ChoiceQuestion) => Promise<number>;

/** Carga y ejecuta otra escena `.dan`. */
export type SceneLoader = (target: string, transition: Transition | null) => Promise<void>;

// ─── Estado de escena ─────────────────────────────────────────────────────────

/** Una línea del historial de diálogos. `speaker` es null en la narración. */
export interface BacklogEntry {
    speaker: string | null;
    text: string;
    /** Es una opción que eligió el jugador. */
    chosen?: boolean;
}

/**
 * Lo que devuelve cada handler al Engine:
 * - `'next'`  → ejecutar la instrucción siguiente
 * - `'wait'`  → parar hasta que el jugador avance
 * - `{ jump }` → continuar en otro índice
 */
export type DispatchResult = 'next' | 'wait' | { jump: number };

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
    getChoiceResolver(): ChoiceResolver | null;
    /** Una elección siempre detiene el salto de texto. */
    stopSkip(): void;
    getSceneLoader(): SceneLoader | null;
    /** Bloquea o desbloquea el avance por input del jugador. */
    setBlocked(blocked: boolean): void;
    /** Suena la voz del bloque actual; `ended` se resuelve al terminar o cortarse. */
    onVoice(ended: Promise<void>): void;
    /** Fin del typewriter de una línea de texto. */
    onTextComplete(text: string): void;
}
