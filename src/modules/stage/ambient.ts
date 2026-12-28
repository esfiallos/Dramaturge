// src/modules/stage/ambient.ts — fondos vivos: el movimiento continuo y la profundidad (parallax).

import type { CameraState } from './camera.ts';

export type Motion = 'drift' | 'sway';
export const MOTIONS: readonly Motion[] = ['drift', 'sway'];

/** Segundos que tarda en empezar o en detenerse. */
export const MOTION_FADE = 1.5;

export interface AmbientView {
    scale: number;
    /** Radianes. */
    rotation: number;
    /** Desplazamiento en fracciones del ancho y del alto de la pantalla. */
    x: number;
    y: number;
}

/** Parte del margen que se recorre: lo demás es holgura para no enseñar el borde. */
const REACH = 0.9;
const SWAY_ANGLE = 0.9 * Math.PI / 180;

const wave = (seconds: number, period: number, phase = 0) => Math.sin(seconds / period * 2 * Math.PI + phase);

/**
 * Cómo se ve el fondo en un instante. Se agranda lo justo para moverse sin enseñar sus bordes.
 *
 * @param amount 0 = quieto, 1 = movimiento completo
 */
export function ambientView(motion: Motion, seconds: number, amount: number, width: number, height: number): AmbientView {
    if (motion === 'drift') {
        // Periodos que no encajan entre sí: no se nota que se repite.
        const extra = amount * (0.09 + 0.03 * wave(seconds, 38));
        return {
            scale: 1 + extra, rotation: 0,
            x: extra / 2 * REACH * wave(seconds, 31), y: extra / 2 * REACH * 0.7 * wave(seconds, 43),
        };
    }
    const angle = SWAY_ANGLE * amount;
    const cover = Math.cos(angle) + Math.sin(angle) * Math.max(width / height, height / width);
    const extra = 0.035 * amount;
    return {
        scale: cover + extra, rotation: angle * wave(seconds, 7),
        x: extra / 2 * REACH * wave(seconds, 7, 1), y: extra / 2 * REACH * wave(seconds, 5.3),
    };
}

/** Cuánto acompaña el fondo a la cámara: 1 sería pegado a los personajes. */
const DEPTH = 0.6;

/** La cámara tal como la nota el fondo: está más lejos, así que se mueve y crece menos. */
export function farCamera({ zoom, x, y, roll }: CameraState): CameraState {
    return { zoom: 1 + (Math.max(zoom, 1) - 1) * DEPTH, x: 0.5 + (x - 0.5) * DEPTH, y: 0.5 + (y - 0.5) * DEPTH, roll };
}
