// src/core/markup.ts — estilos dentro del texto: `{rojo}no{/rojo}`, `{b}`, `{i}` (DRM-036). Puro: sin DOM.
//
// Las posiciones son del texto recibido, así sirve igual para jugarlo que para
// editarlo con las comillas escapadas. Una etiqueta que no existe se ve tal cual.

/** Colores con nombre. Su significado lo decide cada novela; aquí solo son colores. */
export const TEXT_COLORS = ['rojo', 'azul', 'dorado'] as const;

/** Letras que se mueven mientras se leen. */
export const TEXT_MOTIONS = ['temblor', 'onda'] as const;
export type TextMotion = typeof TEXT_MOTIONS[number];

export interface TextStyle {
    /** Nombre de `TEXT_COLORS` o color libre: `#a04040`. */
    color?: string;
    bold?: boolean;
    italic?: boolean;
    motion?: TextMotion;
    /** Se escribe más despacio. */
    slow?: boolean;
}

/** Tramo con un mismo estilo. `text` ya no tiene etiquetas ni llaves escapadas. */
export interface Run {
    text: string;
    from: number;
    to: number;
    style: TextStyle;
    /** Lo que se detiene la escritura aquí, en segundos. Sin texto. */
    pause?: number;
    /** Salto de línea escrito con `{br}`. */
    isBreak?: boolean;
}

export interface MarkupProblem {
    /** La etiqueta, como está escrita. */
    tag: string;
    kind: 'unknown' | 'unclosed' | 'unopened';
}

export interface Markup {
    runs: Run[];
    /** Dónde están las etiquetas reconocidas. */
    tags: { from: number; to: number }[];
    problems: MarkupProblem[];
}

