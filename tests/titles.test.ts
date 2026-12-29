import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editItem, moveItem } from '../dev/shared/list.ts';
import { editCondition, titleProblems, whenLabel } from '../dev/title/rules.ts';
import { FlagHistory } from '../src/core/FlagHistory.ts';
import { pickTitle, type TitleVersion } from '../src/core/titles.ts';

const inicial: TitleVersion = { id: 'inicial', name: 'Inicial' };
const mansion: TitleVersion = { id: 'mansion', name: 'Mansión', when: { scene: 'cap02/a' } };
const final: TitleVersion = { id: 'final', name: 'Final', when: { scene: 'cap02/a', flag: { key: 'fin', value: 'bueno' } } };
const all = [inicial, mansion, final];

const lived = (scenes: string[], flags: string[] = []) => ({
    reached: (scene: string) => scenes.includes(scene),
    had: (key: string, value: string) => flags.includes(`${key}=${value}`),
});

describe('portada según la historia', () => {
    it('sale la última cuya condición se cumple entera', () => {
        expect(pickTitle(all, lived([]))).toBe(inicial);
        expect(pickTitle(all, lived(['cap02/a']))).toBe(mansion);
        expect(pickTitle(all, lived(['cap02/a'], ['fin=malo']))).toBe(mansion);
        expect(pickTitle(all, lived([], ['fin=bueno']))).toBe(inicial);
        expect(pickTitle(all, lived(['cap02/a'], ['fin=bueno']))).toBe(final);
        expect(pickTitle([mansion], lived([]))).toBeNull();
    });
});

describe('marcas entre partidas', () => {
    const store = new Map<string, string>();
    beforeEach(() => vi.stubGlobal('localStorage', {
        getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value),
    }));
    afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

    it('recuerda cada valor aunque cambie o empiece otra partida', () => {
        const history = new FlagHistory();
        history.record({ fin: 'malo', visto: true });
        history.record({});
        history.record({ fin: 'bueno' });
        const later = new FlagHistory();
        expect([later.had('fin', 'malo'), later.had('fin', 'bueno'), later.had('visto', 'true')]).toEqual([true, true, true]);
        expect([later.had('visto', 'false'), later.had('otra', 'true')]).toEqual([false, false]);
    });
});

describe('taller de portadas', () => {
    it('edita sin dejar campos vacíos', () => {
        const edited = editItem(all, 'mansion', { subtitle: 'Otra', when: undefined });
        expect(edited[1]).toEqual({ id: 'mansion', name: 'Mansión', subtitle: 'Otra' });
        expect(editItem(edited, 'mansion', { subtitle: '' })[1]).toEqual({ id: 'mansion', name: 'Mansión' });
        expect(editCondition(final.when, { flag: undefined })).toEqual({ scene: 'cap02/a' });
        expect(editCondition(mansion.when, { scene: undefined })).toBeUndefined();
    });
    it('ordena sin salirse de la lista', () => {
        expect(moveItem(all, 'final', -1)).toEqual([inicial, final, mansion]);
        expect(moveItem(all, 'inicial', -1)).toBe(all);
        expect(moveItem(all, 'final', 1)).toBe(all);
    });
    it('dice cuándo sale', () => {
        expect(all.map(whenLabel)).toEqual(['Siempre', 'Al llegar a cap02/a', 'Al llegar a cap02/a y con fin = bueno']);
    });
    it('avisa de lo que no existe y de las tapadas', () => {
        const known = { scenes: ['cap02/a'], flags: [{ key: 'fin', value: 'bueno' }], images: ['bg/a.jpg'], music: ['m'], actors: [{ id: 'v', name: 'V', poses: ['neutral'] }] };
        expect(titleProblems(all, 'final', known)).toEqual([]);
        expect(titleProblems([mansion, inicial], 'mansion', known)[0]).toContain('«Inicial»');
        const broken: TitleVersion = { id: 'x', name: 'X', image: 'bg/b.jpg', music: 'n', sprite: { character: 'v', pose: 'feliz' }, when: { scene: 'no', flag: { key: 'fin', value: 'no' } } };
        expect(titleProblems([broken], 'x', known)).toHaveLength(5);
    });
});
