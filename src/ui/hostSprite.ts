// src/ui/hostSprite.ts — retrato de un personaje en el DOM (fuera del escenario de Pixi).

import { createFormatResolver } from '../modules/imageFormats.ts';

const findUrl = createFormatResolver((url) => new Promise<string>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(url);
    image.onerror = reject;
    image.src = url;
}));

/** Pone el sprite en la imagen; la oculta si no existe. */
export async function setSprite(image: HTMLImageElement, path: string | null): Promise<void> {
    image.dataset.sprite = path ?? '';
    const url = path && await findUrl(`${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`);
    if (image.dataset.sprite !== (path ?? '')) return; // ya se pidió otro
    image.hidden = !url;
    if (url) image.src = url;
}

/** Descarga por adelantado para que el cambio de pose no parpadee. */
export function preloadSprites(paths: (string | null)[]): void {
    for (const path of paths) if (path) void setSprite(new Image(), path);
}
