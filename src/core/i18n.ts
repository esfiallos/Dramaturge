// src/core/i18n.ts — traducciones del texto que ve el jugador.
//
// La clave es el propio texto en el idioma en que se escribió: los guiones, los
// datos y las partidas guardadas no cambian con el idioma, solo lo que se enseña.
// Lo que no está traducido se ve en el original.

export type Dictionary = Readonly<Record<string, string>>;

let current = 'es';
let dictionary: Dictionary = {};

/** Idioma en el que se está jugando: `en`. */
export const language = (): string => current;

export function useLanguage(id: string, texts: Dictionary = {}): void {
    current = id;
    dictionary = texts;
}

/**
 * El texto en el idioma del jugador.
 * @param values huecos entre llaves: `t('Escena {n}', { n: 2 })`. Sin ellos no se toca ninguna llave: `{rojo}` es un estilo.
 */
export function t(text: string, values?: Record<string, string | number>): string {
    const translated = (Object.hasOwn(dictionary, text) && dictionary[text]) || text;
    return values ? translated.replace(/\{(\w+)\}/g, (hole, key) => String(values[key] ?? hole)) : translated;
}
