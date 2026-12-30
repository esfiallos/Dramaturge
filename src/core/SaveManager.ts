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
     * @param savedAt cuándo se guardó; una partida importada conserva su fecha
     * @returns el snapshot guardado
     */
    async save(state: GameState, slotId: SaveSlotId = 'autosave', savedAt = Date.now()): Promise<SaveData> {
        const snapshot: SaveData = { slotId, ...state.toJSON(), savedAt };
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

    /** Descarga una partida como archivo .json. */
    exportToFile(state: GameState, name: string): void {
        const url    = URL.createObjectURL(new Blob([JSON.stringify(state.toJSON())], { type: 'application/json' }));
        const anchor = document.createElement('a');
        anchor.href     = url;
        anchor.download = saveFileName(name, new Date(state.savedAt ?? Date.now()));
        anchor.click();
        // Algún navegador lee el archivo después del clic.
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    /**
     * Abre un selector de archivo y devuelve la partida elegida, o null si el jugador cancela.
     * @throws si el archivo no es una partida
     */
    async importFromFile(): Promise<GameState | null> {
        const file = await new Promise<File | null>((resolve) => {
            const input = document.createElement('input');
            input.type   = 'file';
            input.accept = '.json,application/json';
            input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
            input.addEventListener('cancel', () => resolve(null));
            input.click();
        });
        return file && GameState.fromJSON(parseSaveFile(await file.text()));
    }
}

// ─── Utilidades ───────────────────────────────────────────────────────────────

/** Nombre de archivo válido en cualquier sistema: `Dramaturge Capítulo 1 2026-12-29.json`. */
export function saveFileName(name: string, date: Date): string {
    // El formato sueco es año-mes-día, con la fecha del jugador.
    const clean = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return `${clean} ${date.toLocaleDateString('sv')}.json`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Valida lo mínimo de un save importado antes de reconstruir el estado.
 * Los campos que falten se completan con los valores por defecto de GameState.
 *
 * @throws si el texto no es JSON o no parece un save
 */
export function parseSaveFile(text: string): GameStateInput {
    const data: unknown = JSON.parse(text);
    // Sin escena no es una partida, sino otro JSON cualquiera.
    if (!isRecord(data) || typeof data.currentFile !== 'string') {
        throw new Error('el archivo no contiene una partida.');
    }
    const candidate = data;
    if (candidate.currentIndex !== undefined && typeof candidate.currentIndex !== 'number') {
        throw new Error('`currentIndex` debe ser un número.');
    }
    for (const key of ['flags', 'visualState', 'audioSettings', 'hintsOpened', 'puzzleFails']) {
        if (candidate[key] !== undefined && !isRecord(candidate[key])) throw new Error(`\`${key}\` debe ser un objeto.`);
    }
    for (const key of ['inventory', 'met', 'revealed']) {
        if (candidate[key] !== undefined && !Array.isArray(candidate[key])) throw new Error(`\`${key}\` debe ser una lista.`);
    }
    // La miniatura acaba en un <img>: solo una imagen incluida en el archivo, nunca una dirección.
    if (candidate.thumbnail != null && !/^data:image\/(?:jpeg|png|webp);base64,/.test(String(candidate.thumbnail))) {
        candidate.thumbnail = null;
    }
    if (typeof candidate.saveVersion === 'number' && candidate.saveVersion > SAVE_VERSION) {
        throw new Error('la partida es de una versión más nueva del juego.');
    }
    return candidate as unknown as GameStateInput;
}
