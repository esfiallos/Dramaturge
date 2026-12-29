import { afterEach, describe, expect, it, vi } from 'vitest';
import { momentProblems } from '../dev/story/rules.ts';
import { loadSeen, saveSeen, tapestry, type StoryMoment } from '../src/core/story.ts';

const moments: StoryMoment[] = [
    { id: 'inicio', title: 'Inicio', text: 'Todo empieza.', image: 'bg/a.jpg', size: 'large' },
    { id: 'final', title: 'El culpable', text: 'Era ella.', image: 'cg/final.png', emblem: 'key', place: 'right', when: { scene: 'cap02/a', flag: { key: 'fin', value: 'bueno' } } },
];
const lived = (scenes: string[], flags: string[]) => ({ reached: (scene: string) => scenes.includes(scene), had: (key: string, value: string) => flags.includes(`${key}=${value}`) });

describe('tapiz de la historia', () => {
    it('lo que falta por vivir no adelanta nada', () => {
        const [inicio, final] = tapestry(moments, lived(['cap02/a'], []), new Set());
        expect(inicio).toMatchObject({ woven: true, title: 'Inicio', image: 'bg/a.jpg', size: 'large' });
        expect(final).toEqual({ id: 'final', woven: false, fresh: false, size: 'medium', place: 'right', title: '', text: '', image: null, emblem: 'star' });
    });
    it('teje delante del jugador solo lo que aún no ha visto', () => {
        const pieces = tapestry(moments, lived(['cap02/a'], ['fin=bueno']), new Set(['inicio']));
        expect(pieces.map(({ woven, fresh }) => [woven, fresh])).toEqual([[true, false], [true, true]]);
    });
    it('recuerda lo visto y soporta un almacenamiento dañado', () => {
        const store = new Map<string, string>();
        vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
        saveSeen(new Set(['inicio']));
        expect([...loadSeen()]).toEqual(['inicio']);
        for (const key of store.keys()) store.set(key, '{');
        expect(loadSeen().size).toBe(0);
    });
    afterEach(() => vi.unstubAllGlobals());
    it('avisa de lo que falta', () => {
        const known = { scenes: ['cap02/a'], flags: [{ key: 'fin', value: 'bueno' }], images: ['bg/a.jpg', 'cg/final.png'] };
        expect(moments.flatMap((moment) => momentProblems(moment, known))).toEqual([]);
        expect(momentProblems({ id: 'x', title: 'X', image: 'cg/no.png', when: { scene: 'no', flag: { key: 'fin', value: 'no' } } }, known)).toHaveLength(4);
        expect(momentProblems({ id: 'x', title: 'X', text: 'a' }, known)[0]).toContain('emblema');
    });
});