/** `\{`, `{nombre}` o `{/nombre}`. */
const TOKEN = /\\+\{|\{(\/?)([^{}]*)\}/g;
/** `{p 0.5}`, en segundos. */
const PAUSE = /^p (\d*\.?\d+)$/;
const MAX_PAUSE = 30;
const FREE_COLOR = /^color (#(?:[0-9a-f]{3}|[0-9a-f]{6}))$/i;

/** Nombre con el que se cierra y estilo que pone; null si no es una etiqueta de estilo. */
function styleOf(tag: string): { name: string; style: TextStyle } | null {
    if (tag === 'b') return { name: tag, style: { bold: true } };
    if (tag === 'i') return { name: tag, style: { italic: true } };
    if ((TEXT_COLORS as readonly string[]).includes(tag)) return { name: tag, style: { color: tag } };
    if ((TEXT_MOTIONS as readonly string[]).includes(tag)) return { name: tag, style: { motion: tag as TextMotion } };
    if (tag === 'lento') return { name: tag, style: { slow: true } };
    const free = FREE_COLOR.exec(tag);
    return free && { name: 'color', style: { color: free[1].toLowerCase() } };
}

/** Las que no encierran nada: una pausa o un salto de línea. */
function markOf(tag: string): Pick<Run, 'text' | 'pause' | 'isBreak'> | null {
    if (tag === 'br') return { text: '\n', isBreak: true };
    const pause = PAUSE.exec(tag);
    return pause && { text: '', pause: Math.min(Number(pause[1]), MAX_PAUSE) };
}
export const isMark = ({ pause, isBreak }: Run) => pause !== undefined || Boolean(isBreak);

/** Se cambia por su valor al leerse: `{flag.nombre}`, `{score}`, `{coins}`. */
export const isValueTag = (tag: string) => /^(?:flag\.\w+|score|coins)$/.test(tag);
const CLOSING = new Set<string>([...TEXT_COLORS, ...TEXT_MOTIONS, 'lento', 'color', 'b', 'i']);

const sameStyle = (a: TextStyle, b: TextStyle) =>
    a.color === b.color && Boolean(a.bold) === Boolean(b.bold) && Boolean(a.italic) === Boolean(b.italic)
    && a.motion === b.motion && Boolean(a.slow) === Boolean(b.slow);

export const isStyled = ({ color, bold, italic, motion, slow }: TextStyle) => Boolean(color || bold || italic || motion || slow);

export function parseMarkup(source: string): Markup {
    const runs: Run[] = [];
    const tags: Markup['tags'] = [];
    const problems: MarkupProblem[] = [];
    const open: { name: string; style: TextStyle; tag: string }[] = [];

    const styleNow = (): TextStyle => Object.assign({}, ...open.map((item) => item.style));
    const write = (text: string, from: number, to: number) => {
        if (from === to) return;
        const style = styleNow();
        const last = runs.at(-1);
        if (last && last.to === from && !isMark(last) && sameStyle(last.style, style)) {
            last.text += text;
            last.to = to;
        } else runs.push({ text, from, to, style });
    };

    let at = 0;
    for (const match of source.matchAll(TOKEN)) {
        const [tag, slash, name] = match;
        const from = match.index;
        const to = from + tag.length;
        write(source.slice(at, from), at, from);
        at = to;

        if (name === undefined) {
            write(tag.slice(1), from, to);
        } else if (slash && CLOSING.has(name)) {
            // Se cierra la más cercana con ese nombre: pueden cruzarse sin romper nada.
            const index = open.findLastIndex((item) => item.name === name);
            if (index === -1) problems.push({ tag, kind: 'unopened' });
            else open.splice(index, 1);
            tags.push({ from, to });
        } else {
            const style = slash ? null : styleOf(name);
            const mark = slash ? null : markOf(name);
            if (mark) {
                runs.push({ ...mark, from, to, style: styleNow() });
            } else if (style) {
                open.push({ ...style, tag });
                tags.push({ from, to });
            } else {
                if (slash || !isValueTag(name)) problems.push({ tag, kind: 'unknown' });
                write(tag, from, to);
            }
        }
    }
    write(source.slice(at), at, source.length);
    for (const { tag } of open) problems.push({ tag, kind: 'unclosed' });
    return { runs, tags, problems };
}

/** Lo que lee el jugador, sin etiquetas. */
export const plainText = (source: string): string => parseMarkup(source).runs.map(({ text }) => text).join('');

// ─── Edición ──────────────────────────────────────────────────────────────────

/** Trozo de texto, como está escrito, y su estilo. */
interface Piece { source: string; style: TextStyle }

const TAGS: { key: keyof TextStyle; open: (style: TextStyle) => string; close: (style: TextStyle) => string }[] = [
    {
        key: 'color',
        open:  ({ color = '' }) => (color.startsWith('#') ? `{color ${color}}` : `{${color}}`),
        close: ({ color = '' }) => (color.startsWith('#') ? '{/color}' : `{/${color}}`),
    },
    { key: 'bold', open: () => '{b}', close: () => '{/b}' },
    { key: 'italic', open: () => '{i}', close: () => '{/i}' },
    { key: 'motion', open: ({ motion }) => `{${motion}}`, close: ({ motion }) => `{/${motion}}` },
    { key: 'slow', open: () => '{lento}', close: () => '{/lento}' },
];

/** Escribe los trozos con las etiquetas justas y bien cerradas. `ends`: dónde acaba lo escrito de cada uno. */
function writePieces(pieces: Piece[]): { text: string; ends: number[] } {
    let text = '';
    let open: { tag: typeof TAGS[number]; style: TextStyle }[] = [];
    const closeFrom = (index: number) => {
        for (const { tag, style } of open.splice(index).reverse()) text += tag.close(style);
    };
    const ends = pieces.map(({ source, style }) => {
        if (source) {
            const stale = open.findIndex(({ tag, style: before }) => (before[tag.key] || undefined) !== (style[tag.key] || undefined));
            if (stale !== -1) closeFrom(stale);
            for (const tag of TAGS) {
                if (!style[tag.key] || open.some((item) => item.tag === tag)) continue;
                text += tag.open(style);
                open.push({ tag, style });
            }
            text += source;
        }
        return text.length;
    });
    closeFrom(0);
    open = [];
    return { text, ends };
}

/** Una pausa o un salto van enteros en el trozo donde empiezan. */
const cut = (source: string, runs: Run[], from: number, to: number): Piece[] => runs
    .map((run) => (isMark(run) ? { source: run.from >= from && run.from < to ? source.slice(run.from, run.to) : '', style: run.style } : textPiece(source, run, from, to)))
    .filter((piece) => piece.source);

const textPiece = (source: string, run: Run, from: number, to: number): Piece =>
    ({ source: source.slice(Math.max(run.from, from), Math.max(Math.min(run.to, to), Math.max(run.from, from))), style: run.style });

/** Un tramo del texto con sus estilos completos, aunque empiece o acabe a mitad de uno. */
export const sliceMarkup = (source: string, from: number, to = source.length): string =>
    writePieces(cut(source, parseMarkup(source).runs, from, to)).text;

/** Sustituye un tramo sin dejar etiquetas sueltas. Lo escrito toma el estilo de lo que tapa. */
export function replaceMarkup(source: string, from: number, to: number, insert = ''): { text: string; cursor: number } {
    const { runs } = parseMarkup(source);
    const before = cut(source, runs, 0, from);
    const covered = cut(source, runs, from, to)[0] ?? before.at(-1);
    const { text, ends } = writePieces([...before, { source: insert, style: covered?.style ?? {} }, ...cut(source, runs, to, source.length)]);
    return { text, cursor: ends[before.length] };
}

/** Pone un estilo en un tramo; si ya lo tenía entero, lo quita. `null` quita todos. */
export function toggleStyle(source: string, from: number, to: number, style: TextStyle | null): { text: string; from: number; to: number } {
    const { runs } = parseMarkup(source);
    const before = cut(source, runs, 0, from);
    const chosen = cut(source, runs, from, to);
    const keys = Object.keys(style ?? {}) as (keyof TextStyle)[];
    const already = chosen.length > 0 && chosen.every((piece) => keys.every((key) => piece.style[key] === style![key]));
    const restyled = chosen.map((piece) => ({
        source: piece.source,
        style: !style ? {} : { ...piece.style, ...(already ? Object.fromEntries(keys.map((key) => [key, undefined])) : style) },
    }));
    const { text, ends } = writePieces([...before, ...restyled, ...cut(source, runs, to, source.length)]);
    const end = ends[before.length + restyled.length - 1] ?? 0;
    const length = restyled.length ? end - (ends[before.length] - restyled[0].source.length) : 0;
    return { text, from: end - length, to: end };
}
