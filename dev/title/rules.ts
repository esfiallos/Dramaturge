// dev/title/rules.ts — portadas del taller: orden, cambios y avisos. Puro: sin DOM ni red.

import type { TitleCondition, TitleVersion } from '../../src/core/titles.ts';
import type { Project } from '../project.ts';

type Known = Pick<Project, 'scenes' | 'flags' | 'images' | 'music' | 'actors'>;

/** Condición con ese cambio, o undefined si ya no pide nada. */
export function editCondition(when: TitleCondition | undefined, change: TitleCondition): TitleCondition | undefined {
    const { scene, flag } = { ...when, ...change };
    return scene || flag ? { ...(scene && { scene }), ...(flag && { flag }) } : undefined;
}

/** Cuándo sale, en palabras. */
export function whenLabel({ when }: Pick<TitleVersion, 'when'>): string {
    const parts = [
        when?.scene && `al llegar a ${when.scene}`,
        when?.flag && `con ${when.flag.key} = ${when.flag.value}`,
    ].filter(Boolean).join(' y ');
    return parts ? parts[0].toUpperCase() + parts.slice(1) : 'Siempre';
}

/** Condiciones que no se cumplirán nunca tal como están los guiones. */
export function conditionProblems(when: TitleCondition | undefined, known: Pick<Project, 'scenes' | 'flags'>): string[] {
    const problems: string[] = [];
    if (when?.scene && !known.scenes.includes(when.scene)) problems.push(`No existe la escena ${when.scene}.`);
    if (when?.flag && !known.flags.some(({ key, value }) => key === when.flag!.key && value === when.flag!.value)) {
        problems.push(`Ninguna escena pone ${when.flag.key} = ${when.flag.value}.`);
    }
    return problems;
}

/** Lo que impide que la portada salga, o que salga entera. */
export function titleProblems(titles: TitleVersion[], id: string, known: Known): string[] {
    const index = titles.findIndex((version) => version.id === id);
    const { when, image, music, sprite } = titles[index];
    const problems: string[] = [];

    const cover = titles.slice(index + 1).find((version) => !version.when);
    if (cover) problems.push(`No saldrá nunca: «${cover.name}» va después y sale siempre. Sube «${cover.name}» o ponle una condición.`);
    problems.push(...conditionProblems(when, known));
    if (image && !known.images.includes(image)) problems.push(`Falta la imagen ${image}: se verá el dibujo del motor.`);
    if (music && !known.music.includes(music)) problems.push(`Falta la música ${music}.`);
    if (sprite && !known.actors.find((actor) => actor.id === sprite.character)?.poses.includes(sprite.pose)) {
        problems.push(`No existe la pose ${sprite.character}:${sprite.pose}.`);
    }
    return problems;
}
