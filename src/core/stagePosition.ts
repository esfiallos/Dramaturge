// src/core/stagePosition.ts — posiciones horizontales del escenario.

/** Posición de cada sitio con nombre, como fracción del ancho. */
export const SLOT_X: Readonly<Record<string, number>> = Object.freeze({ left: 0.2, center: 0.5, right: 0.8 });

/** Convierte `left`, `center`, `right` o una fracción (`0.7`) en una fracción del ancho. */
export function positionToX(position: string | undefined, fallback = SLOT_X.center): number {
    if (position === undefined) return fallback;
    const x = SLOT_X[position] ?? Number(position);
    return Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : fallback;
}
