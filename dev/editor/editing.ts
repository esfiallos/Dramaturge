// dev/editor/editing.ts — operaciones sobre el guion en modo Escritura.
// Funciones puras: reciben el texto y sus instrucciones, y devuelven el cambio.
// Garantizan que lo escrito siga siendo Koedan válido.

import { commandFor, COMMANDS, newCommandText, type Command } from '../../src/core/lang/commands.ts';
import type { ProjectContent } from '../../src/core/lang/content.ts';
import { EMPTY_TITLE, escapeText, formatInstruction, INDENT, titleSpan, valuesOf, type Values, type WritableType } from '../../src/core/lang/format.ts';
import { storyCommands } from '../../src/core/storyCommands.ts';
import { stageBefore } from '../../src/core/lang/stage.ts';
import { isMark, parseMarkup, plainText as readable, replaceMarkup, sliceMarkup, toggleStyle, type TextStyle } from '../../src/core/markup.ts';
import { KParser, type Statement } from '../../src/core/parser/Parser.ts';
import { graphemes } from '../../src/modules/Typewriter.ts';

/** Sustituir `from`–`to` por `insert` y dejar el cursor en `cursor`. */
export interface Edit {
    from: number;
    to: number;
    insert: string;
    cursor: number;
}

const parser = new KParser();
export const outline = (source: string): Statement[] => parser.outline(source);

type TextInstruction = Extract<Statement['instruction'], { type: 'DIALOGUE' | 'NARRATE' }>;
export type TextStatement = Statement & { instruction: TextInstruction };
/** Las que se ven como una etiqueta. */
export type ActionStatement = Statement & { instruction: Exclude<Statement['instruction'], TextInstruction | { type: 'UNKNOWN' | 'COMMENT' }> };

/** Diálogo o narración: lo que se escribe directamente. */
export const isText = (statement: Statement | undefined): statement is TextStatement =>
    (statement?.instruction.type === 'DIALOGUE' || statement?.instruction.type === 'NARRATE') && Boolean(statement.fields.text);
export const isRaw = (statement: Statement | undefined) => statement?.instruction.type === 'UNKNOWN';
const isNote = (statement: Statement | undefined) => statement?.instruction.type === 'COMMENT';
/** Se ve como una etiqueta: no se escribe dentro. */
export const isAction = (statement: Statement | undefined): statement is ActionStatement =>
    Boolean(statement) && !isText(statement) && !isRaw(statement) && !isNote(statement);

const lineStart = (source: string, pos: number) => source.lastIndexOf('\n', pos - 1) + 1;
const lineEnd = (source: string, pos: number) => {
    const end = source.indexOf('\n', pos);
    return end === -1 ? source.length : end;
};

/** La instrucción que ocupa la línea de `pos`. */
export function statementAt(source: string, statements: Statement[], pos: number): Statement | undefined {
    return statements.find(({ from, to }) => pos >= lineStart(source, from) && pos <= lineEnd(source, to));
}

/** Dónde puede estar el cursor: en el texto, en la nota o detrás de la etiqueta. */
export function clampToText(source: string, statements: Statement[], pos: number): number {
    const statement = statementAt(source, statements, pos);
    if (isText(statement)) return Math.min(Math.max(pos, statement.fields.text.from), statement.fields.text.to);
    if (isNote(statement)) {
        const { from, to } = noteSpan(source, statement!);
        return Math.min(Math.max(pos, from), to);
    }
    if (isAction(statement)) return lineEnd(source, statement.to);
    return pos;
}

/** Lo escrito en una nota, tras `# `, o en un título, entre sus rayas. */
export function noteSpan(source: string, { from, to }: Statement): { from: number; to: number } {
    const start = from + (source[from + 1] === ' ' ? 2 : 1);
    const title = titleSpan(source.slice(start, to));
    return title ? { from: start + title.from, to: start + title.to } : { from: start, to: Math.max(start, to) };
}

/** Profundidad de una línea nueva detrás de esta instrucción. */
function depthAfter(statement: Statement | undefined): number {
    if (!statement) return 0;
    const { type } = statement.instruction;
    return statement.depth + (type.startsWith('IF_') || ['ELSE', 'ELIF', 'PARALLEL', 'CHOICE', 'OPTION', 'DUEL', 'ROUND', 'HIT', 'MISS'].includes(type) ? 1 : 0);
}

/** Sangría que corresponde a la posición, según el bloque en que está. */
export function indentAt(statements: Statement[], pos: number): string {
    return INDENT.repeat(depthAfter(statements.findLast(({ from }) => from <= pos)));
}

const textOf = (source: string, { fields }: Statement) => source.slice(fields.text.from, fields.text.to);
/** Lleva estilos bien cerrados: al cortarlo hay que volver a cerrarlos. */
function isStyledText(source: string, statement: Statement): boolean {
    const { tags, problems } = parseMarkup(textOf(source, statement));
    return tags.length > 0 && problems.every(({ kind }) => kind === 'unknown');
}

