import { describe, expect, it } from 'vitest';
import { cgProblems, imageOf, looseImages, titleFrom, unlisted } from '../dev/gallery/rules.ts';
import { galleryItems, type CgData } from '../src/core/gallery.ts';

const catalog: CgData[] = [
    { id: 'reunion', title: 'La reunión', image: 'cg/reunion.png', hint: 'Capítulo 1', text: 'Por fin juntos.', note: 'Otoño' },
    { id: 'final', title: 'El final' },
];
const entry = (id: string) => ({ id, title: `viejo ${id}`, path: `/assets/cg/${id}`, unlockedAt: 1 });

describe('galería del jugador', () => {
    it('sigue el catálogo y no adelanta la imagen de lo que falta', () => {
        const [reunion, final] = galleryItems(catalog, [entry('final')]);
        expect(reunion).toMatchObject({ unlocked: false, hint: 'Capítulo 1', sources: [] });
        expect(final).toMatchObject({ unlocked: true, title: 'El final' });
        expect(final.sources[0]).toMatch(/assets\/cg\/final\.webp$/);
        expect(galleryItems(catalog, [entry('reunion')])[0]).toMatchObject({ text: 'Por fin juntos.', note: 'Otoño' });
        expect(galleryItems(catalog, [entry('reunion')])[0].sources).toEqual([expect.stringMatching(/assets\/cg\/reunion\.png$/)]);
    });
    it('conserva lo desbloqueado que no está en el catálogo', () => {
        expect(galleryItems([], [entry('viejo')])).toMatchObject([{ id: 'viejo', title: 'viejo viejo', unlocked: true }]);
    });
});

describe('taller de la galería', () => {
    const images = ['cg/reunion.png', 'cg/final.jpg', 'cg/suelta.webp', 'bg/bosque.jpg'];
    const unlocks = [{ scene: 'cap01/a', cg: 'reunion' }, { scene: 'cap01/b', cg: 'perdida' }];

    it('encuentra la imagen, elegida o por su nombre', () => {
        expect(catalog.map((cg) => imageOf(cg, images))).toEqual(['cg/reunion.png', 'cg/final.jpg']);
        expect(imageOf({ id: 'x', title: 'X', image: 'cg/no.png' }, images)).toBeNull();
    });
    it('dice qué falta por añadir', () => {
        expect(looseImages(catalog, images)).toEqual(['cg/suelta.webp']);
        expect(unlisted(catalog, unlocks)).toEqual(['perdida']);
    });
    it('avisa de lo que no se puede conseguir o ver', () => {
        expect(cgProblems(catalog[0], { images, unlocks })).toEqual([]);
        expect(cgProblems(catalog[1], { images: [], unlocks })).toHaveLength(2);
    });
    it('propone un título a partir del archivo', () => {
        expect([titleFrom('cg/la-reunion_final.png'), titleFrom('perdida')]).toEqual(['La reunion final', 'Perdida']);
    });
});
