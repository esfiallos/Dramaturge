// src/core/gallery.ts — ilustraciones que el jugador puede conseguir y cuáles tiene ya.
//
// El catálogo es `public/gallery.json` y se edita en /dev/gallery.html.
// Lo desbloqueado vive en la tabla `gallery` de la DB: aquí solo se juntan.

import type { CgEntry } from './database/db.ts';

/** Una ilustración del catálogo. Su ID es el que nombra `unlock` en el guion. */
export interface CgData {
    id: string;
    title: string;
    /** Desde `public/assets/`: `cg/reunion.png`. Sin ella se busca `cg/<id>`. */
    image?: string;
    /** Lo que se lee en su hueco mientras no se consigue. */
    hint?: string;
    /** Lo que se lee debajo del título al verla. */
    text?: string;
    /** Línea aparte y más pequeña: una frase, una fecha, quién la dibujó. */
    note?: string;
}

/** Un hueco de la galería. */
export interface GalleryItem {
    id: string;
    title: string;
    hint: string;
    text: string;
    note: string;
    unlocked: boolean;
    /** Direcciones donde puede estar la imagen, por orden. Vacío si aún no se tiene. */
    sources: string[];
}

const EXTENSIONS = ['webp', 'png', 'jpg', 'jpeg'];
const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const guess = (path: string) => EXTENSIONS.map((extension) => `${path}.${extension}`);

/**
 * La galería en el orden del catálogo. Lo que se desbloqueó sin estar en él
 * va al final, para que nadie pierda nada.
 */
export function galleryItems(catalog: CgData[], unlocked: CgEntry[]): GalleryItem[] {
    const owned = new Map(unlocked.map((entry) => [entry.id, entry]));
    const known = new Set(catalog.map(({ id }) => id));
    return [
        ...catalog.map(({ id, title, image, hint = '', text = '', note = '' }) => ({
            id, title, hint, text, note, unlocked: owned.has(id),
            sources: !owned.has(id) ? [] : image ? [ASSETS + image] : guess(`${ASSETS}cg/${id}`),
        })),
        ...unlocked.filter(({ id }) => !known.has(id))
            .map(({ id, title, path }) => ({ id, title, hint: '', text: '', note: '', unlocked: true, sources: guess(path) })),
    ];
}

/** Si el archivo falla, la galería enseña lo desbloqueado sin catálogo. */
export async function loadGallery(): Promise<CgData[]> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}gallery.json`);
        if (!response.ok) throw new Error('No se pudo leer public/gallery.json.');
        return await response.json();
    } catch (error) {
        console.error('[Galería]', error);
        return [];
    }
}