/** La misma clase de línea con otro texto (ya escapado). */
function textLine(source: string, statement: Statement, text: string, keepVoice: boolean): string {
    const { from, to, fields } = statement;
    const suffix = keepVoice ? source.slice(fields.text.to, to) : '"';
    return source.slice(from, fields.text.from) + text + suffix;
}

/**
 * Adapta lo que se escribe, pega o borra para no romper la sintaxis oculta:
 * comillas escapadas, y al borrar entre varias líneas se unen sus textos.
 */
export function adaptEdit(source: string, statements: Statement[], from: number, to: number, insert: string): Edit {
    const inside = (s: Statement, pos: number) => isText(s) && pos >= s.fields.text.from && pos <= s.fields.text.to;

    if (from === to) {
        const statement = statementAt(source, statements, from);
        if (isText(statement)) from = to = clampToText(source, statements, from);
        else if (isAction(statement)) {
            if (!insert) return { from, to, insert, cursor: from };
            // Pegar sobre una etiqueta: va en una línea nueva, debajo.
            const end = lineEnd(source, statement.to);
            const block = plainText(insert, indentAt(statements, end));
            return { from: end, to: end, insert: `\n${block.insert}`, cursor: end + 1 + block.cursor };
        }
    }

    const first = statementAt(source, statements, from);
    const last  = statementAt(source, statements, to);
    if (isText(first) && first === last) {
        from = clampToText(source, statements, from);
        to   = clampToText(source, statements, to);
    } else if (isText(first) && from > first.fields.text.to && from < first.to) {
        from = first.fields.text.to;
    }
    const startsInText = isText(first) && from >= first.fields.text.from && from <= first.fields.text.to;
    const endsInText   = isText(last) && to <= last.fields.text.to;

    if (startsInText && first === last && inside(first, to)) {
        const [head, ...rest] = insert.replace(/\r\n?/g, '\n').split(/\n+/).map((line, i) => escapeText(i ? line.trim() : line));
        const { text } = first.fields;
        const styled = isStyledText(source, first);
        if (rest.length === 0) {
            if (!styled || from === to) return { from, to, insert: head, cursor: from + head.length };
            const next = replaceMarkup(textOf(source, first), from - text.from, to - text.from, head);
            return { from: text.from, to: text.to, insert: next.text, cursor: text.from + next.cursor };
        }
        // Varios párrafos: cada uno, una línea del mismo tipo.
        const indent = INDENT.repeat(first.depth);
        const tail   = styled ? sliceMarkup(textOf(source, first), to - text.from) : source.slice(to, text.to);
        const lines  = rest.filter((line, i) => line || i === rest.length - 1)
            .map((line, i, all) => indent + textLine(source, first, line + (i === all.length - 1 ? tail : ''), false));
        const start  = styled ? text.from : from;
        const before = styled ? sliceMarkup(textOf(source, first), 0, from - text.from) : '';
        const output = before + head + source.slice(text.to, first.to) + '\n' + lines.join('\n');
        return { from: start, to: first.to, insert: output, cursor: start + output.length - tail.length - 1 };
    }

    // Una nota es una sola línea.
    if (isNote(first) && first === last && from >= noteSpan(source, first!).from) {
        const line = insert.replace(/\s*\n\s*/g, ' ');
        return { from, to, insert: line, cursor: from + line.length };
    }

    const text = escapeText(insert.replace(/\s*\n\s*/g, ' '));
    if (startsInText) {
        const suffix = source.slice(first.fields.text.to, first.to);
        // Una etiqueta a medio seleccionar se va entera.
        const end  = endsInText || (last && to > last.from && !isRaw(last) && !isNote(last)) ? last!.to : to;
        const cut  = endsInText && last !== first ? Math.max(to, last.fields.text.from) - last.fields.text.from : null;
        const tail = cut === null ? '' : isStyledText(source, last!) ? sliceMarkup(textOf(source, last!), cut) : textOf(source, last!).slice(cut);
        const start  = isStyledText(source, first) ? first.fields.text.from : from;
        const before = start < from ? sliceMarkup(textOf(source, first), 0, from - start) : '';
        return { from: start, to: end, insert: before + text + tail + suffix, cursor: start + before.length + text.length };
    }

    const start = first && !isRaw(first) && !isNote(first) && from < first.to ? first.from : from;
    if (endsInText && to > last.from) {
        const prefix = source.slice(last.from, last.fields.text.from);
        const target = Math.max(to, last.fields.text.from);
        if (isStyledText(source, last)) {
            const tail = sliceMarkup(textOf(source, last), target - last.fields.text.from);
            return { from: start, to: last.fields.text.to, insert: prefix + text + tail, cursor: start + prefix.length + text.length };
        }
        return { from: start, to: target, insert: prefix + text, cursor: start + prefix.length + text.length };
    }
    const end = isAction(last) || isText(last) ? (to > last.from ? last.to : to) : to;

    // Pegar en una línea vacía.
    if (insert && from === to && !first && !/^\/[^\n]*$/.test(insert)) { // `/` abre el menú
        const indent = source.slice(lineStart(source, from), from).trim() === '' ? indentAt(statements, from) : '';
        const block  = plainText(insert, indent);
        const line   = lineStart(source, from);
        return { from: line, to: lineEnd(source, from), insert: block.insert, cursor: line + block.cursor };
    }
    return { from: start, to: end, insert, cursor: start + insert.length };
}

