// src/modules/stage/headroom.ts — qué parte de su imagen ocupa un personaje: la cabeza y la silueta.

import type { Texture } from 'pixi.js';

/** Alto de la copia reducida que se examina. */
const SAMPLE = 96;
/** Opacidad (0–255) desde la que un píxel es personaje. */
const OPAQUE = 100;

const measured = new WeakMap<object, number>();

/** Copia reducida de la imagen; null si no se puede leer. */
function sample(texture: Texture): ImageData | null {
    try {
        const width  = Math.max(1, Math.round(SAMPLE * texture.width / texture.height));
        const canvas = document.createElement('canvas');
        canvas.width  = width;
        canvas.height = SAMPLE;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(texture.source.resource as CanvasImageSource, 0, 0, width, SAMPLE);
        return context.getImageData(0, 0, width, SAMPLE);
    } catch {
        return null; // se supone que ocupa toda la imagen
    }
}

/** Puntos que ocupa el personaje, con su alto como unidad: x desde el centro, y negativa hacia arriba. */
export function silhouette(texture: Texture): { x: number; y: number }[] {
    const picture = sample(texture);
    const points: { x: number; y: number }[] = [];
    if (picture) {
        const { width, data } = picture;
        for (let index = 3; index < data.length; index += 4) {
            if (data[index] <= OPAQUE) continue;
            const pixel = (index - 3) / 4;
            points.push({ x: (pixel % width + 0.5 - width / 2) / SAMPLE, y: (Math.floor(pixel / width) + 0.5) / SAMPLE - 1 });
        }
    }
    return points.length ? points : [{ x: 0, y: -0.5 }];
}

/**
 * Fracción vacía en la parte alta de la imagen (0–1). Los personajes más
 * bajos suelen compartir lienzo con los altos y dejar más hueco arriba.
 */
export function headroom(texture: Texture): number {
    const { source } = texture;
    const known = measured.get(source);
    if (known !== undefined) return known;

    const picture = sample(texture);
    const firstOpaque = picture?.data.findIndex((value, index) => index % 4 === 3 && value > OPAQUE) ?? 0;
    const top = firstOpaque > 0 ? Math.floor(firstOpaque / 4 / picture!.width) / SAMPLE : 0;
    measured.set(source, top);
    return top;
}
