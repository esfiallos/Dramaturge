// Velocidad del texto que eligió el jugador. Vale para todas sus partidas.

import { TEXT_SPEEDS, type TextSpeed } from '../modules/Typewriter.ts';

const STORAGE_KEY = 'dramaturge.textSpeed';

export function loadTextSpeed(): TextSpeed {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && saved in TEXT_SPEEDS) return saved as TextSpeed;
    } catch {
        // Almacenamiento bloqueado: velocidad normal.
    }
    return 'normal';
}

export function saveTextSpeed(speed: TextSpeed): void {
    try {
        localStorage.setItem(STORAGE_KEY, speed);
    } catch {
        // Sin almacenamiento, dura solo esta sesión.
    }
}
