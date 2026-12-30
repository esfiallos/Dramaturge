// src/modules/richText.ts — pinta en el DOM el texto con estilos. Su CSS: src/ui/styles/rich.css.

import { graphemes } from '../core/graphemes.ts';
import { isStyled, parseMarkup, type TextStyle } from '../core/markup.ts';

/** Clase y estilo de un tramo; también los usa el editor. */
export function richAttributes({ color, bold, italic, motion, slow }: TextStyle): { class: string; style: string } {
    const free = color?.startsWith('#');
    return {
        class: ['rich', color && !free && `rich--${color}`, bold && 'rich--b', italic && 'rich--i', motion && `rich--${motion}`, slow && 'rich--lento'].filter(Boolean).join(' '),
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

/** Letras sueltas, para que cada una se mueva a su aire. Las de una palabra no se separan al cambiar de línea. */
export function movingLetters(text: string, start = 0): { nodes: Node[]; letters: HTMLSpanElement[] } {
    const letters: HTMLSpanElement[] = [];
    const nodes = text.split(/(\s+)/).filter(Boolean).map((word) => {
        const group = document.createElement('span');
        group.className = /\s/.test(word) ? 'rich__space' : 'rich__word';
        for (const char of graphemes(word)) {
            const letter = document.createElement('span');
            letter.textContent = char;
            letter.style.setProperty('--letter', String(start + letters.length));
            letters.push(letter);
            group.append(letter);
        }
        return group;
    });
    return { nodes, letters };
}

/**
 * El texto completo. Nunca interpreta HTML.
 * @param isMoving las letras animadas se mueven; en el historial, no
 */
export const richText = (source: string, isMoving = false): (Node | string)[] => {
    let count = 0;
    return parseMarkup(source).runs.flatMap(({ text, style, pause, isBreak }): (Node | string)[] => {
        if (pause !== undefined) return [];
        if (isBreak) return [document.createElement('br')];
        if (!isStyled(style)) return [text];
        const span = styledSpan(style);
        if (isMoving && style.motion) {
            const { nodes, letters } = movingLetters(text, count);
            count += letters.length;
            span.append(...nodes);
        } else span.textContent = text;
        return [span];
    });
};
