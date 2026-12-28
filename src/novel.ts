// src/novel.ts — lo único que el motor sabe de la novela que está ejecutando.
//
// Dramaturge es el motor. La novela son estos datos, los guiones de
// `public/scripts/`, los assets y `public/characters.json`.
// Lo que hay ahora es una historia de prueba: para empezar la de verdad se
// cambia este archivo y ese contenido, no el motor.

import type { PuzzleHost } from './modules/puzzle/types.ts';

export interface Novel {
    title: string;
    subtitle: string;
    /** Emblema sobre el título: ruta de imagen, o null para mostrar el logo del motor. */
    emblem: string | null;
    /** Primera escena, sin `.dan`. */
    startScene: string;
    /** Quién acompaña los acertijos. Cada puzzle puede cambiarlo con su campo `host`. */
    puzzleHost: PuzzleHost;
}

export const NOVEL: Novel = {
    title:      'Dramaturge',
    subtitle:   'Historia de prueba',
    emblem:     null,
    startScene: 'cap01/scene_01',
    puzzleHost: {
        character: 'valeria',
        poses: { thinking: 'sorpresa', pass: 'neutral', fail: 'triste' },
    },
};
