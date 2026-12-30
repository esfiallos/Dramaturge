// src/modules/puzzle/catalog.ts — piezas, respuestas y cifrados que ofrece el editor.
// Nombre, ayuda, campos y valores iniciales. De aquí salen los menús y las fichas.

import type { AnswerOf, AnswerType, CipherMethod, PieceOf, PieceType, PuzzleFile } from './types.ts';

export type FieldKind =
    | 'text' | 'textarea' | 'number' | 'toggle' | 'image'
    /** Un objeto del catálogo, y qué se lee al presentar otro. */
    | 'item' | 'replies'
    /** Lista de textos. */
    | 'list'
    /** Método y clave juntos. */
    | 'cipher'
    /** Casillas de una tabla; en `grid`, además, cuáles rellena el jugador. */
    | 'table' | 'grid'
    | 'options' | 'pairs' | 'zones' | 'wheels';

export interface Field { key: string; label: string; kind: FieldKind; help?: string; optional?: boolean }
export interface Entry<T> { label: string; help: string; fields: Field[]; create: () => T }

export const CIPHERS: Record<CipherMethod, { label: string; help: string; key?: string }> = {
    caesar:   { label: 'César', help: 'Cada letra avanza varios puestos en el alfabeto.', key: 'Puestos que avanza' },
    atbash:   { label: 'Alfabeto invertido', help: 'La A pasa a ser Z, la B pasa a ser Y…' },
    keyword:  { label: 'Alfabeto con palabra clave', help: 'El alfabeto empieza por la palabra clave y sigue con el resto.', key: 'Palabra clave' },
    symbols:  { label: 'Símbolos', help: 'Cada letra se dibuja con un símbolo.' },
    polybius: { label: 'Coordenadas', help: 'Cada letra son dos números: su fila y su columna en un cuadro.' },
    reverse:  { label: 'Palabras al revés', help: 'Cada palabra se escribe de derecha a izquierda.' },
    columns:  { label: 'Columnas desordenadas', help: 'Se escribe en filas y se lee por columnas, según las letras de la clave.', key: 'Palabra clave' },
};

const cipherField: Field = { key: 'method', label: 'Cifrado', kind: 'cipher' };

export const PIECES: { [T in PieceType]: Entry<PieceOf<T>> } = {
    text: {
        label: 'Texto', help: 'Un párrafo más, bajo el enunciado.',
        fields: [{ key: 'text', label: 'Texto', kind: 'textarea' }],
        create: () => ({ type: 'text', text: '' }),
    },
    note: {
        label: 'Nota', help: 'Una carta, un diario o un papel que se encontró.',
        fields: [
            { key: 'title', label: 'Encabezado', kind: 'text', optional: true },
            { key: 'text', label: 'Lo que dice', kind: 'textarea' },
        ],
        create: () => ({ type: 'note', title: '', text: '' }),
    },
    image: {
        label: 'Imagen', help: 'Se amplía al pulsarla.',
        fields: [
            { key: 'src', label: 'Imagen', kind: 'image' },
            { key: 'alt', label: 'Descripción', kind: 'text', optional: true, help: 'Para quien no puede verla.' },
        ],
        create: () => ({ type: 'image', src: '', alt: '' }),
    },
    table: {
        label: 'Tabla', help: 'Datos en filas y columnas.',
        fields: [
            { key: 'rows', label: 'Casillas', kind: 'table' },
            { key: 'header', label: 'La primera fila son títulos', kind: 'toggle' },
        ],
        create: () => ({ type: 'table', header: true, rows: [['', ''], ['', '']] }),
    },
    cipher: {
        label: 'Mensaje cifrado', help: 'Escribe el mensaje normal: el juego lo muestra cifrado.',
        fields: [{ key: 'message', label: 'Mensaje sin cifrar', kind: 'textarea' }, cipherField],
        create: () => ({ type: 'cipher', message: '', method: 'caesar', key: '3' }),
    },
    keytable: {
        label: 'Tabla de claves', help: 'Muestra qué representa cada letra. Hace el acertijo bastante más fácil.',
        fields: [cipherField],
        create: () => ({ type: 'keytable', method: 'symbols' }),
    },
    disk: {
        label: 'Disco giratorio', help: 'Al girarlo, el mensaje se va leyendo. Para mensajes en César.',
        fields: [{ key: 'byHand', label: 'Letra a letra', kind: 'toggle', optional: true, help: 'Más difícil: solo se leen las letras que el jugador toca.' }],
        create: () => ({ type: 'disk' }),
    },
    count: {
        label: 'Recuento de letras', help: 'Cuántas veces sale cada letra en el mensaje cifrado.',
        fields: [], create: () => ({ type: 'count' }),
    },
    notebook: {
        label: 'Cuaderno de pruebas', help: 'Se toca un signo del mensaje, se le da una letra y se ve cómo queda todo.',
        fields: [], create: () => ({ type: 'notebook' }),
    },
};

