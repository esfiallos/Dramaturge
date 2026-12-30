// src/core/audio.ts — valores de música y sonidos que comparten el motor, el guardado y el editor. Sin Howler.

/** Volumen de lo que no lo indica en el guion. También es el de fábrica en Ajustes: con ambos así, suena tal cual. */
export const NORMAL_VOLUME = { bgm: 0.5, se: 0.8 } as const;

/** Milisegundos de cada fundido cuando el guion no los dice. `restore`: al cargar una partida. */
export const AUDIO_FADE = { change: 500, stopMusic: 1000, stopSound: 500, restore: 400 } as const;

/** El guion nombra los archivos sin extensión; si la lleva, se quita. */
export const baseName = (name: string) => name.replace(/\.(?:mp3|ogg|webm|m4a|wav)$/i, '');
