// src/modules/puzzle/validate.ts — revisa un acertijo y explica qué le falta.

import { normalize, isBlank, toNumber, wheelSymbols } from './answers.ts';
import { cipherProblem, encrypt, isLetter, plain, substitution } from './ciphers.ts';
import { ANSWERS, CIPHERS, PIECES } from './catalog.ts';
import { customAnswers, customPieces } from './plugins.ts';
import { type AnswerSpec, MAX_HINTS, type Piece, type PieceOf, type PuzzleFile } from './types.ts';

/** `error`: no se puede jugar. `warning`: se puede, pero conviene mirarlo. */
export interface Problem {
    severity: 'error' | 'warning';
    message: string;
    /** `title`, `answer`, `pieces.0`… para señalar la ficha. */
    at: string;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const isTable = (value: unknown): value is string[][] =>
    Array.isArray(value) && value.length > 0 && value.every((row) => isTexts(row) && row.length === value[0].length && row.length > 0);
const repeated = (texts: string[]) => texts.some((text, i) => texts.findIndex((other) => normalize(other) === normalize(text)) !== i);
const isBadNumber = (value: unknown) => value !== undefined && !(Number.isInteger(value) && (value as number) >= 0);

/** Imágenes que nombra el acertijo. */
export const imagesOf = ({ pieces, answer }: PuzzleFile): string[] =>
    [...pieces, answer].flatMap((part) => ('src' in part && part.src ? [part.src] : []));

export function validatePuzzle(data: unknown): Problem[] {
    const problems: Problem[] = [];
    const report = (severity: Problem['severity'], at: string, message: string) => { problems.push({ severity, at, message }); };
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        report('error', 'title', 'El archivo no contiene un acertijo.');
        return problems;
    }
    const puzzle = data as PuzzleFile;

    if (!isText(puzzle.title) || !puzzle.title.trim()) report('warning', 'title', 'Falta el título.');
    if (!isText(puzzle.text) || !puzzle.text.trim()) report('warning', 'text', 'Falta el enunciado.');

    if (!Array.isArray(puzzle.pieces)) report('error', 'pieces', 'Falta la lista de piezas.');
    else puzzle.pieces.forEach((piece, i) => checkPiece(piece, puzzle.pieces, (severity, message) => report(severity, `pieces.${i}`, message)));

    if (!puzzle.answer || !Object.hasOwn(ANSWERS, puzzle.answer.type)) report('error', 'answer', 'Falta elegir cómo se responde.');
    else checkAnswer(puzzle.answer, (message, severity = 'error') => report(severity, 'answer', message));

    if (puzzle.hints !== undefined && !isTexts(puzzle.hints)) report('error', 'hints', 'Las pistas deben ser textos.');
    else if ((puzzle.hints?.length ?? 0) > MAX_HINTS) report('error', 'hints', `Como mucho ${MAX_HINTS} pistas.`);
    else if (puzzle.hints?.some((hint) => !hint.trim())) report('warning', 'hints', 'Hay una pista vacía.');

    if (isBadNumber(puzzle.score)) report('error', 'score', 'Los puntos deben ser un número entero, 0 o más.');
    if (isBadNumber(puzzle.failCost)) report('error', 'failCost', 'Lo que resta cada fallo debe ser un número entero, 0 o más.');
    if (isBadNumber(puzzle.minScore)) report('error', 'minScore', 'El mínimo debe ser un número entero, 0 o más.');
    else if ((puzzle.minScore ?? 0) > (puzzle.score ?? 0)) report('warning', 'minScore', 'El mínimo es mayor que lo que vale el acertijo: siempre dará todos los puntos.');
    if (isBadNumber(puzzle.hintCoins)) report('error', 'hintCoins', 'Las monedas de la pista deben ser un número entero, 0 o más.');
    if (isBadNumber(puzzle.hintCost)) report('error', 'hintCost', 'El coste de la pista debe ser un número entero, 0 o más.');
    if (puzzle.attempts !== undefined && (isBadNumber(puzzle.attempts) || puzzle.attempts < 1)) report('error', 'attempts', 'Hace falta al menos un intento.');
    if (puzzle.required && puzzle.attempts !== undefined) report('warning', 'attempts', 'Es de historia: se puede fallar sin límite, y el de intentos no se usa.');
    if (puzzle.required && !puzzle.hints?.length) report('warning', 'hints', 'Es de historia y no tiene pistas: quien se atasque no podrá seguir.');
    const { host } = puzzle;
    if (host !== undefined && !(isText(host?.character) && host.poses && (['thinking', 'pass', 'fail'] as const).every((pose) => isText(host.poses[pose])))) {
        report('error', 'host', 'Falta el personaje que acompaña o alguna de sus poses.');
    }
    return problems;
}

