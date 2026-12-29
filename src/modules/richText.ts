// src/modules/richText.ts — pinta en el DOM el texto con estilos. Su CSS: src/ui/styles/rich.css.

import { isStyled, parseMarkup, type TextStyle } from '../core/markup.ts';

/** Clase y estilo de un tramo; también los usa el editor. */
export function richAttributes({ color, bold, italic }: TextStyle): { class: string; style: string } {
    const free = color?.startsWith('#');
    return {
        class: ['rich', color && !free && `rich--${color}`, bold && 'rich--b', italic && 'rich--i'].filter(Boolean).join(' '),
        style: free ? `color: ${color}` : '',
    };
}

/** Elemento vacío con el estilo de un tramo. */
export function styledSpan(style: TextStyle): HTMLSpanElement {
    const span = document.createElement('span');
    if (!isStyled(style)) return span;
    const attributes = richAttributes(style);
    span.className = attributes.class;
    if (attributes.style) span.style.cssText = attributes.style;
    return span;
}

/** El texto completo. Nunca interpreta HTML. */
export const richText = (source: string): (Node | string)[] => parseMarkup(source).runs.map(({ text, style }) => {
    if (!isStyled(style)) return text;
    const span = styledSpan(style);
    span.textContent = text;
    return span;
});
