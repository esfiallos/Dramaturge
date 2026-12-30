// tests/comfort.test.ts — comodidad del jugador: ranuras, partidas en archivos y gestos.

import { describe, expect, it } from 'vitest';
import { MANUAL_SLOT_IDS, SLOT_IDS, slotName } from '../src/config/slots.ts';
import { parseSaveFile, saveFileName } from '../src/core/SaveManager.ts';
import { GameState, type GameStateInput } from '../src/core/State.ts';
import { swipeOf } from '../src/ui/swipe.ts';

const PICTURE = 'data:image/jpeg;base64,AAAA';
const read = (data: object) => parseSaveFile(JSON.stringify({ currentFile: 'a.dan', ...data }));

describe('ranuras', () => {
    it('conservan los nombres de siempre: las partidas guardadas siguen en su sitio', () => {
        expect(SLOT_IDS.slice(0, 4)).toEqual(['autosave', 'slot_1', 'slot_2', 'slot_3']);
        expect(MANUAL_SLOT_IDS).not.toContain('autosave');
        expect(slotName('slot_12')).toBe('Ranura 12');
    });
});

describe('partidas en archivos', () => {
    it('ida y vuelta, con su miniatura y su fecha', () => {
        const state = new GameState({ currentFile: 'cap01/a.dan', flags: { x: 2 }, coins: 3, savedAt: 1234, thumbnail: PICTURE });
        expect(GameState.fromJSON(parseSaveFile(JSON.stringify(state.toJSON()))).toJSON()).toEqual(state.toJSON());
    });

    it('no carga imágenes de fuera', () => {
        for (const thumbnail of ['https://example.com/a.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,AA', 7]) {
            expect(read({ thumbnail } as GameStateInput).thumbnail).toBeNull();
        }
        expect(read({ thumbnail: PICTURE }).thumbnail).toBe(PICTURE);
    });

    it.each([[{ flags: [] }], [{ inventory: {} }], [{ visualState: 'x' }], [{ saveVersion: 99 }], [{ currentFile: undefined }]])('rechaza %j', (data) => {
        expect(() => read(data)).toThrow();
    });

    it('el nombre vale en cualquier sistema', () => {
        expect(saveFileName('Mi novela: ¿fin? Capítulo 1 · Escena 2', new Date('2026-12-29T10:00:00Z'))).toBe('Mi novela fin Capítulo 1 Escena 2 2026-12-29.json');
    });
});

describe('deslizar', () => {
    it.each([[80, 5, 'right'], [-80, 5, 'left'], [4, 90, 'down'], [4, -90, 'up'], [10, 10, null], [60, 55, null]])('%i, %i → %s', (x, y, expected) => {
        expect(swipeOf(x, y)).toBe(expected);
    });
});