/** Texto pegado fuera de un diálogo: si es Koedan se respeta; si no, son narraciones. */
function plainText(input: string, indent: string): { insert: string; cursor: number } {
    const lines = input.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim());
    const pasted = outline(lines.join('\n'));
    const isScript = pasted.length > 0 && pasted.every((statement) => !isRaw(statement));
    const insert = lines
        .map((line) => (line === '' ? '' : indent + (isScript ? line : formatInstruction('NARRATE', { text: line }))))
        .join('\n');
    return { insert, cursor: insert.length - (!isScript && insert.endsWith('"') ? 1 : 0) };
}

/** Empieza una narración donde está el cursor: en su línea vacía, o debajo de una etiqueta. */
export function beginNarration(source: string, statements: Statement[], pos: number): Edit | null {
    const statement = statementAt(source, statements, pos);
    if (statement && !isAction(statement)) return null;
    const line = lineStart(source, pos);
    const from = statement ? lineEnd(source, statement.to) : line;
    const insert = `${statement ? '\n' : ''}${indentAt(statements, statement ? from : line)}narrate ""`;
    return { from, to: statement ? from : lineEnd(source, pos), insert, cursor: from + insert.length - 1 };
}

/** Enter: parte el texto, repite personaje, o sale del diálogo si está vacío. */
export function enter(source: string, statements: Statement[], pos: number): Edit | null {
    const statement = statementAt(source, statements, pos);
    if (isRaw(statement)) return null;

    if (!isText(statement)) {
        const from = statement ? lineEnd(source, statement.to) : pos;
        const insert = `\n${indentAt(statements, from)}`;
        return { from, to: from, insert, cursor: from + insert.length };
    }

    const { text } = statement.fields;
    const indent = INDENT.repeat(statement.depth);
    if (!source.slice(text.from, text.to).trim()) {
        const from = lineStart(source, statement.from);
        return { from, to: statement.to, insert: indent, cursor: from + indent.length };
    }
    const head = source.slice(text.to, statement.to);
    let at   = Math.min(Math.max(pos, text.from), text.to);
    let tail = source.slice(at, text.to).trimStart();
    if (isStyledText(source, statement)) {
        if (!readable(tail)) {
            // Solo quedan etiquetas por cerrar: es el final del texto.
            at = text.to;
            tail = '';
        } else {
            const written = textOf(source, statement);
            const before = sliceMarkup(written, 0, at - text.from);
            tail = sliceMarkup(written, at - text.from).trimStart();
            const start = `${before}${head}\n${indent}${textLine(source, statement, '', false).slice(0, -1)}`;
            return { from: text.from, to: statement.to, insert: `${start}${tail}"`, cursor: text.from + start.length };
        }
    }
    if (!tail && statement.instruction.type === 'NARRATE') {
        const insert = `${head}\n${indent}`;
        return { from: at, to: statement.to, insert, cursor: at + insert.length };
    }
    const next   = indent + textLine(source, statement, '', false);
    const insert = `${head}\n${next.slice(0, -1)}${tail}"`;
    return { from: at, to: statement.to, insert, cursor: at + insert.length - tail.length - 1 };
}

