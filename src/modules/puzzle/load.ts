// src/modules/puzzle/load.ts — lee un acertijo de `public/puzzles/`.

import type { PuzzleData, PuzzleFile } from './types.ts';
import { validatePuzzle } from './validate.ts';

/** Letras sin tilde, números y `_`: lo que admite el guion. */
export const PUZZLE_ID = /^\w+$/;

/** Falla con un mensaje claro si no existe o no se puede jugar. */
export async function loadPuzzle(id: string): Promise<PuzzleData> {
    const response = await fetch(`${import.meta.env.BASE_URL}puzzles/${encodeURIComponent(id)}.json`);
    if (!response.ok) throw new Error(`El acertijo "${id}" no existe en public/puzzles/.`);
    const file: PuzzleFile = await response.json();
    const errors = validatePuzzle(file).filter(({ severity }) => severity === 'error');
    if (errors.length) throw new Error(`El acertijo "${id}" no se puede jugar: ${errors.map(({ message }) => message).join(' ')}`);
    return { ...file, id };
}
