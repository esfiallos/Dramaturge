// src/modules/puzzle/texts.ts — qué partes de un acertijo son texto para el jugador, respuestas incluidas.

import type { TextMap } from '../../core/texts.ts';
import { customAnswers, customPieces } from './plugins.ts';
import type { AnswerSpec, Piece, PuzzleFile } from './types.ts';

function mapPiece(piece: Piece, map: TextMap): Piece {
    switch (piece.type) {
        case 'text':   return { ...piece, text: map(piece.text) };
        case 'note':   return { ...piece, ...(piece.title && { title: map(piece.title) }), text: map(piece.text) };
        case 'image':  return piece.alt ? { ...piece, alt: map(piece.alt) } : piece;
        case 'table':  return { ...piece, rows: piece.rows.map((row) => row.map(map)) };
        // Se cifra la traducción: el jugador descubre el mensaje en su idioma.
        case 'cipher': return { ...piece, message: map(piece.message) };
        default:       return customPieces.get(piece.type)?.texts?.(piece, map) ?? piece;
    }
}

function mapAnswer(answer: AnswerSpec, map: TextMap): AnswerSpec {
    switch (answer.type) {
        case 'choice':  return { ...answer, options: answer.options.map(map) };
        case 'text':    return { ...answer, accept: [...new Set([...answer.accept.map(map), ...answer.accept])] };
        case 'number':  return answer.unit ? { ...answer, unit: map(answer.unit) } : answer;
        case 'letters': return { ...answer, word: map(answer.word) };
        case 'order':   return { ...answer, items: answer.items.map(map) };
        case 'match':   return {
            ...answer, pairs: answer.pairs.map(({ left, right }) => ({ left: map(left), right: map(right) })),
            ...(answer.extra && { extra: answer.extra.map(map) }),
        };
        case 'grid':    return { ...answer, cells: answer.cells.map((row) => row.map(map)) };
        case 'item':    return { ...answer, ...(answer.replies && { replies: answer.replies.map((reply) => ({ ...reply, text: map(reply.text) })) }) };
        default:        return customAnswers.get(answer.type)?.texts?.(answer, map) ?? answer;
    }
}

/** Copia del acertijo con cada texto cambiado por el que devuelva `map`. Los vacíos no se le pasan. */
export function mapPuzzle<T extends PuzzleFile>(puzzle: T, map: TextMap): T {
    const some: TextMap = (text) => (text.trim() ? map(text) : text);
    return {
        ...puzzle,
        title: some(puzzle.title ?? ''),
        text: some(puzzle.text ?? ''),
        pieces: puzzle.pieces.map((piece) => mapPiece(piece, some)),
        answer: mapAnswer(puzzle.answer, some),
        ...(puzzle.hints && { hints: puzzle.hints.map(some) }),
        ...(puzzle.explanation && { explanation: some(puzzle.explanation) }),
    };
}