/** Retroceso al principio de un texto o sobre una etiqueta. Null: borrado normal. */
export function backspace(source: string, statements: Statement[], pos: number): Edit | null {
    const statement = statementAt(source, statements, pos);
    if (!statement) {
        // Línea vacía: se quita y se vuelve al final de la anterior.
        const line = lineStart(source, pos);
        if (line === 0) return { from: 0, to: pos, insert: '', cursor: 0 };
        return { from: line - 1, to: lineEnd(source, pos), insert: '', cursor: clampToText(source, statements, line - 1) };
    }
    if (isAction(statement)) return remove(source, statements, statement);
    if (isNote(statement) && pos <= noteSpan(source, statement!).from) {
        const from = lineStart(source, statement!.from);
        const written = noteSpan(source, statement!);
        return source.slice(written.from, written.to).trim()
            ? { from: pos, to: pos, insert: '', cursor: pos }
            : { from, to: statement!.to, insert: '', cursor: from };
    }
    if (!isText(statement)) return null;
    if (pos > statement.fields.text.from) {
        const visible = visibleBefore(source, statement, pos);
        if (visible === pos) return null;
        if (visible > statement.fields.text.from) return eraseBefore(source, statement, visible);
        pos = statement.fields.text.from; // solo había etiquetas: es el principio del texto
    }

    const { text } = statement.fields;
    const from = lineStart(source, statement.from);
    if (text.from === text.to) return { from, to: statement.to, insert: '', cursor: from };
    if (statement.instruction.type === 'DIALOGUE') {
        const insert = 'narrate "';
        return { from: statement.from, to: text.from, insert, cursor: statement.from + insert.length };
    }
    const previous = statements[statements.indexOf(statement) - 1];
    if (isText(previous) && previous.endLine === statement.line - 1) {
        const join = previous.fields.text.to;
        const tail = source.slice(text.from, text.to) + source.slice(join, previous.to);
        return { from: join, to: statement.to, insert: tail, cursor: join };
    }
    if (from > 0 && !source.slice(lineStart(source, from - 1), from - 1).trim()) {
        const blank = lineStart(source, from - 1);
        return { from: blank, to: from, insert: '', cursor: blank + pos - from };
    }
    return { from: pos, to: pos, insert: '', cursor: pos };
}

/** Dónde acaba el último carácter visible antes de `pos`: salta las etiquetas ocultas. */
function visibleBefore(source: string, statement: TextStatement, pos: number): number {
    const { from } = statement.fields.text;
    const tags = parseMarkup(textOf(source, statement)).tags;
    let at = pos - from;
    for (let tag; (tag = tags.find(({ to }) => to === at)); ) at = tag.from;
    return from + at;
}

