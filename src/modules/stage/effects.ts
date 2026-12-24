// src/modules/stage/effects.ts — cómo entra o sale un personaje.

export type Side = 'left' | 'right' | 'up' | 'down';

/** Aspecto de un personaje fuera de escena, relativo a su sitio. */
export interface OffstageLook {
    /** Desplazamiento en fracciones del ancho y del alto de la pantalla. */
    dx: number;
    dy: number;
    /** Tamaño relativo. */
    fx: number;
    alpha: number;
    /** 0 = silueta negra, 1 = colores normales. */
    shade: number;
}

export const ONSTAGE: Readonly<OffstageLook> = Object.freeze({ dx: 0, dy: 0, fx: 1, alpha: 1, shade: 1 });

/** Margen para que el personaje salga del todo de la pantalla. */
const MARGIN = 0.03;

/** El lado natural para entrar o salir según dónde está el personaje. */
export function nearestSide(x: number): Side {
    return x < 0.5 ? 'left' : 'right';
}

/**
 * Aspecto desde el que entra (o hacia el que sale) un personaje.
 *
 * @param x      posición del personaje (0–1)
 * @param width  ancho del personaje como fracción de la pantalla
 * @param height alto del personaje como fracción de la pantalla
 * @returns null si el efecto es un corte
 */
export function offstageLook(
    effect: string, side: Side | undefined, x: number, width: number, height: number,
): OffstageLook | null {
    switch (effect) {
        case 'fade':
        case 'dissolve':   return { ...ONSTAGE, alpha: 0 };
        case 'zoom':       return { ...ONSTAGE, alpha: 0, fx: 0.8 };
        case 'silhouette': return { ...ONSTAGE, alpha: 0, shade: 0 };
        case 'slide':      return { ...ONSTAGE, ...slideOffset(side ?? nearestSide(x), x, width, height) };
        default:           return null;
    }
}

function slideOffset(side: Side, x: number, width: number, height: number): { dx?: number; dy?: number } {
    switch (side) {
        case 'left':  return { dx: -(x + width / 2 + MARGIN) };
        case 'right': return { dx: 1 - x + width / 2 + MARGIN };
        case 'up':    return { dy: -(1 + MARGIN) };
        case 'down':  return { dy: height + MARGIN };
    }
}
