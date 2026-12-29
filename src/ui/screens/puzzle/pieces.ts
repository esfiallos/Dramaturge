// Piezas del acertijo: cada tipo recibe sus datos y devuelve lo que se ve.

import { t } from '../../../core/i18n.ts';
import { ALPHABET, countLetters, encrypt, isLetter, plain, substitution } from '../../../modules/puzzle/ciphers.ts';
import type { Piece, PieceOf, PieceType } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import { letterNode, secretNode } from './letters.ts';

interface PieceContext {
    /** Primer mensaje cifrado: sobre él trabajan el recuento y el cuaderno. */
    cipher?: PieceOf<'cipher'>;
    zoom: (src: string, alt: string) => void;
}

type PieceRenderer<T extends PieceType> = (piece: PieceOf<T>, context: PieceContext) => HTMLElement | null;

export const assetUrl = (src: string) => `${import.meta.env.BASE_URL}assets/${src}`;

function disk(): HTMLElement {
    const ring = (radius: number, letters: string[]) => letters.map((letter, i) =>
        `<text x="0" y="${-radius}" transform="rotate(${i * 360 / ALPHABET.length})" dominant-baseline="middle" text-anchor="middle">${letter}</text>`).join('');
    let turn = 0;
    const reading = h('p', { class: 'puzzle__disk-reading', 'aria-live': 'polite' });
    const dial = h('div', { class: 'puzzle__dial', html: `<svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle class="outer" r="97"/><g>${ring(86, ALPHABET)}</g>
        <g class="inner"><circle r="73"/>${ring(62, ALPHABET)}</g><circle class="hub" r="46"/></svg>` });
    const inner = dial.querySelector<SVGGElement>('.inner')!;
    const rotate = (steps: number) => {
        turn += steps;
        inner.style.transform = `rotate(${turn * 360 / ALPHABET.length}deg)`;
        // La A de dentro queda bajo la letra `turn` de fuera.
        const outer = ALPHABET[(turn % ALPHABET.length + ALPHABET.length) % ALPHABET.length];
        reading.textContent = t('{letra} se lee A', { letra: outer });
    };
    rotate(0);

    let from: number | null = null;
    const angle = (event: PointerEvent) => {
        const box = dial.getBoundingClientRect();
        return Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2);
    };
    dial.addEventListener('pointerdown', (event) => { from = angle(event); dial.setPointerCapture(event.pointerId); });
    dial.addEventListener('pointermove', (event) => {
        if (from === null) return;
        const moved = angle(event) - from;
        const steps = Math.round(Math.atan2(Math.sin(moved), Math.cos(moved)) / (2 * Math.PI) * ALPHABET.length);
        if (!steps) return;
        rotate(steps);
        from += steps * 2 * Math.PI / ALPHABET.length;
    });
    for (const end of ['pointerup', 'pointercancel'] as const) dial.addEventListener(end, () => { from = null; });

    const step = (steps: number, name: 'prev' | 'next', label: string) => h('button', {
        type: 'button', class: 'puzzle__round', 'aria-label': label, html: icon(name), on: { click: () => rotate(steps) } });
    return h('div', { class: 'puzzle__disk' },
        step(-1, 'prev', t('Girar a la izquierda')), dial, step(1, 'next', t('Girar a la derecha')), reading,
        h('p', { class: 'puzzle__caption' }, t('Fuera, la letra del mensaje. Dentro, la que significa.')));
}

/** Anotar una letra la escribe en todas sus apariciones. */
function notebook({ cipher }: PieceContext): HTMLElement | null {
    if (!cipher) return null;
    const inputs: HTMLInputElement[] = [];
    const words = encrypt(cipher.message, cipher).split(/\s+/).map((word) => h('span', { class: 'puzzle__word' },
        ...[...word].map((char) => {
            if (!isLetter(char)) return document.createTextNode(char);
            const input = h('input', {
                type: 'text', 'data-letter': char, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
                'aria-label': cipher.method === 'symbols' ? t('Qué letra es este símbolo') : t('Qué letra es {letra}', { letra: char }),
                on: {
                    focus: () => input.select(),
                    input: () => {
                        const guess = [...plain(input.value)].filter(isLetter).at(-1) ?? '';
                        for (const other of inputs) if (other.dataset.letter === char) other.value = guess;
                        if (guess) inputs.slice(inputs.indexOf(input) + 1).find((other) => !other.value)?.focus();
                    },
                },
            });
            inputs.push(input);
            return h('label', { class: 'puzzle__guess' }, letterNode(char, cipher.method), input);
        })));
    return h('div', { class: 'puzzle__notebook' }, h('p', { class: 'puzzle__caption' }, t('Tu cuaderno: prueba qué letra es cada una.')), ...words);
}

const RENDERERS: { [T in PieceType]: PieceRenderer<T> } = {
    text: ({ text }) => h('p', { class: 'puzzle__text' }, text),

    note: ({ title, text }) => h('blockquote', { class: 'puzzle__note' }, title ? h('strong', {}, title) : null, h('p', {}, text)),

    image: ({ src, alt = '' }, { zoom }) => h('button', {
        type: 'button', class: 'puzzle__image', 'aria-label': `${t('Ampliar imagen')}${alt && `: ${alt}`}`, on: { click: () => zoom(src, alt) },
    }, h('img', { src: assetUrl(src), alt })),

    table: ({ rows, header }) => h('table', { class: 'puzzle__table' }, ...rows.map((row, i) =>
        h('tr', {}, ...row.map((cell) => h(header && i === 0 ? 'th' : 'td', {}, cell))))),

    cipher: (piece) => secretNode(encrypt(piece.message, piece), piece.method),

    keytable: (piece) => h('ul', { class: 'puzzle__keys', 'aria-label': t('Tabla de claves') },
        ...(substitution(piece) ?? []).map((secret, i) => h('li', {}, h('b', {}, ALPHABET[i]), h('span', {}, letterNode(secret, piece.method))))),

    disk,

    count: (_piece, { cipher }) => cipher ? h('ul', { class: 'puzzle__keys', 'aria-label': t('Cuántas veces sale cada letra') },
        ...countLetters(encrypt(cipher.message, cipher)).map(([letter, count]) =>
            h('li', {}, h('b', {}, letterNode(letter, cipher.method)), h('span', {}, String(count))))) : null,

    notebook: (_piece, context) => notebook(context),
};

export function renderPieces(pieces: Piece[], zoom: PieceContext['zoom']): HTMLElement[] {
    const cipher = pieces.find((piece): piece is PieceOf<'cipher'> => piece.type === 'cipher');
    return pieces.map((piece) => (RENDERERS[piece.type] as PieceRenderer<PieceType>)(piece, { cipher, zoom })).filter((node) => node !== null);
}
