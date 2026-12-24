// src/ui/hostSprite.ts — retrato de un personaje en el DOM (fuera del escenario de Pixi).

import { createFormatResolver } from '../modules/imageFormats.ts';

const findUrl = createFormatResolver((url) => new Promise<string>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(url);
    image.onerror = reject;
    image.src = url;
}));

const headrooms = new Map<string, Promise<number>>();

/** Fracción transparente por encima del personaje: cada dibujo deja un margen distinto. */
function headroomOf(url: string): Promise<number> {
    let headroom = headrooms.get(url);
    if (!headroom) {
        headroom = measure(url).catch(() => 1);
        headrooms.set(url, headroom);
    }
    return headroom;
}

async function measure(url: string): Promise<number> {
    const image = new Image();
    image.src = url;
    await image.decode();
    const size = 100;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) return Math.floor(i / 4 / size) / size;
    return 1;
}

/** Pone el sprite en la imagen; la oculta si no existe. Deja en `--headroom` su margen superior. */
export async function setSprite(image: HTMLImageElement, path: string | null): Promise<void> {
    image.dataset.sprite = path ?? '';
    const url = path && await findUrl(`${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`);
    const headroom = url ? await headroomOf(url) : 1;
    if (image.dataset.sprite !== (path ?? '')) return; // ya se pidió otro
    image.style.setProperty('--headroom', String(headroom));
    image.hidden = !url;
    if (url) image.src = url;
}

/** Descarga por adelantado para que el cambio de pose no parpadee. */
export function preloadSprites(paths: (string | null)[]): void {
    for (const path of paths) if (path) void setSprite(new Image(), path);
}
