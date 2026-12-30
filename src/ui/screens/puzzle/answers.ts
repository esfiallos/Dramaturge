// Zona de respuesta de cada tipo de acertijo. Todas se usan con ratón, con el dedo y con teclado.
// El elemento con `data-focus` recibe el foco al abrir.

import { t } from '../../../core/i18n.ts';
import { isBlank, shuffled, wheelSymbols } from '../../../modules/puzzle/answers.ts';
import { isLetter, plain } from '../../../modules/puzzle/ciphers.ts';
import type { ItemData } from '../../../core/items.ts';
import { itemPicture } from '../../itemPicture.ts';
import { customAnswers, type PuzzleTools } from '../../../modules/puzzle/plugins.ts';
import type { AnswerOf, AnswerSpec, AnswerType, PuzzleAnswer } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import { assetUrl } from './pieces.ts';

interface AnswerContext extends PuzzleTools {
    items: ItemData[];
    /** Respuesta provisional, o null si aún no está completa. */
    set: (answer: PuzzleAnswer) => void;
}

type AnswerRenderer<T extends AnswerType> = (spec: AnswerOf<T>, context: AnswerContext) => HTMLElement;

/** Botones que se marcan; con `multiple`, varios a la vez. */
function pick<T>(className: string, options: { value: T; content: (Node | string)[] }[], multiple: boolean, onPick: (values: T[]) => void): HTMLElement {
    const picked = new Set<number>();
    const buttons = options.map(({ content }, i) => h('button', {
        type: 'button', class: `${className}__option`, 'aria-pressed': 'false',
        on: { click: () => {
            if (picked.has(i) && multiple) picked.delete(i);
            else {
                if (!multiple) picked.clear();
                picked.add(i);
            }
            buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(picked.has(j))));
            onPick([...picked].sort((a, b) => a - b).map((index) => options[index].value));
        } },
    }, ...content));
    return h('div', { class: className }, ...buttons);
}

const round = (name: Parameters<typeof icon>[0], label: string, click: () => void) =>
    h('button', { type: 'button', class: 'puzzle__round', 'aria-label': label, html: icon(name), on: { click } });

const key = (label: string, click: () => void, name = label) =>
    h('button', { type: 'button', class: 'puzzle__key', 'aria-label': name, tabindex: '-1', on: { click } }, label);

/** Teclas del teclado físico, mientras no se escriba con Ctrl, Alt… */
const onKeys = (element: HTMLElement, handle: (key: string) => boolean | void) => element.addEventListener('keydown', (event) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && handle(event.key)) event.preventDefault();
});

