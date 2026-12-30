// Piezas del acertijo: cada tipo recibe sus datos y devuelve lo que se ve.

import { t } from '../../../core/i18n.ts';
import { ALPHABET, codeLines, countCodes, substitution } from '../../../modules/puzzle/ciphers.ts';
import { customPieces, type PuzzleTools } from '../../../modules/puzzle/plugins.ts';
import type { Piece, PieceOf, PieceType } from '../../../modules/puzzle/types.ts';
import { h } from '../../dom.ts';
import { Desk } from './desk.ts';
import { diskNode } from './disk.ts';
import { codeName, letterNode, markCurrent, secretNode } from './letters.ts';
import { notebookNode } from './notebook.ts';

interface PieceContext {
    /** Primer mensaje cifrado: sobre él trabajan el disco, el recuento y el cuaderno. */
    cipher?: PieceOf<'cipher'>;
    desk: Desk;
    /** Tipos de pieza que lleva el acertijo. */
    has: (type: PieceType) => boolean;
    zoom: (src: string, alt: string) => void;
}

type PieceRenderer<T extends PieceType> = (piece: PieceOf<T>, context: PieceContext) => HTMLElement | null;

export const assetUrl = (src: string) => `${import.meta.env.BASE_URL}assets/${src}`;

const RENDERERS: { [T in PieceType]: PieceRenderer<T> } = {
    text: ({ text }) => h('p', { class: 'puzzle__text' }, text),

    note: ({ title, text }) => h('blockquote', { class: 'puzzle__note' }, title ? h('strong', {}, title) : null, h('p', {}, text)),

    image: ({ src, alt = '' }, { zoom }) => h('button', {
        type: 'button', class: 'puzzle__image', 'aria-label': `${t('Ampliar imagen')}${alt && `: ${alt}`}`, on: { click: () => zoom(src, alt) },
    }, h('img', { src: assetUrl(src), alt })),

    table: ({ rows, header }) => h('table', { class: 'puzzle__table' }, ...rows.map((row, i) =>
        h('tr', {}, ...row.map((cell) => h(header && i === 0 ? 'th' : 'td', {}, cell))))),

    cipher: (piece, { cipher, desk, has }) => {
        const reads = has('disk') || has('notebook');
        const isLinked = piece === cipher && (reads || has('count') || has('keytable'));
        return secretNode(piece.message, piece, isLinked ? { desk, reads, writes: has('notebook') } : {});
    },

    keytable: (piece, { desk }) => {
        const items = (substitution(piece) ?? []).map((code, i) => ({ code, element: h('li', {}, h('b', {}, ALPHABET[i]), h('span', {}, letterNode(code, piece.method))) }));
        desk.watch(() => markCurrent(items, desk));
        return h('ul', { class: 'puzzle__keys', 'aria-label': t('Tabla de claves') }, ...items.map(({ element }) => element));
    },

    disk: ({ byHand = false }, { desk }) => diskNode(desk, byHand),

    count: (_piece, { cipher, desk }) => {
        if (!cipher) return null;
        const items = countCodes(cipher.message, cipher).map(([code, count]) => ({ code, element: h('button', {
            type: 'button', 'aria-label': `${codeName(code, cipher.method, desk)}: ${count}`, on: { click: () => desk.select(code) },
        }, h('b', {}, letterNode(code, cipher.method)), h('span', {}, String(count))) }));
        desk.watch(() => markCurrent(items, desk));
        return h('ul', { class: 'puzzle__keys', 'aria-label': t('Cuántas veces sale cada letra') }, ...items.map(({ element }) => h('li', {}, element)));
    },

    notebook: (_piece, { cipher, desk }) => (cipher ? notebookNode(desk, cipher.method) : null),
};

export function renderPieces(pieces: Piece[], zoom: PieceContext['zoom'], tools: PuzzleTools): HTMLElement[] {
    const cipher = pieces.find((piece): piece is PieceOf<'cipher'> => piece.type === 'cipher');
    const desk = new Desk(cipher && codeLines(cipher.message, cipher).flat(2).filter(({ isCode }) => isCode).map(({ text }) => text));
    const has = (type: PieceType) => pieces.some((piece) => piece.type === type);
    const nodes = pieces.map((piece) => customPieces.get(piece.type)?.draw(piece, tools)
        ?? (RENDERERS[piece.type] as PieceRenderer<PieceType>)(piece, { cipher, desk, has, zoom })).filter((node) => node !== null);
    // El mensaje se dibuja antes que el disco: ahora ya se puede leer.
    desk.changed();
    return nodes;
}
