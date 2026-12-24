// tests/image-formats.test.ts
//
// DRM-132 — Cada imagen prueba formatos una sola vez por sesión.

import { describe, it, expect, vi } from 'vitest';
import { createFormatResolver } from '../src/modules/imageFormats.ts';

/** Simula un servidor que solo tiene estos archivos. */
function fakeServer(existing: string[]) {
    const load = vi.fn(async (url: string) => {
        if (!existing.includes(url)) throw new Error(`404 ${url}`);
        return `textura:${url}`;
    });
    return { load, loadImage: createFormatResolver(load) };
}

describe('DRM-132 — createFormatResolver', () => {

    it('la primera carga prueba formatos hasta encontrar el real', async () => {
        const { load, loadImage } = fakeServer(['/bg/forest.jpg']);

        expect(await loadImage('/bg/forest')).toBe('textura:/bg/forest.jpg');
        expect(load.mock.calls.map(([url]) => url)).toEqual([
            '/bg/forest.webp', '/bg/forest.png', '/bg/forest.jpg',
        ]);
    });

    it('las siguientes cargas van directo al formato real', async () => {
        const { load, loadImage } = fakeServer(['/bg/forest.jpg']);
        await loadImage('/bg/forest');
        load.mockClear();

        await loadImage('/bg/forest');
        await loadImage('/bg/forest');
        expect(load.mock.calls.map(([url]) => url)).toEqual(['/bg/forest.jpg', '/bg/forest.jpg']);
    });

    it('una extensión explícita se prueba primero', async () => {
        const { load, loadImage } = fakeServer(['/s/v_idle.png']);

        expect(await loadImage('/s/v_idle.png')).toBe('textura:/s/v_idle.png');
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('una extensión equivocada se corrige una vez y luego se recuerda', async () => {
        const { load, loadImage } = fakeServer(['/s/v_idle.png']);

        await loadImage('/s/v_idle.webp');
        load.mockClear();
        await loadImage('/s/v_idle.webp');
        expect(load.mock.calls.map(([url]) => url)).toEqual(['/s/v_idle.png']);
    });

    it('una imagen que no existe devuelve null y no se vuelve a probar', async () => {
        const { load, loadImage } = fakeServer([]);

        expect(await loadImage('/bg/void')).toBeNull();
        expect(load).toHaveBeenCalledTimes(4);
        expect(await loadImage('/bg/void')).toBeNull();
        expect(load).toHaveBeenCalledTimes(4);
    });

    it('dos cargas simultáneas de la misma imagen comparten las pruebas', async () => {
        const { load, loadImage } = fakeServer(['/bg/forest.jpg']);

        const [a, b] = await Promise.all([loadImage('/bg/forest'), loadImage('/bg/forest')]);
        expect(a).toBe(b);
        expect(load).toHaveBeenCalledTimes(3);
    });
});
