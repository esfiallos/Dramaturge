// src/core/database/db.ts

import Dexie, { type Table } from 'dexie';
import type { SaveData, SaveSlotId } from '../State.ts';

// ─── Filas de cada tabla ──────────────────────────────────────────────────────

/** CG desbloqueado (tabla `gallery`). Meta-progreso: sobrevive a nuevas partidas. */
export interface CgEntry {
    id: string;
    title: string;
    path: string;
    unlockedAt: number;
}

// ─── DramaturgeDB ─────────────────────────────────────────────────────────────

/**
 * Base de datos local: solo guarda lo del jugador. Usa Dexie v4 sobre IndexedDB.
 *
 * Tablas:
 * - `saves`      — partidas guardadas (autosave + 3 slots manuales).
 * - `gallery`    — CGs desbloqueados. Meta-progreso: sobrevive a nuevas partidas.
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
    saves:   Table<SaveData, SaveSlotId>;
    gallery: Table<CgEntry, string>;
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

// Personajes y acertijos son archivos del proyecto, y el inventario va en la partida.
db.version(4).stores({
    characters: null,
    puzzles:    null,
    inventory:  null,
    saves:      'slotId, savedAt',
    gallery:    'id, unlockedAt',
});
