// dev/story/rules.ts — tapiz del taller: qué impide que un momento se teja o se vea bien. Puro: sin DOM ni red.

import type { StoryMoment } from '../../src/core/story.ts';
import type { Project } from '../project.ts';
import { conditionProblems } from '../title/rules.ts';

export function momentProblems({ image, text, when }: StoryMoment, known: Pick<Project, 'scenes' | 'flags' | 'images'>): string[] {
    const problems = conditionProblems(when, known);
    if (!image) problems.push('Sin imagen: se verá el emblema.');
    else if (!known.images.includes(image)) problems.push(`Falta la imagen ${image}: se verá el emblema.`);
    if (!text) problems.push('Sin texto: al abrirlo solo se leerá el título.');
    return problems;
}
