// dev/puzzles/file.ts — del acertijo que se edita al texto que se guarda, y lo que hay que revisar.

import type { AnswerSpec, PuzzleFile } from '../../src/modules/puzzle/types.ts';
import { imagesOf, type Problem, validatePuzzle } from '../../src/modules/puzzle/validate.ts';
import type { Project } from '../project.ts';

/** Sin campos vacíos y siempre en el mismo orden, para que los cambios se lean bien en git. */
export function serialize({ title, text, required, pieces, answer, hints, score, failCost, minScore, hintCost, hintCoins, attempts, explanation, host }: PuzzleFile): string {
    const spec = answer.type === 'match' && answer.extra
        ? { ...answer, extra: answer.extra.filter((item) => item.trim()) }
        : answer.type === 'text' ? { ...answer, accept: answer.accept.filter((item, i) => item.trim() || i === 0) } : answer.type === 'item' ? { ...answer, replies: answer.replies?.length ? answer.replies : undefined } : answer;
    const file: PuzzleFile = {
        title: title ?? '', text: text ?? '', required: required || undefined, pieces, answer: spec as AnswerSpec,
        hints: hints?.length ? hints : undefined, score, failCost, minScore, hintCost: hints?.length ? hintCost : undefined, hintCoins: hints?.length && hintCoins ? hintCoins : undefined, attempts,
        explanation: explanation?.trim() ? explanation : undefined, host,
    };
    return `${JSON.stringify(file, null, 2)}\n`;
}

/** Lo que puede fallar en el juego, más lo que nombra y no existe en el proyecto. */
export function review(puzzle: PuzzleFile, project: Project): Problem[] {
    const problems = validatePuzzle(puzzle);
    const missing = (at: string, message: string) => { problems.push({ severity: 'error', at, message }); };
    for (const src of new Set(imagesOf(puzzle))) {
        if (project.images.includes(src)) continue;
        const piece = puzzle.pieces.findIndex((candidate) => 'src' in candidate && candidate.src === src);
        missing(piece < 0 ? 'answer' : `pieces.${piece}`, `La imagen ${src} no existe.`);
    }
    const { host } = puzzle;
    const actor = host && project.actors.find(({ id }) => id === host.character);
    if (host && !actor) missing('host', `El personaje ${host.character} no existe.`);
    else if (actor) {
        for (const pose of new Set(Object.values(host.poses))) if (!actor.poses.includes(pose)) missing('host', `${actor.name} no tiene la pose «${pose}».`);
    }
    const { answer } = puzzle;
    if (answer.type === 'item') {
        for (const id of new Set([answer.item, ...(answer.replies ?? []).map(({ item }) => item)])) {
            if (id && !project.items.some((item) => item.id === id)) problems.push({ severity: 'warning', at: 'answer', message: `El objeto ${id} no está en «Objetos»: se verá sin imagen ni descripción.` });
        }
    }
    return problems;
}
