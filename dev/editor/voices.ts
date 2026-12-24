// dev/editor/voices.ts — tabla de líneas para grabar voces.

import type { Statement } from '../../src/core/parser/Parser.ts';
import type { Project } from '../project.ts';

const three = (count: number) => String(count).padStart(3, '0');

/**
 * CSV con una fila por línea hablada. Las que aún no tienen voz reciben el
 * siguiente número libre del personaje, para ponerlo después en su ficha.
 */
export function voiceSheet(statements: Statement[], { actors, voicePrefixes }: Pick<Project, 'actors' | 'voicePrefixes'>): string | null {
    const rows: string[][] = [];
    const taken = new Set(statements.flatMap(({ instruction }) =>
        (instruction.type === 'DIALOGUE' && instruction.vo ? [`${instruction.actor}/${instruction.vo}`] : [])));
    const counters: Record<string, number> = {};

    for (const { instruction, line } of statements) {
        if (instruction.type === 'NARRATE') {
            rows.push(['', '(Narrador)', instruction.text, '', '', String(line + 1)]);
        } else if (instruction.type === 'DIALOGUE') {
            const { actor, pose, text } = instruction;
            let voice = instruction.vo;
            while (!voice) {
                counters[actor] = (counters[actor] ?? 0) + 1;
                const candidate = three(counters[actor]);
                if (!taken.has(`${actor}/${candidate}`)) voice = candidate;
            }
            const name = actors.find(({ id }) => id === actor)?.name ?? actor;
            rows.push([voice, name, text, `${voicePrefixes[actor] ?? ''}${voice}.mp3`, pose, String(line + 1)]);
        }
    }
    if (rows.length === 0) return null;
    const table = [['VOZ', 'PERSONAJE', 'TEXTO', 'ARCHIVO', 'POSE', 'LÍNEA'], ...rows];
    // El BOM hace que Excel lea bien las tildes.
    return `\uFEFF${table.map((cells) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')}`;
}
