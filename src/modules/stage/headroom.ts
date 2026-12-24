// src/modules/stage/headroom.ts — dónde tiene la cabeza un personaje dentro de su imagen.

import type { Texture } from 'pixi.js';

/** Alto de la copia reducida que se examina. */
const SAMPLE = 96;

const measured = new WeakMap<object, number>();

/**
 * Fracción vacía en la parte alta de la imagen (0–1). Los personajes más
 * bajos suelen compartir lienzo con los altos y dejar más hueco arriba.
 */
export function headroom(texture: Texture): number {
    const { source } = texture;
    const known = measured.get(source);
    if (known !== undefined) return known;

    let top = 0;
    try {
        const width  = Math.max(1, Math.round(SAMPLE * texture.width / texture.height));
        const canvas = document.createElement('canvas');
        canvas.width  = width;
        canvas.height = SAMPLE;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(source.resource as CanvasImageSource, 0, 0, width, SAMPLE);
        const { data } = context.getImageData(0, 0, width, SAMPLE);
        const firstOpaque = data.findIndex((value, index) => index % 4 === 3 && value > 100);
        if (firstOpaque > 0) top = Math.floor(firstOpaque / 4 / width) / SAMPLE;
    } catch {
        // Imagen que no se puede leer: se supone que ocupa todo el alto.
    }
    measured.set(source, top);
    return top;
}
