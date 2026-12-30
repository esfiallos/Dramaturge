// src/core/graphemes.ts — caracteres como los ve quien lee. Puro.

const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });

/** Separa en caracteres visibles: un emoji o una letra con tilde cuentan como uno. */
export function graphemes(text: string): string[] {
    return Array.from(segmenter.segment(text), ({ segment }) => segment);
}