/** Borra el carácter visible que acaba en `pos`, con su barra de escape si la tiene. */
function eraseBefore(source: string, statement: TextStatement, pos: number): Edit {
    const { text } = statement.fields;
    const before = source.slice(text.from, pos);
    const mark = parseMarkup(textOf(source, statement)).runs.find((run) => isMark(run) && run.to === before.length);
    const last = mark ? mark.to - mark.from : /\\["\\]$/.test(before) ? 2 : graphemes(before).at(-1)!.length;
    const next = replaceMarkup(textOf(source, statement), pos - text.from - last, pos - text.from);
    return { from: text.from, to: text.to, insert: next.text, cursor: text.from + next.cursor };
}

/** Pone una pausa o un salto de línea (`{p 0.5}`, `{br}`) donde está el cursor. Null si no está en un texto. */
export function insertMark(source: string, statements: Statement[], pos: number, mark: string): Edit | null {
    const statement = statementAt(source, statements, pos);
    if (!isText(statement)) return null;
    const { text } = statement.fields;
    const at = clampToText(source, statements, pos) - text.from;
    const next = replaceMarkup(textOf(source, statement), at, at, mark);
    return { from: text.from, to: text.to, insert: next.text, cursor: text.from + next.cursor };
}

export interface StyleEdit { from: number; to: number; insert: string; anchor: number; head: number }

/** Pone o quita un estilo en la parte elegida de cada texto. `null` los quita todos. Null si no hay texto. */
export function applyStyle(source: string, statements: Statement[], from: number, to: number, style: TextStyle | null): StyleEdit | null {
    const touched = statements.filter(isText).filter(({ fields: { text } }) => from < text.to && to > text.from);
    if (!touched.length) return null;
    const start = touched[0].fields.text.from;
    let insert = '';
    let copied = start;
    let anchor = 0;
    let head = 0;
    for (const statement of touched) {
        const { text } = statement.fields;
        const next = toggleStyle(textOf(source, statement), Math.max(from - text.from, 0), Math.min(to, text.to) - text.from, style);
        insert += source.slice(copied, text.from);
        if (statement === touched[0]) anchor = start + insert.length + next.from;
        head = start + insert.length + next.to;
        insert += next.text;
        copied = text.to;
    }
    return { from: start, to: copied, insert, anchor, head };
}

/** Por posición: la instrucción puede venir de otra lectura del mismo guion. */
const indexIn = (statements: Statement[], { from }: Statement) => statements.findIndex((s) => s.from === from);

/** Índice de lo primero que ya no pertenece a la opción `index`. */
function optionEnd(statements: Statement[], index: number): number {
    const { depth } = statements[index];
    const end = statements.findIndex((s, i) => i > index && s.depth <= depth && ['OPTION', 'ENDCHOICE'].includes(s.instruction.type));
    return end === -1 ? statements.length : end;
}

/** Las opciones de una elección, en orden. */
export function optionsOf(statements: Statement[], choice: Statement): Statement[] {
    const options: Statement[] = [];
    for (const statement of statements.slice(indexIn(statements, choice) + 1)) {
        if (statement.depth <= choice.depth) break;
        if (statement.instruction.type === 'OPTION' && statement.depth === choice.depth + 1) options.push(statement);
    }
    return options;
}

/** Añade una opción: a una elección, al final; a otra opción, detrás de ella. */
export function addOption(source: string, statements: Statement[], statement: Statement): Edit {
    const last = statement.instruction.type === 'CHOICE' ? optionsOf(statements, statement).at(-1) ?? statement : statement;
    const index = indexIn(statements, last);
    const next = last === statement && statement.instruction.type === 'CHOICE' ? statements[index + 1] : statements[optionEnd(statements, index)];
    const indent = INDENT.repeat(statement.depth + (statement.instruction.type === 'CHOICE' ? 1 : 0));
    const block = `${indent}${formatInstruction('OPTION', { text: 'Nueva opción' })}\n${indent}${INDENT}`;
    const from = next ? lineStart(source, next.from) : source.length;
    const insert = next ? `${block}\n` : `${source.endsWith('\n') || !source ? '' : '\n'}${block}`;
    return { from, to: from, insert, cursor: from + insert.indexOf('"\n') + 1 };
}

/** Lo que se puede añadir a un duelo desde sus fichas. `NARRATE`: al acabar la ronda, salga como salga. */
export type DuelPart = 'ROUND' | 'DUEL_OPTION' | 'POSES' | 'HIT' | 'MISS' | 'NARRATE';

/** Las líneas de dentro de un duelo, de una ronda, de `hit` o de `miss`. */
const insideOf = (statements: Statement[], statement: Statement): Statement[] => {
    const rest = statements.slice(indexIn(statements, statement) + 1);
    const end = rest.findIndex(({ depth }) => depth <= statement.depth);
    return end === -1 ? rest : rest.slice(0, end);
};

/** Lo que aún se puede añadir aquí. */
export function duelPartsFor(statements: Statement[], statement: Statement): DuelPart[] {
    const has = (type: DuelPart) => insideOf(statements, statement).filter(({ instruction }) => instruction.type === type).length;
    switch (statement.instruction.type) {
        case 'DUEL':        return has('POSES') < (statement.instruction.left === statement.instruction.right ? 1 : 2) ? ['ROUND', 'POSES'] : ['ROUND'];
        case 'ROUND':       return ['DUEL_OPTION', ...(['HIT', 'MISS'] as const).filter((type) => !has(type)), 'NARRATE', 'ROUND'];
        case 'DUEL_OPTION': return ['DUEL_OPTION'];
        default:            return [];
    }
}

/** Añade una parte a un duelo, en el sitio que le toca según lo que está elegido. */
export function addToDuel(source: string, statements: Statement[], statement: Statement, type: DuelPart): Edit {
    const rest = statements.slice(indexIn(statements, statement) + 1);
    const { instruction, depth: own } = statement;
    const isRound = instruction.type === 'ROUND';
    const next = instruction.type === 'DUEL_OPTION' || type === 'POSES' ? rest[0]
        : type === 'DUEL_OPTION' || type === 'HIT' ? rest.find((s) => s.instruction.type !== 'DUEL_OPTION')
            : isRound && type !== 'MISS' ? rest.find((s) => s.depth < own || s.instruction.type === 'ROUND')
                : rest.find(({ depth }) => depth <= own);
    const depth = own + (instruction.type === type || type === 'NARRATE' ? 0 : 1);
    const line = (extra: number, kind: WritableType, values: Values = {}) => INDENT.repeat(depth + extra) + formatInstruction(kind, values);
    const { initial } = COMMANDS.find((command) => command.type === type)!;
    const lines = type === 'ROUND' ? [line(0, type, initial), line(1, 'DUEL_OPTION', { text: 'Primera respuesta', ok: 'ok' }), line(1, 'DUEL_OPTION', { text: 'Segunda respuesta' })]
        : type === 'HIT' ? [line(0, type), line(1, 'NARRATE', { text: 'Lo que pasa si acierta.' })]
            : type === 'MISS' ? [line(0, type), line(1, 'NARRATE', { text: 'Lo que pasa si falla.' })]
                : type === 'NARRATE' ? [line(0, type, { text: 'Lo que pasa antes de la ronda siguiente.' })]
                    : type === 'POSES' && instruction.type === 'DUEL'
                        ? [...new Set([instruction.left, instruction.right])].filter((actor) => !insideOf(statements, statement)
                            .some(({ instruction: i }) => i.type === 'POSES' && i.actor === actor)).map((actor) => line(0, type, { actor }))
                        : [line(0, type, initial)];
    const block = lines.join('\n');
    const from = next ? lineStart(source, next.from) : source.length;
    const before = next || source.endsWith('\n') ? '' : '\n';
    return { from, to: from, insert: `${before}${block}${next ? '\n' : ''}`, cursor: from + before.length + (lines[0]?.length ?? 0) };
}

/** Añade otro caso (`elif`) a una condición, justo antes del siguiente. Null si el bloque no se cierra. */
export function addCase(source: string, statements: Statement[], statement: Statement): Edit | null {
    const next = statements.slice(indexIn(statements, statement) + 1)
        .find(({ depth, instruction }) => depth === statement.depth && ['ELIF', 'ELSE', 'ENDIF'].includes(instruction.type));
    if (!next) return null;
    const indent = INDENT.repeat(statement.depth);
    const line = indent + formatInstruction('ELIF', COMMANDS.find(({ id }) => id === 'elif')!.initial);
    const from = lineStart(source, next.from);
    return { from, to: from, insert: `${line}\n${indent}${INDENT}\n`, cursor: from + line.length };
}

/** Cambia de sitio una opción con todo lo que lleva dentro. Null si no hay otra en ese lado. */
export function moveOption(source: string, statements: Statement[], choice: Statement, position: number, step: -1 | 1): Edit | null {
    const options = optionsOf(statements, choice);
    const [upper, lower] = [options[Math.min(position, position + step)], options[Math.max(position, position + step)]];
    if (!upper || !lower) return null;
    const after = statements[optionEnd(statements, indexIn(statements, lower))];
    if (!after) return null; // sin `endchoice` no se sabe dónde acaba
    const [a, b, c] = [upper, lower, after].map(({ from }) => lineStart(source, from));
    return { from: a, to: c, insert: source.slice(b, c) + source.slice(a, b), cursor: a };
}

/** Quita una instrucción y su línea. De un bloque se quita el marco y queda lo de dentro. */
export function remove(source: string, statements: Statement[], statement: Statement): Edit {
    const index = statements.indexOf(statement);
    const { type } = statement.instruction;
    const doomed = [statement];
    if (type === 'OPTION') {
        // Sin su opción, lo de dentro pasaría a la anterior.
        doomed.push(...statements.slice(index + 1, optionEnd(statements, index)));
    } else if (type === 'DUEL' || type === 'ROUND' || type === 'HIT' || type === 'MISS') {
        // Lo de dentro no vale nada fuera.
        const rest = statements.slice(index + 1);
        const end = rest.findIndex((s) => s.depth <= statement.depth);
        doomed.push(...rest.slice(0, end === -1 ? rest.length : end + (type === 'DUEL' && rest[end].instruction.type === 'ENDDUEL' ? 1 : 0)));
    } else if (type === 'CHOICE') {
        const rest = statements.slice(index + 1);
        const end = rest.findIndex((s) => s.depth === statement.depth && s.instruction.type === 'ENDCHOICE');
        if (end !== -1) doomed.push(rest[end], ...rest.slice(0, end).filter((s) => s.depth === statement.depth + 1 && s.instruction.type === 'OPTION'));
    } else if (type.startsWith('IF_') || type === 'PARALLEL') {
        const rest = statements.slice(index + 1);
        const end  = rest.findIndex((s) => s.depth === statement.depth && ['ENDIF', 'END'].includes(s.instruction.type));
        if (end !== -1) {
            doomed.push(rest[end]);
            doomed.push(...rest.slice(0, end).filter((s) => s.depth === statement.depth && ['ELSE', 'ELIF'].includes(s.instruction.type)));
        }
    }
    const lines = new Set(doomed.flatMap(({ line, endLine }) =>
        Array.from({ length: endLine - line + 1 }, (_, i) => line + i)));
    const from = lineStart(source, statement.from);
    const lastLine = Math.max(...lines);
    let to = source.length;
    const kept: string[] = [];
    let offset = 0;
    source.split('\n').forEach((line, i) => {
        if (i >= statement.line && i <= lastLine && !lines.has(i)) kept.push(line);
        offset += line.length + 1;
        if (i === lastLine) to = Math.min(offset, source.length);
    });
    const insert = kept.length ? `${kept.join('\n')}${to < source.length || source.endsWith('\n') ? '\n' : ''}` : '';
    return { from, to, insert, cursor: from };
}

/** Cambia los datos de una instrucción; el texto escrito queda intacto. */
export function setValues(source: string, statement: Statement, values: Values): Edit {
    const { from, to, fields } = statement;
    const command = commandFor(statement.instruction)!;
    let insert: string;
    if (isText(statement)) {
        // Se da formato con el texto vacío y se devuelve el original a su sitio.
        const frame = formatInstruction(command.type, { ...values, text: '' });
        const split = frame.indexOf('""') + 1;
        insert = frame.slice(0, split) + source.slice(fields.text.from, fields.text.to) + frame.slice(split);
    } else {
        insert = formatInstruction(command.type, values);
    }
    return { from, to, insert, cursor: from };
}

/** Rellena un comando nuevo con lo que hay en el proyecto y lo que ya pasó en la escena. */
export function initialValues(command: Command, before: Statement[], content: ProjectContent): Values {
    const values = { ...command.initial };
    const pick = (known: string[]) => known[0] ?? 'pendiente';
    const used = before.map(({ instruction }) => instruction);
    const onStage = stageBefore(before).at(-1)!;

    for (const { key, kind } of command.fields) {
        if (values[key] !== '') continue;
        if (kind === 'actor') {
            // Entra quien no está; se mueve o sale quien está; para lo demás, el último que actuó.
            const present = onStage.size ? onStage : new Set(content.carried);
            const mustBeThere = command.id === 'move' || command.id === 'hide';
            const last = used.findLast((instruction) => 'actor' in instruction && instruction.actor
                && (!mustBeThere || present.size === 0 || present.has(instruction.actor))) as { actor: string } | undefined;
            const fresh = command.id === 'show' ? content.actors.find(({ id }) => !onStage.has(id))?.id
                : mustBeThere && !last ? [...present][0] : undefined;
            // En un duelo, dos distintos: primero, quienes están en escena.
            const rivals = command.id === 'duel' && [...new Set([...present, ...content.actors.map(({ id }) => id)])];
            values[key] = rivals ? rivals[key === 'right' ? 1 : 0] ?? pick(rivals) : fresh ?? last?.actor ?? pick(content.actors.map(({ id }) => id));
        } else if (kind === 'pose') {
            const last = used.findLast((i) => 'pose' in i && i.actor === values.actor) as { pose: string } | undefined;
            values[key] = last?.pose ?? pick(content.actors.find(({ id }) => id === values.actor)?.poses ?? []);
        } else if (kind === 'background') values[key] = pick(content.backgrounds);
        else if (kind === 'music')  values[key] = pick(content.music);
        else if (kind === 'sound')  values[key] = pick(content.sounds);
        else if (kind === 'video')  values[key] = pick(content.videos ?? []);
        else if (kind === 'command') values[key] = pick(storyCommands().map(({ name }) => name));
        else if (kind === 'puzzle') values[key] = pick(content.puzzles.map(({ id }) => id));
        else if (kind === 'scene')  values[key] = pick(content.scenes);
        else if (kind === 'place')  values[key] = pick((content.places ?? []).map(({ id }) => id));
        else if (kind === 'item')   values[key] = pick((content.items ?? []).map(({ id }) => id));
        else if (kind === 'cg') {
            // La primera que la escena aún no enseñe ni desbloquee.
            const given = used.flatMap((i) => (i.type === 'UNLOCK' || i.type === 'CG_SHOW' ? [i.cgId] : []));
            values[key] = pick((content.cgs ?? []).map(({ id }) => id).filter((id) => !given.includes(id)));
        } else if (kind === 'fact') {
            // El primero que la escena aún no haya descubierto.
            const facts = (content.actors.find(({ id }) => id === values.actor)?.facts ?? []).map(({ id }) => id);
            const told = used.flatMap((i) => (i.type === 'REVEAL' && i.actor === values.actor ? [i.fact] : []));
            values[key] = pick(facts.filter((id) => !told.includes(id)));
        }
    }
    return values;
}

/** Inserta un comando: en la línea vacía (o la del menú «/»), o debajo de la actual. */
export function insertCommand(
    source: string, statements: Statement[], pos: number, command: Command, content: ProjectContent,
): Edit {
    const current = statementAt(source, statements, pos);
    const replaces = !current || (isRaw(current) && source.slice(current.from, current.to).startsWith('/'));
    const from = replaces ? lineStart(source, pos) : lineEnd(source, current.to);
    const to   = replaces ? lineEnd(source, pos) : from;
    const previous = statements.filter((statement) => statement !== current || !replaces).filter((s) => s.from <= pos);

    const indent = indentAt(previous, pos);
    const block  = newCommandText(command, initialValues(command, previous, content), indent);
    const insert = (replaces ? '' : '\n') + block;
    const start  = from + insert.length - block.length + indent.length;
    const firstLineEnd = start + (block.indexOf('\n') === -1 ? block.length : block.indexOf('\n')) - indent.length;
    const typed = { dialogue: 1, narrate: 1, title: EMPTY_TITLE.length / 2 }[command.id] ?? 0;
    const cursor = firstLineEnd - typed;
    return { from, to, insert, cursor };
}

/** Pone en escena a `actor` justo antes de `statement` (o del bloque «a la vez» que la contiene). */
export function addEntrance(source: string, statements: Statement[], statement: Statement, actor: string, content: ProjectContent): Edit {
    const index = statements.indexOf(statement);
    let target = statement;
    for (let i = index - 1; i >= 0 && statements[i].instruction.type !== 'END'; i--) {
        if (statements[i].instruction.type === 'PARALLEL') { target = statements[i]; break; }
    }
    const show = COMMANDS.find(({ id }) => id === 'show')!;
    const values = initialValues({ ...show, initial: { ...show.initial, actor } }, statements.slice(0, statements.indexOf(target)), content);
    const from = lineStart(source, target.from);
    const line = INDENT.repeat(target.depth) + formatInstruction('SPRITE_SHOW', values);
    return { from, to: from, insert: `${line}\n`, cursor: from + line.length };
}

/** Quien habla o entra: tiene que estar en el reparto. */
export const actorsIn = (statements: Statement[]): Set<string> => new Set(statements.flatMap(({ instruction }) =>
    (instruction.type === 'DIALOGUE' || instruction.type === 'SPRITE_SHOW' ? [instruction.actor]
        : instruction.type === 'DUEL' ? [instruction.left, instruction.right] : [])));
export const castOf = (statements: Statement[]): string[] => [...new Set(statements.flatMap(({ instruction }) =>
    (instruction.type === 'PAWN_LOAD' ? instruction.names : [])))];

const listNames = new Intl.ListFormat('es');
export const people = (count: number) => (count === 1 ? '1 personaje' : `${count} personajes`);

/** Qué cambió en el reparto, para contarlo. Null si nada. */
export function castNews(added: string[], removed: string[], total: number): string | null {
    const say = (names: string[], one: string, many: string) => names.length && `${listNames.format(names)} ${names.length === 1 ? one : many} del reparto`;
    const parts = [
        added.length && `${listNames.format(added)} ${added.length === 1 ? 'entra' : 'entran'} en el reparto`,
        say(removed, 'sale', 'salen'),
    ].filter(Boolean);
    if (!parts.length) return null;
    return `${parts.join('; ')}. ${total ? `Ahora ${total === 1 ? 'es' : 'son'} ${people(total)}` : 'Ya no queda nadie'}.`;
}

/** Deja solo lo que cambia: así deshacer no pisa otros cambios de la misma línea. */
function tighten(source: string, { from, to, insert, cursor }: Edit): Edit {
    while (from < to && insert && source[from] === insert[0]) { from++; insert = insert.slice(1); }
    while (from < to && insert && source[to - 1] === insert.at(-1)) { to--; insert = insert.slice(0, -1); }
    return { from, to, insert, cursor };
}

function newCast(source: string, statements: Statement[], names: string[]): Edit {
    const first = statements.find((statement) => !isNote(statement));
    const from  = first ? lineStart(source, first.from) : source.length;
    const gap   = !first && source && !source.endsWith('\n') ? '\n' : '';
    return { from, to: from, insert: `${gap}${formatInstruction('PAWN_LOAD', { names: names.join(', ') })}\n`, cursor: from };
}

/** Escribe el reparto elegido. Si había varias líneas de reparto, queda una. Null si no cambia nada. */
export function setCast(source: string, statements: Statement[], names: string[]): Edit | null {
    const casts = statements.filter(({ instruction }) => instruction.type === 'PAWN_LOAD');
    const before = castOf(statements);
    if (names.length === before.length && names.every((name) => before.includes(name))) return null;
    if (casts.length === 0) return newCast(source, statements, names);

    const ordered = [...before.filter((name) => names.includes(name)), ...names.filter((name) => !before.includes(name))];
    const from = lineStart(source, casts[0].from);
    const to = Math.min(lineEnd(source, casts.at(-1)!.to) + 1, source.length);
    const doomed = new Set(casts.slice(ordered.length ? 1 : 0).map(({ line }) => line));
    const firstLine = casts[0].line;
    let insert = source.slice(from, to).split('\n').filter((_, i) => !doomed.has(firstLine + i)).join('\n');
    if (ordered.length) {
        insert = source.slice(from, casts[0].from) + formatInstruction('PAWN_LOAD', { names: ordered.join(', ') })
            + insert.slice(casts[0].to - from);
    }
    return tighten(source, { from, to, insert, cursor: from });
}

/** Añade al reparto (`pawn`) los personajes que se usan y faltan. Null si no falta ninguno. */
export function syncCast(source: string, statements: Statement[], content: ProjectContent): Edit | null {
    const known = new Set(content.actors.map(({ id }) => id));
    const loaded = new Set<string>();
    const missing = new Set<string>();
    let firstUse = Infinity;
    for (const { instruction, from } of statements) {
        if (instruction.type === 'PAWN_LOAD') instruction.names.forEach((name) => loaded.add(name));
        else if ((instruction.type === 'DIALOGUE' || instruction.type === 'SPRITE_SHOW')
            && known.has(instruction.actor) && !loaded.has(instruction.actor)) {
            missing.add(instruction.actor);
            firstUse = Math.min(firstUse, from);
        }
    }
    if (missing.size === 0) return null;

    const cast = statements.find(({ instruction, depth, from }) =>
        instruction.type === 'PAWN_LOAD' && depth === 0 && from < firstUse);
    if (cast) {
        const names = [valuesOf(cast.instruction).names, ...missing].join(', ');
        const insert = formatInstruction('PAWN_LOAD', { names });
        return tighten(source, { from: cast.from, to: cast.to, insert, cursor: cast.from });
    }
    return newCast(source, statements, [...missing]);
}
