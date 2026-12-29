// Cómo se dibujan las letras de un mensaje: normales o con símbolos.

import { t } from '../../../core/i18n.ts';
import { isLetter, symbolSvg } from '../../../modules/puzzle/ciphers.ts';
import type { CipherMethod } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';

export function letterNode(char: string, method: CipherMethod): Node {
    if (method !== 'symbols' || !isLetter(char)) return document.createTextNode(char);
    return h('span', { class: 'puzzle__symbol', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${symbolSvg(char)}</svg>` });
}

/** Texto ya cifrado. Las palabras no se parten entre líneas. */
export function secretNode(secret: string, method: CipherMethod): HTMLElement {
    const lines = secret.split('\n').map((line) => h('p', {}, ...line.split(' ').flatMap((word, i) => [
        ...(i ? [' '] : []), h('span', { class: 'puzzle__word' }, ...[...word].map((char) => letterNode(char, method)))])));
    return h('div', { class: 'puzzle__secret', ...(method === 'symbols' && { role: 'img', 'aria-label': t('Mensaje escrito con símbolos') }) }, ...lines);
}
