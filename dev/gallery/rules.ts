// dev/gallery/rules.ts — galería del taller: qué falta por añadir y avisos. Puro: sin DOM ni red.

import type { CgData } from '../../src/core/gallery.ts';
import type { Project } from '../project.ts';

type Known = Pick<Project, 'images' | 'unlocks'>;

/** Escenas que la desbloquean. */
export const scenesOf = (id: string, unlocks: Known['unlocks']): string[] =>
    unlocks.filter(({ cg }) => cg === id).map(({ scene }) => scene);

/** Archivo que se verá: el elegido o, si no se eligió, el que se llama como ella. Null si no hay. */
export function imageOf({ id, image }: CgData, images: string[]): string | null {
    if (image) return images.includes(image) ? image : null;
    return images.find((file) => file.replace(/\.\w+$/, '') === `cg/${id}`) ?? null;
}

/** Imágenes de `assets/cg/` que ninguna ilustración usa todavía. */
export function looseImages(cgs: CgData[], images: string[]): string[] {
    const used = new Set(cgs.map((cg) => imageOf(cg, images)));
    return images.filter((image) => image.startsWith('cg/') && !used.has(image));
}

/** Las que el guion desbloquea y no están en la galería. */
export function unlisted(cgs: CgData[], unlocks: Known['unlocks']): string[] {
    const known = new Set(cgs.map(({ id }) => id));
    return [...new Set(unlocks.map(({ cg }) => cg))].filter((id) => !known.has(id));
}

/** Lo que impide conseguirla o verla. */
export function cgProblems(cg: CgData, { images, unlocks }: Known): string[] {
    const problems: string[] = [];
    if (!imageOf(cg, images)) problems.push(cg.image ? `Falta la imagen ${cg.image}.` : 'Todavía no tiene imagen.');
    if (!scenesOf(cg.id, unlocks).length) problems.push('Ninguna escena la desbloquea: el jugador no podrá conseguirla.');
    return problems;
}

/** `cg/la-reunion_final.png` → `La reunion final`: un título para empezar. */
export function titleFrom(image: string): string {
    const words = image.replace(/^.*\//, '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim();
    return words ? words[0].toUpperCase() + words.slice(1) : 'Sin título';
}
