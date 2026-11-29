// src/core/duration.ts
//
// Duraciones de Koedan (DRM-131): una sola regla para `bg.set`, `wait` y `fx`.

/**
 * Convierte una duración de Koedan a milisegundos.
 *
 * - `'2s'`, `'1.5s'` → segundos
 * - `'500ms'`        → milisegundos
 * - `'2'`            → sin unidad: segundos (compatibilidad con `bg.set x fade 2`)
 * - un número        → ya está en milisegundos
 *
 * Devuelve `fallbackMs` si el valor no se entiende.
 */
export function parseDuration(value: string | number | null | undefined, fallbackMs = 0): number {
    if (typeof value === 'number') return Number.isFinite(value) ? value : fallbackMs;
    if (!value) return fallbackMs;

    const match = /^(\d+(?:\.\d+)?)(ms|s)?$/.exec(value.trim());
    if (!match) return fallbackMs;

    const amount = Number(match[1]);
    return match[2] === 'ms' ? Math.round(amount) : Math.round(amount * 1000);
}
