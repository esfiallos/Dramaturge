// El mensaje cifrado: letras o símbolos, y debajo de cada uno, cómo se va leyendo.

import { t } from '../../../core/i18n.ts';
import { codeLines, isLetter, plain, symbolSvg } from '../../../modules/puzzle/ciphers.ts';
import type { Cipher, CipherMethod } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';
import type { Desk } from './desk.ts';

export function letterNode(char: string, method: CipherMethod): Node {
    if (method !== 'symbols' || !isLetter(char)) return document.createTextNode(char);
    return h('span', { class: 'puzzle__symbol', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${symbolSvg(char)}</svg>` });
}

/** Nombre de un signo para quien no lo ve. Un símbolo no puede decir qué letra es. */
export const codeName = (code: string, method: CipherMethod, desk: Desk) =>
    (method === 'symbols' ? t('Símbolo {n}', { n: desk.codes.indexOf(code) + 1 }) : code);

/** Marca los elementos del signo señalado. */
export const markCurrent = (elements: { code: string; element: HTMLElement }[], desk: Desk) => {
    for (const { code, element } of elements) element.toggleAttribute('data-current', code === desk.current);
};

/**
 * Las palabras no se parten entre líneas.
 * @param options.desk con ella, los signos se tocan; `reads`: se ve debajo cómo se leen; `writes`: se pueden anotar con el teclado
 */
export function secretNode(message: string, cipher: Cipher, { desk, reads = false, writes = false }: { desk?: Desk; reads?: boolean; writes?: boolean } = {}): HTMLElement {
    const { method } = cipher;
    const cells: { code: string; element: HTMLButtonElement; reading: HTMLElement }[] = [];
    const unit = ({ text, isCode }: { text: string; isCode: boolean }) => {
        if (!desk) return h('span', { class: 'puzzle__sign' }, letterNode(text, method));
        if (!isCode) return h('span', { class: 'puzzle__sign' }, text);
        const reading = h('b', {});
        const element = h('button', { type: 'button', class: 'puzzle__cell', tabindex: '-1', on: { click: () => desk.select(text) } },
            h('span', {}, letterNode(text, method)), reads ? reading : null);
        cells.push({ code: text, element, reading });
        return element;
    };
    const lines = codeLines(message, cipher).map((words) => h('p', {}, ...words.flatMap((word, i) => [
        ...(i ? [' '] : []), h('span', { class: 'puzzle__word' }, ...word.map(unit))])));
    const isPicture = !desk && method === 'symbols';
    const root = h('div', {
        class: 'puzzle__secret', 'data-method': method, 'data-live': !!desk,
        ...(isPicture && { role: 'img', 'aria-label': t('Mensaje escrito con símbolos') }), ...(desk && { role: 'group', 'aria-label': t('Mensaje cifrado') }),
    }, ...lines);
    if (!desk) return root;

    desk.watch(() => {
        markCurrent(cells, desk);
        for (const { code, element, reading } of cells) {
            const letter = desk.read(code);
            reading.textContent = letter;
            const name = codeName(code, method, desk);
            element.setAttribute('aria-label', letter && reads ? t('{letra} se lee {otra}', { letra: name, otra: letter }) : name);
        }
        // Una sola parada con el tabulador; dentro, las flechas.
        if (!root.contains(document.activeElement)) focusable(Math.max(cells.findIndex(({ code }) => code === desk.current), 0));
    });
    function focusable(index: number) {
        cells.forEach(({ element }, i) => { element.tabIndex = i === index ? 0 : -1; });
    }
    const goTo = (index: number) => {
        const cell = cells[(index + cells.length) % cells.length];
        focusable(cells.indexOf(cell));
        cell.element.focus({ preventScroll: true });
        desk.select(cell.code);
    };
    root.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const here = cells.findIndex(({ element }) => element === document.activeElement);
        const letter = plain(event.key);
        if (event.key === 'ArrowRight') goTo(here + 1);
        else if (event.key === 'ArrowLeft') goTo(here - 1);
        else if (writes && letter.length === 1 && isLetter(letter)) {
            desk.guess(letter);
            goTo(nextCell(here));
        } else if (writes && (event.key === 'Backspace' || event.key === 'Delete')) desk.erase();
        else return;
        event.preventDefault();
    });
    /** La siguiente aparición del signo que ha quedado señalado. */
    function nextCell(from: number): number {
        const order = [...cells.keys()].map((i) => (from + i) % cells.length);
        return order.find((i) => cells[i].code === desk!.current) ?? from;
    }
    return root;
}
