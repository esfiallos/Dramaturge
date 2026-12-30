// src/modules/puzzle/types.ts — qué es un acertijo. Cada uno es un archivo `public/puzzles/<ID>.json`.
//
// Se compone de piezas (lo que se ve) y una respuesta (cómo se contesta).
// Tipo nuevo: aquí → answers.ts / validate.ts / catalog.ts → screens/puzzle/pieces.ts o answers.ts.

export const CIPHER_METHODS = ['caesar', 'atbash', 'keyword', 'symbols', 'polybius', 'reverse', 'columns'] as const;
export type CipherMethod = typeof CIPHER_METHODS[number];

/** `key`: posiciones en César, palabra clave en `keyword` y `columns`; sin uso en el resto. */
export interface Cipher { method: CipherMethod; key?: string }

/** Zona rectangular de una imagen, en fracciones de su ancho y su alto. */
export interface Zone { x: number; y: number; w: number; h: number }

export type Piece =
    | { type: 'text';   text: string }
    | { type: 'note';   title?: string; text: string }
    | { type: 'image';  src: string; alt?: string }
    | { type: 'table';  rows: string[][]; header?: boolean }
    /** `message` está sin cifrar: lo cifra el motor al mostrarlo. */
    | { type: 'cipher'; message: string } & Cipher
    | { type: 'keytable' } & Cipher
    /** `byHand`: no lee el mensaje entero, solo las letras que se tocan. */
    | { type: 'disk'; byHand?: boolean }
    /** Disco, recuento y cuaderno trabajan sobre el primer mensaje cifrado. */
    | { type: 'count' }
    | { type: 'notebook' };

export interface ItemReply { item: string; text: string }

export type AnswerSpec =
    | { type: 'choice'; options: string[]; correct: number[] }
    | { type: 'text';   accept: string[] }
    | { type: 'number'; value: string; unit?: string }
    | { type: 'letters'; word: string }
    | { type: 'lock';   wheels: 'digits' | 'letters' | 'custom'; symbols?: string; code: string }
    /** En el orden correcto; el juego los desordena. */
    | { type: 'order';  items: string[] }
    /** `extra`: opciones de la derecha que no van con nadie. */
    | { type: 'match';  pairs: { left: string; right: string }[]; extra?: string[] }
    /** Una casilla que empieza por `?` la rellena el jugador: `?7`. */
    | { type: 'grid';   cells: string[][] }
    | { type: 'point';  src: string; zones: Zone[] }
    /** `replies`: qué se lee al presentar otra cosa. */
    | { type: 'item';   item: string; replies?: ItemReply[] };

export type PieceType = Piece['type'];
export type AnswerType = AnswerSpec['type'];
export type PieceOf<T extends PieceType> = Extract<Piece, { type: T }>;
export type AnswerOf<T extends AnswerType> = Extract<AnswerSpec, { type: T }>;

/** Personaje que acompaña un acertijo y la pose que muestra en cada momento. */
export interface PuzzleHost {
    character: string;
    poses: { thinking: string; pass: string; fail: string };
}

/** Contenido del archivo. El ID es el nombre del archivo. */
export interface PuzzleFile {
    title: string;
    /** Enunciado. */
    text: string;
    /** De historia: hay que resolverlo para seguir. Sin él es de paso, y se puede dejar. */
    required?: boolean;
    pieces: Piece[];
    answer: AnswerSpec;
    /** De la más vaga a la más clara. */
    hints?: string[];
    /** Puntos que vale. Fallar y abrir pistas solo rebajan lo que se gana: nunca quitan de lo ganado. */
    score?: number;
    /** Puntos que resta cada fallo. */
    failCost?: number;
    /** Lo que se gana como poco al acertar. */
    minScore?: number;
    /** Puntos que resta cada pista abierta. */
    hintCost?: number;
    /** Monedas que cuesta abrir cada pista. */
    hintCoins?: number;
    /** Intentos antes de darlo por fallado. Sin él, los que hagan falta. Uno de historia no lo usa. */
    attempts?: number;
    /** Por qué era esa la respuesta; se muestra al acertar. */
    explanation?: string;
    /** Por defecto, `puzzleHost` de `src/novel.ts`. */
    host?: PuzzleHost;
}

export interface PuzzleData extends PuzzleFile { id: string }

/**
 * Lo que respondió el jugador; `null` si no respondió.
 * choice: índices · point: {x, y} · order, match y grid: textos por posición · resto: texto.
 */
export type PuzzleAnswer = string | number[] | string[] | { x: number; y: number } | null;

export const MAX_HINTS = 3;

/** Puntos que da acertar con esas pistas abiertas y esos fallos. */
export const scoreWith = ({ score = 0, hintCost = 0, failCost = 0, minScore = 0 }: PuzzleFile, hintsOpened: number, fails: number) =>
    Math.max(Math.min(minScore, score), score - hintCost * hintsOpened - failCost * fails);
