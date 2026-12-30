// src/core/values.ts — el valor de un dato dentro del texto: `Hola, {flag.nombre}`, `{score}`, `{coins}`. Puro.

import { isValueTag } from './markup.ts';
import type { GameState } from './State.ts';

/** `\{…` se deja como está; `{…}` puede ser un dato. */
const TAG = /\\+\{|\{([^{}]*)\}/g;

/** Los datos que nombra el texto y cuánto valen ahora; undefined si no nombra ninguno. */
export function valuesIn(text: string, state: Pick<GameState, 'getFlag' | 'score' | 'coins'>): Record<string, string> | undefined {
    const names = [...text.matchAll(TAG)].flatMap(([, name]) => (name !== undefined && isValueTag(name) ? [name] : []));
    if (!names.length) return undefined;
    return Object.fromEntries(names.map((name) => [name,
        String(name === 'score' || name === 'coins' ? state[name] : state.getFlag(name.slice('flag.'.length), ''))]));
}

/** Escribe los valores en su sitio. Lo que tecleó el jugador no puede traer etiquetas. */
export const withValues = (text: string, values: Record<string, string> | undefined): string =>
    (values ? text.replace(TAG, (tag, name?: string) => (name !== undefined && name in values ? asText(values[name]) : tag)) : text);

/** Un texto ajeno al guion, para que se lea tal cual. */
export const asText = (value: string) => value.replace(/\{/g, '\\{');