function checkPiece(piece: Piece, all: Piece[], report: (severity: Problem['severity'], message: string) => void): void {
    if (!piece || !Object.hasOwn(PIECES, piece.type)) return report('error', 'Pieza desconocida.');
    const cipher = all.find((other): other is PieceOf<'cipher'> => other?.type === 'cipher');

    switch (piece.type) {
        case 'text':
        case 'note':
            if (!isText(piece.text)) report('error', 'Falta el texto.');
            else if (!piece.text.trim()) report('warning', 'Está vacía.');
            break;
        case 'image':
            if (!isText(piece.src) || !piece.src) report('error', 'Falta elegir la imagen.');
            break;
        case 'table':
            if (!isTable(piece.rows)) report('error', 'Todas las filas deben tener las mismas casillas.');
            break;
        case 'cipher':
        case 'keytable': {
            if (!Object.hasOwn(CIPHERS, piece.method)) return report('error', 'Falta elegir el cifrado.');
            if (piece.type === 'cipher' && (!isText(piece.message) || !piece.message.trim())) return report('error', 'Falta el mensaje.');
            const problem = cipherProblem(piece, piece.type === 'cipher' ? piece.message : undefined);
            if (problem) report('error', problem);
            else if (piece.type === 'keytable' && !substitution(piece)) report('error', `${CIPHERS[piece.method].label} no cambia unas letras por otras: no tiene tabla.`);
            else if (piece.type === 'keytable' && cipher && (cipher.method !== piece.method || encrypt('ABCDE', cipher) !== encrypt('ABCDE', piece))) {
                report('warning', 'No usa el mismo cifrado que el mensaje.');
            }
            break;
        }
        case 'disk':
            if (cipher?.method !== 'caesar') report('warning', 'El disco solo ayuda con un mensaje en César.');
            break;
        case 'count':
        case 'notebook':
            if (!cipher) report('error', 'Necesita un mensaje cifrado.');
            else if (!substitution(cipher)) report('warning', 'Con ese cifrado no ayuda: no cambia una letra por otra.');
            break;
        default:
            customPieces.get((piece as Piece).type)?.check?.(piece, (message, severity = 'error') => report(severity, message));
    }
}

