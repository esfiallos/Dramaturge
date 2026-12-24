// src/core/database/db.ts

import Dexie, { type Table } from 'dexie';
import type { CharacterData } from '../models/Character.ts';
import type { SaveData, SaveSlotId } from '../State.ts';

// ─── Filas de cada tabla ──────────────────────────────────────────────────────

export type PuzzleType = 'MULTIPLE_CHOICE' | 'FREE_TEXT' | 'INVENTORY';

/** Personaje que acompaña un puzzle y la pose que muestra en cada momento. */
export interface PuzzleHost {
    character: string;
    poses: { thinking: string; pass: string; fail: string };
}

/** Definición de un puzzle (tabla `puzzles`). Pasa a archivos de contenido en E2. */
export interface PuzzleData {
    puzzleId: string;
    type: PuzzleType;
    /** Título visible al jugador. */
    title?: string;
    /** Enunciado del puzzle. */
    description?: string;
    /** Puntos que suma al resolverlo (DRM-079). */
    score?: number;
    /** MULTIPLE_CHOICE: opciones visibles. */
    options?: string[];
    /** MULTIPLE_CHOICE: índice correcto · FREE_TEXT: respuesta (sin distinguir mayúsculas). */
    answer?: number | string;
    /** INVENTORY: ítem que el jugador debe elegir de su inventario. */
    requiredItem?: string;
    /** Intentos antes de darlo por fallado. 1 por defecto. */
    attempts?: number;
    /** Quién aparece en la resolución. Por defecto, `puzzleHost` de `src/novel.ts`. */
    host?: PuzzleHost;
}

/** CG desbloqueado (tabla `gallery`). Meta-progreso: sobrevive a nuevas partidas. */
export interface CgEntry {
    id: string;
    title: string;
    path: string;
    unlockedAt: number;
}

/** Tabla heredada de la versión 1; el inventario vive en el save. */
export interface LegacyInventoryRow {
    itemKey: string;
}

// ─── DramaturgeDB ─────────────────────────────────────────────────────────────

/**
 * Base de datos local del motor. Usa Dexie v4 sobre IndexedDB.
 *
 * Tablas:
 * - `characters` — actores y sus poses. Gestionado desde `/dev/characters.html`.
 * - `puzzles`    — definición de puzzles del juego.
 * - `saves`      — partidas guardadas (autosave + 3 slots manuales).
 * - `gallery`    — CGs desbloqueados. Meta-progreso: sobrevive a nuevas partidas.
 * - `inventory`  — heredada de la versión 1, sin uso.
 *
 * Regla de migración:
 *   Nunca modificar una versión ya publicada.
 *   Siempre añadir `version(N+1)` con el schema completo.
 *   Dexie aplica la migración automáticamente en el primer arranque.
 *
 * Solo se declaran como índices los campos usados en `.where()` o `.get()`.
 * El resto de los campos se almacenan automáticamente sin declararlos.
 */
export type DramaturgeDB = Dexie & {
    characters: Table<CharacterData, string>;
    puzzles:    Table<PuzzleData, string>;
    inventory:  Table<LegacyInventoryRow, string>;
    saves:      Table<SaveData, SaveSlotId>;
    gallery:    Table<CgEntry, string>;
};

export const db = new Dexie('DramaturgeDB') as DramaturgeDB;

db.version(1).stores({
    characters: 'id, name',
    puzzles:    'puzzleId, type',
    inventory:  'itemKey',
});

db.version(2).stores({
    characters: 'id, name',
    puzzles:    'puzzleId, type',
    inventory:  'itemKey',
    saves:      'slotId, savedAt',
});

db.version(3).stores({
    characters: 'id, name',
    puzzles:    'puzzleId, type',
    inventory:  'itemKey',
    saves:      'slotId, savedAt',
    gallery:    'id, unlockedAt',
});