const RENDERERS: { [T in AnswerType]: AnswerRenderer<T> } = {
    choice: ({ options, correct }, { set }) => {
        const multiple = correct.length > 1;
        const list = pick('puzzle__choices', options.map((text, value) => ({ value, content: [text] })), multiple,
            (values) => set(values.length ? values : null));
        if (multiple) list.prepend(h('p', { class: 'puzzle__caption' }, t('Puedes elegir más de una.')));
        return list;
    },

    text: (_spec, { set }) => {
        const input = h('input', {
            type: 'text', class: 'puzzle__input', placeholder: t('Escribe tu respuesta'), 'aria-label': t('Tu respuesta'), 'data-focus': true,
            autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
            on: { input: () => set(input.value.trim() || null) },
        });
        return input;
    },

    number: ({ unit }, { set }) => {
        let value = '';
        const digits = h('output', { class: 'puzzle__digits' });
        const press = (symbol: string) => {
            if (symbol === '⌫') value = value.slice(0, -1);
            else if (symbol === '−') value = value.startsWith('-') ? value.slice(1) : `-${value}`;
            else if (value.length >= 10 || (symbol === ',' && (value.includes(',') || !/\d/.test(value)))) return;
            else value += symbol;
            digits.textContent = value.replace('-', '−');
            set(/\d$/.test(value) ? value : null);
        };
        const root = h('div', { class: 'puzzle__pad', tabindex: '0', 'data-focus': true, 'aria-label': t('Escribe el número') },
            h('div', { class: 'puzzle__display' }, digits, unit ? h('span', {}, unit) : null, key('⌫', () => press('⌫'), t('Borrar'))),
            h('div', { class: 'puzzle__keys-3' }, ...['7', '8', '9', '4', '5', '6', '1', '2', '3', '−', '0', ','].map((symbol) =>
                key(symbol, () => press(symbol), { '−': t('Cambiar el signo'), ',': t('Coma') }[symbol] ?? symbol))));
        onKeys(root, (pressed) => {
            const symbol = { Backspace: '⌫', '-': '−', '.': ',' }[pressed] ?? pressed;
            if (!/^[\d⌫−,]$/.test(symbol)) return false;
            press(symbol);
            return true;
        });
        return root;
    },

    letters: ({ word }, { set }) => {
        const text = plain(word.trim()).replace(/\s+/g, ' ');
        const boxes: HTMLButtonElement[] = [];
        let cursor = 0;
        const move = (index: number) => {
            cursor = Math.max(0, Math.min(index, boxes.length - 1));
            boxes.forEach((box, i) => box.toggleAttribute('data-current', i === cursor));
        };
        const words = text.split(' ').map((part) => h('span', { class: 'puzzle__word' }, ...[...part].map(() => {
            const index = boxes.length;
            const box = h('button', { type: 'button', class: 'puzzle__box', tabindex: '-1', 'aria-label': t('Letra {n}', { n: index + 1 }), on: { click: () => move(index) } });
            boxes.push(box);
            return box;
        })));
        const answer = () => {
            if (boxes.some((box) => !box.textContent)) return set(null);
            const letters = boxes.map((box) => box.textContent);
            set([...text].map((char) => (char === ' ' ? ' ' : letters.shift())).join(''));
        };
        const write = (letter: string) => { boxes[cursor].textContent = letter; move(cursor + 1); answer(); };
        const erase = () => {
            if (!boxes[cursor].textContent) move(cursor - 1);
            boxes[cursor].textContent = '';
            answer();
        };
        const root = h('div', { class: 'puzzle__letters', tabindex: '0', 'data-focus': true, 'aria-label': t('Escribe {n} letras', { n: boxes.length }),
            style: `--longest:${Math.max(...text.split(' ').map((part) => part.length))}` },
            h('div', { class: 'puzzle__boxes', 'aria-live': 'polite' }, ...words),
            h('div', { class: 'puzzle__keyboard' }, ...['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM'].map((row, i) => h('div', {},
                ...[...row].map((letter) => key(letter, () => write(letter))), i === 2 ? key('⌫', erase, t('Borrar')) : null))));
        onKeys(root, (pressed) => {
            const letter = plain(pressed);
            if (letter.length === 1 && isLetter(letter)) write(letter);
            else if (pressed === 'Backspace') erase();
            else if (pressed === 'ArrowLeft') move(cursor - 1);
            else if (pressed === 'ArrowRight') move(cursor + 1);
            else return false;
            return true;
        });
        move(0);
        return root;
    },

    lock: (spec, { set }) => {
        const symbols = wheelSymbols(spec);
        const values = [...spec.code].map(() => 0);
        const wheels = values.map((_, i) => {
            const face = h('div', { class: 'puzzle__wheel-face', role: 'spinbutton', tabindex: '0', 'aria-label': t('Rueda {n}', { n: i + 1 }), 'data-focus': i === 0 });
            const at = (offset: number) => symbols[(values[i] + offset + symbols.length) % symbols.length];
            const paint = () => {
                face.replaceChildren(h('small', {}, at(-1)), h('b', {}, at(0)), h('small', {}, at(1)));
                face.setAttribute('aria-valuetext', at(0));
            };
            const goTo = (index: number) => {
                values[i] = (index + symbols.length) % symbols.length;
                paint();
                set(values.map((value) => symbols[value]).join(''));
            };
            onKeys(face, (pressed) => {
                const typed = symbols.indexOf(plain(pressed));
                if (pressed === 'ArrowUp') goTo(values[i] - 1);
                else if (pressed === 'ArrowDown') goTo(values[i] + 1);
                else if (pressed === 'ArrowLeft') wheels[i - 1]?.querySelector<HTMLElement>('[tabindex]')?.focus();
                else if (pressed === 'ArrowRight') wheels[i + 1]?.querySelector<HTMLElement>('[tabindex]')?.focus();
                else if (typed >= 0) {
                    goTo(typed);
                    wheels[i + 1]?.querySelector<HTMLElement>('[tabindex]')?.focus();
                } else return false;
                return true;
            });
            // Arrastrar la rueda con el dedo o el ratón.
            let from: number | null = null;
            face.addEventListener('pointerdown', (event) => { from = event.clientY; face.setPointerCapture(event.pointerId); });
            face.addEventListener('pointermove', (event) => {
                const step = face.clientHeight / 3;
                if (from === null || Math.abs(event.clientY - from) < step) return;
                goTo(values[i] + (event.clientY < from ? 1 : -1));
                from = event.clientY;
            });
            for (const end of ['pointerup', 'pointercancel'] as const) face.addEventListener(end, () => { from = null; });
            face.addEventListener('wheel', (event) => { event.preventDefault(); goTo(values[i] + Math.sign(event.deltaY)); }, { passive: false });
            paint();
            return h('div', { class: 'puzzle__wheel' },
                round('up', t('Rueda {n}: anterior', { n: i + 1 }), () => goTo(values[i] - 1)), face,
                round('down', t('Rueda {n}: siguiente', { n: i + 1 }), () => goTo(values[i] + 1)));
        });
        return h('div', { class: 'puzzle__lock' }, ...wheels);
    },

    order: ({ items }, { set }) => {
        const list = h('ol', { class: 'puzzle__order' });
        const answer = () => set([...list.children].map((row) => (row as HTMLElement).dataset.text!));
        const move = (row: HTMLElement, offset: number, button: HTMLElement) => {
            const target = [...list.children][[...list.children].indexOf(row) + offset];
            if (!target) return;
            if (offset < 0) target.before(row);
            else target.after(row);
            button.focus();
            answer();
        };
        for (const text of shuffled(items)) {
            const row: HTMLElement = h('li', { 'data-text': text }, h('span', {}, text));
            const up = round('up', t('Subir: {text}', { text }), () => move(row, -1, up));
            const down = round('down', t('Bajar: {text}', { text }), () => move(row, 1, down));
            row.append(up, down);
            list.append(row);
        }
        let dragged: HTMLElement | null = null;
        list.addEventListener('pointerdown', (event) => {
            const target = event.target as HTMLElement;
            if (target.closest('button')) return;
            dragged = target.closest('li');
            if (!dragged) return;
            dragged.dataset.dragging = '';
            // Lo captura la lista: la fila se mueve de sitio y perdería el puntero.
            list.setPointerCapture(event.pointerId);
        });
        list.addEventListener('pointermove', (event) => {
            if (!dragged) return;
            const over = ([...list.children] as HTMLElement[]).find((row) => {
                const { top, bottom } = row.getBoundingClientRect();
                return row !== dragged && event.clientY > top && event.clientY < bottom;
            });
            if (!over) return;
            const goesUp = over.compareDocumentPosition(dragged) & Node.DOCUMENT_POSITION_FOLLOWING;
            if (goesUp) over.before(dragged);
            else over.after(dragged);
            answer();
        });
        for (const end of ['pointerup', 'pointercancel'] as const) {
            list.addEventListener(end, () => { delete dragged?.dataset.dragging; dragged = null; });
        }
        return list;
    },

    match: ({ pairs, extra = [] }, { set }) => {
        const options = shuffled([...pairs.map(({ right }) => right), ...extra.filter((text) => text.trim())]);
        /** Opción elegida para cada fila, por posición: puede haber dos con el mismo texto. */
        const chosen: (number | null)[] = pairs.map(() => null);
        let current = 0;
        const rows = pairs.map(({ left }, i) => {
            const slot = h('span', { class: 'puzzle__slot' });
            return { slot, button: h('button', { type: 'button', class: 'puzzle__pair', on: { click: () => {
                chosen[i] = null;
                current = i;
                paint();
            } } }, h('span', {}, left), slot) };
        });
        const chips = options.map((text, option) => h('button', { type: 'button', class: 'puzzle__chip', on: { click: () => {
            chosen[current] = option;
            const next = [...chosen.keys()].map((i) => (current + 1 + i) % chosen.length).find((i) => chosen[i] === null);
            current = next ?? current;
            paint();
        } } }, text));
        function paint() {
            rows.forEach(({ button, slot }, i) => {
                slot.textContent = chosen[i] === null ? '' : options[chosen[i]];
                button.setAttribute('aria-pressed', String(i === current));
            });
            chips.forEach((chip, option) => { chip.disabled = chosen.includes(option); });
            set(chosen.includes(null) ? null : chosen.map((option) => options[option!]));
        }
        paint();
        return h('div', { class: 'puzzle__match' },
            h('div', { class: 'puzzle__pairs' }, ...rows.map(({ button }) => button)),
            h('div', { class: 'puzzle__chips' }, ...chips));
    },

    grid: ({ cells }, { set }) => {
        const inputs: HTMLInputElement[] = [];
        return h('table', { class: 'puzzle__grid' }, ...cells.map((row, r) => h('tr', {}, ...row.map((cell, c) => {
            if (!isBlank(cell)) return h('td', {}, cell);
            const input = h('input', {
                type: 'text', maxlength: 5, 'aria-label': t('Fila {fila}, columna {columna}', { fila: r + 1, columna: c + 1 }), autocomplete: 'off', 'data-focus': inputs.length === 0,
                ...(cells.flat().filter(isBlank).every((text) => /^\?\d+$/.test(text)) && { inputmode: 'numeric' }),
                on: { input: () => {
                    const texts = inputs.map(({ value }) => value.trim());
                    set(texts.every(Boolean) ? texts : null);
                } },
            });
            inputs.push(input);
            return h('td', {}, input);
        }))));
    },

    point: ({ src }, { set }) => {
        const mark = h('span', { class: 'puzzle__mark', hidden: true });
        let x = .5, y = .5;
        const place = (nextX: number, nextY: number) => {
            [x, y] = [nextX, nextY].map((value) => Math.max(0, Math.min(1, value)));
            mark.hidden = false;
            mark.style.left = `${x * 100}%`;
            mark.style.top = `${y * 100}%`;
            set({ x, y });
        };
        const picture = h('div', { class: 'puzzle__point', tabindex: '0', 'data-focus': true, 'aria-label': t('Pulsa sobre la imagen, o usa las flechas'),
            on: { click: (event) => {
                const box = picture.getBoundingClientRect();
                place((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
            } } }, h('img', { src: assetUrl(src), alt: '', draggable: 'false', on: {
                // Ocupa lo que pueda sin deformarse: las zonas son fracciones de la imagen.
                load: ({ target }) => {
                    const { naturalWidth, naturalHeight } = target as HTMLImageElement;
                    picture.style.setProperty('--ratio', String(naturalWidth / naturalHeight));
                },
            } }), mark);
        onKeys(picture, (pressed) => {
            const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[pressed] ?? [0, 0];
            if (!dx && !dy) return false;
            place(x + dx * .02, y + dy * .02);
            return true;
        });
        return h('div', { class: 'puzzle__point-frame' }, picture);
    },

    item: (_spec, { items, set }) => {
        if (!items.length) return h('p', { class: 'puzzle__empty' }, t('No llevas ningún objeto que puedas usar.'));
        const about = h('p', { class: 'puzzle__caption puzzle__about', 'aria-live': 'polite' }, t('Toca un objeto para mirarlo.'));
        return h('div', { class: 'puzzle__present' }, pick('puzzle__items', items.map((value) => ({ value, content: [itemPicture(value), value.name] })), false, ([item]) => {
            about.textContent = item.text ?? '';
            set(item.id);
        }), about);
    },
};

export const renderAnswer = (spec: AnswerSpec, context: AnswerContext): HTMLElement =>
    (customAnswers.get(spec.type)?.draw ?? RENDERERS[spec.type] as AnswerRenderer<AnswerType>)(spec, context);