function checkAnswer(spec: AnswerSpec, report: (message: string, severity?: Problem['severity']) => void): void {
    const filled = (texts: unknown, minimum: number, what: string) => {
        if (!isTexts(texts) || texts.length < minimum) report(`Hacen falta al menos ${minimum} ${what}.`);
        else if (texts.some((text) => !text.trim())) report(`Hay ${what} sin rellenar.`);
        else return true;
        return false;
    };

    switch (spec.type) {
        case 'choice':
            if (!filled(spec.options, 2, 'opciones')) return;
            if (repeated(spec.options)) report('Hay dos opciones iguales.');
            if (!Array.isArray(spec.correct) || !spec.correct.length) report('Marca al menos una opción correcta.');
            else if (spec.correct.some((index) => !(index in spec.options))) report('La opción correcta no existe.');
            else if (spec.correct.length === spec.options.length) report('Todas las opciones son correctas.', 'warning');
            break;
        case 'text':
            if (!isTexts(spec.accept) || !spec.accept.some((text) => normalize(text))) report('Falta la respuesta correcta.');
            break;
        case 'number':
            if (!isText(spec.value) || !spec.value.trim()) report('Falta el número correcto.');
            else if (Number.isNaN(toNumber(spec.value))) report('El teclado solo escribe un número: cifras, una coma y el signo menos.');
            break;
        case 'letters': {
            const letters = isText(spec.word) ? [...plain(spec.word.trim())] : [];
            const other = letters.find((char) => !isLetter(char) && char !== ' ');
            if (!letters.length) report('Falta la palabra.');
            else if (other) report(`El teclado no tiene «${other}»: usa solo letras y espacios.`);
            else if (letters.length > 32) report('Es muy larga: como mucho 32 letras.');
            break;
        }
        case 'lock': {
            const symbols = wheelSymbols(spec);
            if (symbols.length < 2) return report('La rueda necesita al menos dos símbolos distintos.');
            if (!isText(spec.code) || !spec.code) return report('Falta la combinación.');
            const missing = [...spec.code].find((symbol) => !symbols.includes(symbol));
            if (missing) report(`La rueda no tiene «${missing}».`);
            if ([...spec.code].length > 8) report('Como mucho ocho ruedas.');
            if ([...spec.code].every((symbol) => symbol === symbols[0])) report('El candado empieza ya en la combinación correcta.');
            break;
        }
        case 'order':
            if (filled(spec.items, 2, 'elementos') && spec.items.every((item) => normalize(item) === normalize(spec.items[0]))) report('Todos los elementos son iguales.');
            break;
        case 'match': {
            const pairs = Array.isArray(spec.pairs) ? spec.pairs : [];
            if (!filled(pairs.flatMap(({ left, right }) => [left, right]), 4, 'elementos')) return;
            if (repeated(pairs.map(({ left }) => left))) report('Hay dos elementos iguales a la izquierda.');
            if (spec.extra !== undefined && !isTexts(spec.extra)) return report('Las opciones que sobran deben ser textos.');
            if (spec.extra?.some((text) => pairs.some(({ right }) => normalize(right) === normalize(text)))) report('Una opción que sobra es igual a una correcta.');
            if (spec.extra?.some((text) => !text.trim())) report('Hay una opción que sobra sin rellenar.', 'warning');
            break;
        }
        case 'grid':
            if (!isTable(spec.cells)) return report('Todas las filas deben tener las mismas casillas.');
            if (!spec.cells.flat().some(isBlank)) report('Marca al menos una casilla para el jugador.');
            else if (spec.cells.flat().some((cell) => isBlank(cell) && !cell.slice(1).trim())) report('Hay una casilla del jugador sin su solución.');
            break;
        case 'point':
            if (!isText(spec.src) || !spec.src) report('Falta elegir la imagen.');
            else if (!Array.isArray(spec.zones) || !spec.zones.length) report('Dibuja al menos una zona correcta sobre la imagen.');
            else if (spec.zones.some((zone) => ![zone.x, zone.y, zone.w, zone.h].every((n) => n >= 0 && n <= 1))) report('Una zona se sale de la imagen.');
            break;
        case 'item':
            if (!isText(spec.item) || !spec.item.trim()) report('Falta el objeto.');
            else if (!/^[\p{L}\d_]+$/u.test(spec.item)) report('El objeto se escribe sin espacios: llave_maestra.');
            for (const { item, text } of spec.replies ?? []) {
                if (!item || !isText(text) || !text.trim()) report('Hay una respuesta a otro objeto sin terminar.', 'warning');
                else if (item === spec.item) report('Hay una respuesta para el objeto correcto: no se leerá.', 'warning');
            }
            break;
        default:
            customAnswers.get((spec as AnswerSpec).type)?.check?.(spec, report);
    }
}
