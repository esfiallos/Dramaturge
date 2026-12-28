// src/core/database/db.ts

import Dexie, { type Table } from 'dexie';
import type { CharacterData } from '../models/Character.ts';
import type { SaveData, SaveSlotId } from '../State.ts';

// ─── Filas de cada tabla ──────────────────────────────────────────────────────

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
 * - `characters` — sin uso: los personajes son `public/characters.json`. El panel la lee para rescatar los antiguos.
 * - `puzzles`    — sin uso: cada acertijo es un archivo de `public/puzzles/`. Se retira en DRM-022.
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
