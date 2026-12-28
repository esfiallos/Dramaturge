import { describe, expect, it } from 'vitest';
import { groupBackgrounds, moveBackground } from '../dev/places/rules.ts';

const bosque = { id: 'bosque', name: 'Bosque', caption: 'x', backgrounds: ['forest', 'borrado'] };
const claro = { id: 'claro', name: 'El claro' };

describe('fondos por lugar', () => {
    it('agrupa, avisa del que falta y deja al final los sueltos', () => {
        expect(groupBackgrounds([bosque, claro], ['forest', 'mar'])).toEqual([
            { place: bosque, backgrounds: [{ name: 'forest', missing: false }, { name: 'borrado', missing: true }] },
            { place: claro, backgrounds: [] },
            { place: null, backgrounds: [{ name: 'mar', missing: false }] },
        ]);
    });
    it('al moverlo sale de donde estaba', () => {
        const moved = moveBackground([bosque, claro], 'forest', 'claro');
        expect(moved).toEqual([{ ...bosque, backgrounds: ['borrado'] }, { ...claro, backgrounds: ['forest'] }]);
        expect(moveBackground(moved, 'forest', null)).toEqual([{ ...bosque, backgrounds: ['borrado'] }, claro]);
        expect(moveBackground([bosque], 'forest', 'bosque')).toEqual([bosque]);
    });
});
