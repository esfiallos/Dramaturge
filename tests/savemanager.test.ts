// tests/savemanager.test.ts
//
// DRM-013 — SaveManager tipado, con una DB en memoria.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SaveManager, parseSaveFile, type CgEntry, type SaveData } from '../src/core/SaveManager.ts';
import { GameState } from '../src/core/State.ts';
import type { DramaturgeDB } from '../src/core/database/db.ts';

/** DB mínima en memoria con la parte de la API de Dexie que usa SaveManager. */
function createMemoryDb(cgs: CgEntry[] = []) {
    const saves = new Map<string, SaveData>();
    const db = {
        saves: {
            put:    vi.fn(async (row: SaveData) => { saves.set(row.slotId, structuredClone(row)); return row.slotId; }),
            get:    vi.fn(async (slotId: string) => structuredClone(saves.get(slotId))),
            delete: vi.fn(async (slotId: string) => { saves.delete(slotId); }),
        },
        gallery: {
            orderBy: (field: keyof CgEntry) => ({
                toArray: async () => [...cgs].sort((a, b) => Number(a[field]) - Number(b[field])),
            }),
        },
    };
    return { db: db as unknown as DramaturgeDB, saves };
}

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('SaveManager', () => {

    it('save → load devuelve la misma partida', async () => {
        const { db } = createMemoryDb();
        const manager = new SaveManager(db);

        const state = new GameState({ currentFile: 'cap02/scene_01.dan', currentIndex: 12 });
        state.setFlag('miki_confio', 'true');
        state.addItem('llave_maestra');
        state.addScore(30);

        const saved = await manager.save(state, 'slot_2');
        expect(saved.slotId).toBe('slot_2');
        expect(typeof saved.savedAt).toBe('number');

        const loaded = await manager.load('slot_2');
        expect(loaded).toBeInstanceOf(GameState);
        expect(loaded!.toJSON()).toEqual({ ...state.toJSON(), savedAt: saved.savedAt });
    });

    it('save usa autosave por defecto', async () => {
        const { db, saves } = createMemoryDb();
        await new SaveManager(db).save(new GameState());
        expect([...saves.keys()]).toEqual(['autosave']);
    });

    it('load de un slot vacío devuelve null', async () => {
        const { db } = createMemoryDb();
        expect(await new SaveManager(db).load('slot_3')).toBeNull();
    });

    it('deleteSlot borra solo ese slot', async () => {
        const { db, saves } = createMemoryDb();
        const manager = new SaveManager(db);
        await manager.save(new GameState(), 'slot_1');
        await manager.save(new GameState(), 'slot_2');

        await manager.deleteSlot('slot_1');
        expect([...saves.keys()]).toEqual(['slot_2']);
    });

    it('listUnlockedCGs devuelve los CGs por fecha de desbloqueo', async () => {
        const { db } = createMemoryDb([
            { id: 'cg_b', title: 'B', path: '/b', unlockedAt: 20 },
            { id: 'cg_a', title: 'A', path: '/a', unlockedAt: 10 },
        ]);
        const cgs = await new SaveManager(db).listUnlockedCGs();
        expect(cgs.map(cg => cg.id)).toEqual(['cg_a', 'cg_b']);
    });
});

describe('parseSaveFile', () => {

    it('acepta un save exportado', () => {
        const json = JSON.stringify(new GameState({ currentIndex: 4 }).toJSON());
        expect(GameState.fromJSON(parseSaveFile(json)).currentIndex).toBe(4);
    });

    it.each([
        ['texto que no es JSON', 'hola'],
        ['un array',             '[1, 2]'],
        ['null',                 'null'],
        ['currentIndex no numérico', '{"currentIndex": "7"}'],
        ['currentFile no textual',   '{"currentFile": 3}'],
    ])('rechaza %s', (_case, text) => {
        expect(() => parseSaveFile(text)).toThrow();
    });
});
