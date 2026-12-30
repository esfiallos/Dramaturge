// src/core/EngineHooks.ts
//
// Contratos entre Engine, InstructionExecutor y el mundo exterior (DRM-014).

import type { Transition } from './parser/Instruction.ts';
import type { DuelQuestion } from '../modules/Duel.ts';
import type { GameState } from './State.ts';
import type { Renderer } from '../modules/Renderer.ts';
import type { AudioManager } from '../modules/Audio.ts';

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
    | 'showPicture'
    | 'hidePicture'
    | 'setFilter'
    | 'playVideo'
    | 'runOnLayer'
    | 'uncover'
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
    | 'setWeather'
    | 'showCard'
    | 'showNotice'
    | 'typewriter'
    | 'typeOnPage'
    | 'showLine'
    | 'skipTypewriter'
    | 'isSkipLocked'
    | 'activateInstantMode'
    | 'setTextSpeed'
    | 'setTextScale'
    | 'thumbnail'
    | 'hideTextBox'
    | 'flashTextBox'
    | 'applyNarrationMode'
>;

/** La parte del AudioManager que usan Engine e InstructionExecutor. */
export type EngineAudio = Pick<AudioManager, 'playBGM' | 'stopBGM' | 'playSE' | 'playLoop' | 'stopSE' | 'playVoice' | 'stopVoice' | 'preloadVoice' | 'setVolume'>;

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

/** Presenta un duelo y espera a que se gane. */
export type DuelResolver = (duel: DuelQuestion) => Promise<void>;

/** Lo que se le pide escribir al jugador. */
export interface TextQuestion {
    prompt: string;
    /** Lo que vale si no escribe nada. Vacío: tiene que escribir algo. */
    fallback: string;
}
export type TextResolver = (question: TextQuestion) => Promise<string>;

/** Carga otra escena `.dan`. False si no se pudo: la historia se queda donde estaba. */
export type SceneLoader = (target: string, transition: Transition | null) => Promise<boolean | void>;

// ─── Estado de escena ─────────────────────────────────────────────────────────

/** Una línea como se enseña al jugador. `speaker` es null en la narración. */
export interface ShownLine {
    speaker: string | null;
    text: string;
}

/** Una línea del historial de diálogos. */
export interface BacklogEntry extends ShownLine {
    /** Con el texto a página completa: todo lo que había en la página, con esta línea la última. */
    page?: ShownLine[];
    /** Esa página se leía directa sobre la escena. */
    overlay?: boolean;
    /** Es una opción que eligió el jugador. */
    chosen?: boolean;
}

/**
 * Lo que devuelve cada handler al Engine:
 * - `'next'`  → ejecutar la instrucción siguiente
 * - `'wait'`  → parar hasta que el jugador avance
 * - `'retry'` → parar, y repetir esta misma instrucción cuando el jugador avance
 * - `{ jump }` → continuar en otro índice
 */
export type DispatchResult = 'next' | 'wait' | 'retry' | { jump: number };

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
    getTextResolver(): TextResolver | null;
    getDuelResolver(): DuelResolver | null;
    /** Una elección siempre detiene el salto de texto. */
    stopSkip(): void;
    getSceneLoader(): SceneLoader | null;
    /** `3 monedas`, con el nombre que les da la novela. */
    coinsText(count: number): string;
    /** La historia ha llegado a este final. */
    onEnding(id: string): void;
    /** Bloquea o desbloquea el avance por input del jugador. */
    setBlocked(blocked: boolean): void;
    /** Suena la voz del bloque actual; `ended` se resuelve al terminar o cortarse. */
    onVoice(ended: Promise<void>): void;
    /** Fin del typewriter de una línea de texto. */
    onTextComplete(text: string): void;
}
