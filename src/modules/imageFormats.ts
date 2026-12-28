// src/modules/imageFormats.ts
//
// DRM-132 — Cada imagen prueba formatos una sola vez por sesión.
//
// Los scripts nombran imágenes sin extensión (`bg.set forest`) y el motor
// prueba webp → png → jpg → jpeg. Antes, cada carga repetía las pruebas
// fallidas (dos 404 por fondo, uno por cada cambio de pose). Ahora se
// recuerda qué formato existe y qué imagen no existe en ningún formato.
// La solución definitiva es el manifiesto generado en build (DRM-024).

export const IMAGE_FORMATS = ['webp', 'png', 'jpg', 'jpeg'] as const;

/**
 * Envuelve una función de carga para que recuerde el formato real de cada imagen.
 *
 * @param load - Carga una URL completa; debe rechazar si no existe.
 * @param formats - Extensiones que se prueban, en orden.
 * @returns Una función que recibe la ruta con o sin extensión y devuelve
 *          lo cargado, o null si no existe en ningún formato.
 */
export function createFormatResolver<T>(load: (url: string) => Promise<T>, formats: readonly string[] = IMAGE_FORMATS) {
    /** ruta sin extensión → URL que funcionó (o null si ninguna existe) */
    const resolvedUrls = new Map<string, string | null>();
    /** Cargas en curso, para que dos peticiones simultáneas no prueben dos veces. */
    const pending = new Map<string, Promise<T | null>>();

    async function probe(base: string, order: readonly string[]): Promise<T | null> {
        for (const format of order) {
            const url = `${base}.${format}`;
            try {
                const result = await load(url);
                resolvedUrls.set(base, url);
                return result;
            } catch {
                // probar el siguiente formato
            }
        }
        resolvedUrls.set(base, null);
        return null;
    }

    return async function loadImage(path: string): Promise<T | null> {
        const existingFormat = formats.find(format => path.toLowerCase().endsWith(`.${format}`));
        const base = existingFormat ? path.slice(0, -(existingFormat.length + 1)) : path;

        if (resolvedUrls.has(base)) {
            const url = resolvedUrls.get(base);
            return url ? load(url) : null;
        }

        const inFlight = pending.get(base);
        if (inFlight) return inFlight;

        const order = existingFormat
            ? [existingFormat, ...formats.filter(format => format !== existingFormat)]
            : formats;

        const promise = probe(base, order).finally(() => pending.delete(base));
        pending.set(base, promise);
        return promise;
    };
}
