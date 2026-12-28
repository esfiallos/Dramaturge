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
    /** Vueltas sobre sí mismo que le faltan, como un recorte de papel. */
    turn: number;
}

export const ONSTAGE: Readonly<OffstageLook> = Object.freeze({ dx: 0, dy: 0, fx: 1, alpha: 1, shade: 1, turn: 0 });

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
        case 'paper':      return { ...ONSTAGE, turn: 1.25 }; // acaba de canto: no se ve
        case 'slide':      return { ...ONSTAGE, ...slideOffset(side ?? nearestSide(x), x, width, height) };
        default:           return null;
    }
}

/**
 * Cuánto se ve de frente un personaje: 1 entero, 0 de canto, -1 en espejo.
 * @param flip 1 normal, -1 en espejo; entre medias, girando
 */
export function paperFacing(flip: number, turn: number): number {
    return Math.sin(flip * Math.PI / 2) * Math.cos(turn * 2 * Math.PI);
}

/** El papel pierde luz al ponerse de canto. */
export function paperLight(facing: number): number {
    return 0.6 + 0.4 * Math.abs(facing);
}

/**
 * Quién destaca: 1 habla, -1 escucha, 0 como siempre.
 * Con uno solo, o si habla alguien que no está en escena, no destaca nadie.
 */
export function focusOf(id: string, speaker: string | null, present: ReadonlySet<string>): number {
    if (speaker === null || present.size < 2 || !present.has(speaker)) return 0;
    return id === speaker ? 1 : -1;
}

function slideOffset(side: Side, x: number, width: number, height: number): { dx?: number; dy?: number } {
    switch (side) {
        case 'left':  return { dx: -(x + width / 2 + MARGIN) };
        case 'right': return { dx: 1 - x + width / 2 + MARGIN };
        case 'up':    return { dy: -(1 + MARGIN) };
        case 'down':  return { dy: height + MARGIN };
    }
}
