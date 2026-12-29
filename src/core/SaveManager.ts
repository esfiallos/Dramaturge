// src/core/SaveManager.ts
//
// RESPONSABILIDAD:
//   Toda la persistencia de partidas. Nada fuera de este módulo
//   sabe que existe Dexie ni qué tablas hay en la DB.
//
// PARA AÑADIR UN NUEVO TIPO DE DATO PERSISTENTE:
//   Añadir un método aquí. Los módulos externos solo ven métodos
//   con nombres de dominio (listUnlockedCGs, deleteSlot…), nunca tablas.

import { GameState, SAVE_VERSION, type GameStateInput, type SaveData, type SaveSlotId } from './State.ts';
import type { CgEntry, DramaturgeDB } from './database/db.ts';

export type { CgEntry, SaveData, SaveSlotId };

// ─── SaveManager ──────────────────────────────────────────────────────────────

export class SaveManager {

    readonly #db: DramaturgeDB;

    constructor(db: DramaturgeDB) {
        this.#db = db;
    }

    // ── Partidas ───────────────────────────────────────────────────────────

    /**
     * Guarda el estado en el slot indicado. Sobrescribe si ya existía.
     * @returns el snapshot guardado
     */
    async save(state: GameState, slotId: SaveSlotId = 'autosave'): Promise<SaveData> {
        const snapshot: SaveData = { slotId, ...state.toJSON(), savedAt: Date.now() };
        await this.#db.saves.put(snapshot);
        console.log(`[SaveManager] Guardado en "${slotId}".`);
        return snapshot;
    }

    /** Carga un slot y devuelve un GameState, o null si está vacío. */
    async load(slotId: SaveSlotId = 'autosave'): Promise<GameState | null> {
        const snapshot = await this.#db.saves.get(slotId);
        if (!snapshot) {
            console.warn(`[SaveManager] Slot "${slotId}" vacío.`);
            return null;
        }
        console.log(`[SaveManager] Cargado desde "${slotId}".`);
        return GameState.fromJSON(snapshot);
    }

    /** Elimina un slot específico. */
    async deleteSlot(slotId: SaveSlotId): Promise<void> {
        await this.#db.saves.delete(slotId);
        console.log(`[SaveManager] Slot "${slotId}" eliminado.`);
    }

    // ── Galería ────────────────────────────────────────────────────────────

    /**
     * Devuelve todos los CGs desbloqueados, ordenados por fecha de desbloqueo.
     *
     * Encapsula el acceso a la tabla `gallery` de IndexedDB.
     * La interfaz nunca necesita saber que esa tabla existe.
     */
    async listUnlockedCGs(): Promise<CgEntry[]> {
        if (!this.#db.gallery) return [];
        return this.#db.gallery.orderBy('unlockedAt').toArray();
    }

    // ── Export / Import ────────────────────────────────────────────────────

    /** Descarga el estado actual como archivo .json. */
    exportToFile(state: GameState): void {
        const json       = JSON.stringify(state.toJSON(), null, 2);
        const date       = new Date().toISOString().slice(0, 10);
        const filename   = `dramaturge_save_${date}.json`;
        const url        = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const anchor     = document.createElement('a');
        anchor.href      = url;
        anchor.download  = filename;
        anchor.click();
        URL.revokeObjectURL(url);
        console.log(`[SaveManager] Exportado como "${filename}".`);
    }

    /**
     * Abre un selector de archivo y devuelve el GameState importado.
     * Devuelve null si el jugador cancela o el archivo es inválido.
     */
    importFromFile(): Promise<GameState | null> {
        return new Promise((resolve) => {
            const input    = document.createElement('input');
            input.type     = 'file';
            input.accept   = '.json';
            input.onchange = async (event) => {
                const file = (event.target as HTMLInputElement).files?.[0];
                if (!file) { resolve(null); return; }
                try {
                    const text = await file.text();
                    resolve(GameState.fromJSON(parseSaveFile(text)));
                    console.log('[SaveManager] Partida importada correctamente.');
                } catch (err) {
                    console.error('[SaveManager] Archivo inválido:', (err as Error).message);
                    resolve(null);
                }
            };
            input.click();
        });
    }
}

// ─── Utilidades ───────────────────────────────────────────────────────────────

/**
 * Valida lo mínimo de un save importado antes de reconstruir el estado.
 * Los campos que falten se completan con los valores por defecto de GameState.
 *
 * @throws si el texto no es JSON o no parece un save
 */
export function parseSaveFile(text: string): GameStateInput {
    const data: unknown = JSON.parse(text);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        throw new Error('el archivo no contiene un objeto de partida.');
    }
    const candidate = data as Record<string, unknown>;
    if (candidate.currentFile !== undefined && typeof candidate.currentFile !== 'string') {
        throw new Error('`currentFile` debe ser texto.');
    }
    if (candidate.currentIndex !== undefined && typeof candidate.currentIndex !== 'number') {
        throw new Error('`currentIndex` debe ser un número.');
    }
    if (typeof candidate.saveVersion === 'number' && candidate.saveVersion > SAVE_VERSION) {
        throw new Error('la partida es de una versión más nueva del juego.');
    }
    return candidate as GameStateInput;
}
