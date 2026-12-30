// Cuaderno de pruebas: se señala un signo y se le da una letra, que aparece en todo el mensaje.

import { t } from '../../../core/i18n.ts';
import { ALPHABET } from '../../../modules/puzzle/ciphers.ts';
import type { CipherMethod } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';
import type { Desk } from './desk.ts';
import { codeName, letterNode } from './letters.ts';

export function notebookNode(desk: Desk, method: CipherMethod): HTMLElement {
    const sign = h('b', { class: 'puzzle__asked' });
    const keys = ALPHABET.map((letter) => ({
        letter, element: h('button', { type: 'button', class: 'puzzle__try', on: { click: () => desk.guess(letter) } }, letter),
    }));
    const erase = h('button', { type: 'button', class: 'puzzle__plain', on: { click: () => desk.erase() } }, t('Borrar'));
    const eraseAll = h('button', { type: 'button', class: 'puzzle__plain', on: { click: () => desk.eraseAll() } }, t('Borrar todo'));

    desk.watch(() => {
        const code = desk.current ?? '';
        sign.replaceChildren(letterNode(code, method));
        for (const { letter, element } of keys) {
            const codes = desk.codesFor(letter);
            element.setAttribute('aria-pressed', String(codes.includes(code)));
            element.toggleAttribute('data-used', codes.length > 0);
            element.toggleAttribute('data-clash', codes.length > 1);
            element.setAttribute('aria-label', codes.length ? t('{letra}, ya usada en {signos}', { letra: letter, signos: codes.map((one) => codeName(one, method, desk)).join(', ') }) : letter);
        }
        erase.disabled = desk.guessOf(code) === undefined;
        eraseAll.disabled = desk.codes.every((one) => desk.guessOf(one) === undefined);
    });
    return h('div', { class: 'puzzle__notebook' },
        h('p', { class: 'puzzle__caption' }, t('Toca un signo del mensaje y dale una letra.'), ' ', sign),
        h('div', { class: 'puzzle__tries' }, ...keys.map(({ element }) => element)),
        h('div', { class: 'puzzle__erase' }, erase, eraseAll));
}
