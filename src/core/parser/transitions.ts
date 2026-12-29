// src/core/parser/transitions.ts — transiciones de pantalla de `bg.set` y `goto`, y qué admite cada una.
// Una nueva se añade aquí, en `TIMING`, en el telón (`curtain.ts`) y en el catálogo del editor.

export const TRANSITIONS = {
    iris:   { side: false, at: true },
    wipe:   { side: true,  at: false },
    clock:  { side: false, at: false },
    burn:   { side: false, at: true },
    slash:  { side: false, at: false },
    shards: { side: false, at: true },
    lines:  { side: false, at: true },
    eyes:   { side: false, at: false },
    whip:   { side: true,  at: false },
} as const;

export type ScreenEffect = keyof typeof TRANSITIONS;

export const isScreenEffect = (effect: string | undefined): effect is ScreenEffect => effect !== undefined && Object.hasOwn(TRANSITIONS, effect);