export const ANSWERS: { [T in AnswerType]: Entry<AnswerOf<T>> } = {
    choice: {
        label: 'Elegir opciones', help: 'Una o varias correctas.',
        fields: [{ key: 'options', label: 'Opciones', kind: 'options', help: 'Marca las correctas.' }],
        create: () => ({ type: 'choice', options: ['', '', ''], correct: [0] }),
    },
    text: {
        label: 'Escribir', help: 'Una palabra o frase. No importan mayúsculas ni tildes.',
        fields: [{ key: 'accept', label: 'Respuestas que valen', kind: 'list', help: 'Añade las distintas formas de decirlo: «sombra», «la sombra».' }],
        create: () => ({ type: 'text', accept: [''] }),
    },
    number: {
        label: 'Teclado numérico', help: 'Se pulsan los números en pantalla.',
        fields: [
            { key: 'value', label: 'Número correcto', kind: 'text' },
            { key: 'unit', label: 'Unidad', kind: 'text', optional: true, help: 'Se ve junto al número: metros, monedas…' },
        ],
        create: () => ({ type: 'number', value: '', unit: '' }),
    },
    letters: {
        label: 'Casillas de letras', help: 'Una casilla por letra y un teclado en pantalla.',
        fields: [{ key: 'word', label: 'Palabra o frase', kind: 'text' }],
        create: () => ({ type: 'letters', word: '' }),
    },
    lock: {
        label: 'Candado de ruedas', help: 'Se gira cada rueda hasta dar con la combinación.',
        fields: [{ key: 'code', label: 'Combinación', kind: 'wheels' }],
        create: () => ({ type: 'lock', wheels: 'digits', code: '' }),
    },
    order: {
        label: 'Ordenar', help: 'Se colocan los elementos en su orden.',
        fields: [{ key: 'items', label: 'Elementos, en el orden correcto', kind: 'list', help: 'El juego los desordena.' }],
        create: () => ({ type: 'order', items: ['', '', ''] }),
    },
    match: {
        label: 'Emparejar', help: 'Cada elemento con el suyo.',
        fields: [
            { key: 'pairs', label: 'Parejas correctas', kind: 'pairs' },
            { key: 'extra', label: 'Opciones que sobran', kind: 'list', optional: true },
        ],
        create: () => ({ type: 'match', pairs: [{ left: '', right: '' }, { left: '', right: '' }], extra: [] }),
    },
    grid: {
        label: 'Cuadrícula', help: 'Se rellenan las casillas que faltan.',
        fields: [{ key: 'cells', label: 'Casillas resueltas', kind: 'grid', help: 'Marca las que rellena el jugador.' }],
        create: () => ({ type: 'grid', cells: [['', ''], ['', '']] }),
    },
    point: {
        label: 'Señalar en una imagen', help: 'Se marca un punto. Acierta si cae en una zona correcta.',
        fields: [
            { key: 'src', label: 'Imagen', kind: 'image' },
            { key: 'zones', label: 'Zonas correctas', kind: 'zones', help: 'Arrastra sobre la imagen para dibujar una zona.' },
        ],
        create: () => ({ type: 'point', src: '', zones: [] }),
    },
    item: {
        label: 'Presentar un objeto', help: 'Se elige algo de lo que se lleva.',
        fields: [
            { key: 'item', label: 'Objeto correcto', kind: 'item', help: 'El jugador debe llevarlo: dáselo antes en el guion con «Dar objeto».' },
            { key: 'replies', label: 'Si presenta otra cosa', kind: 'replies', optional: true, help: 'Lo que se lee con cada objeto equivocado. Con los demás, solo «No era eso».' },
        ],
        create: () => ({ type: 'item', item: '' }),
    },
};

export type PuzzleTemplate = { id: string; label: string; help: string; pieces: PieceType[]; answer: AnswerType };

/** Puntos de partida para un acertijo nuevo. */
export const TEMPLATES: PuzzleTemplate[] = [
    { id: 'cipher',  label: 'Mensaje cifrado', help: 'Descifrar un texto y escribir lo que dice.', pieces: ['cipher', 'disk'], answer: 'letters' },
    { id: 'number',  label: 'Cálculo',         help: 'Llegar a un número.',                        pieces: [], answer: 'number' },
    { id: 'lock',    label: 'Candado',         help: 'Encontrar una combinación.',                 pieces: ['note'], answer: 'lock' },
    { id: 'riddle',  label: 'Adivinanza',      help: 'Responder con una palabra.',                 pieces: [], answer: 'text' },
    { id: 'choice',  label: 'Opciones',        help: 'Elegir entre varias.',                       pieces: [], answer: 'choice' },
    { id: 'match',   label: 'Emparejar',       help: 'Quién llevó qué y dónde.',                   pieces: ['note'], answer: 'match' },
    { id: 'order',   label: 'Ordenar',         help: 'Reconstruir una secuencia.',                 pieces: [], answer: 'order' },
    { id: 'grid',    label: 'Cuadrícula',      help: 'Completar los números que faltan.',          pieces: [], answer: 'grid' },
    { id: 'point',   label: 'Señalar',         help: 'Encontrar un detalle en una imagen.',        pieces: [], answer: 'point' },
    { id: 'item',    label: 'Presentar',       help: 'Elegir el objeto que hace falta.',            pieces: [], answer: 'item' },
];

export function createPuzzle({ pieces, answer }: PuzzleTemplate): PuzzleFile {
    return {
        title: '', text: '', pieces: pieces.map((type) => PIECES[type].create()), answer: ANSWERS[answer].create(),
        hints: [], score: 20, failCost: 2, minScore: 5, hintCost: 5,
    };
}
