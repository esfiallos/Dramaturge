// dev/voices/lines.ts — qué línea lleva qué grabación. Funciones puras, con tests en tests/voices.test.ts.
//
// Una voz pertenece a un bloque de diálogo: `ana:feliz "Hola." [001]` suena con ANA_001.*.
// El número es de cada personaje y no se repite entre escenas.

import { valuesOf } from '../../src/core/lang/format.ts';
import { plainText } from '../../src/core/markup.ts';
import type { Statement } from '../../src/core/parser/Parser.ts';
import { setValues } from '../editor/editing.ts';
import type { Project } from '../project.ts';

type Known = Pick<Project, 'actors' | 'voicePrefixes' | 'voices' | 'voiceUses'>;

/** `none`: sin número. `pending`: numerada, falta grabarla. `ready`: hay audio. */
export type VoiceState = 'none' | 'pending' | 'ready';

export interface VoiceLine {
    /** Qué diálogo es, contando desde 0. Sobrevive a que el guion se mueva. */
    index: number;
    statement: Statement;
    actor: string;
    name: string;
    pose: string;
    text: string;
    vo?: string;
    state: VoiceState;
    /** Archivo del disco, con extensión. */
    file?: string;
}

const three = (count: number) => String(count).padStart(3, '0');
export const baseOf = (file: string) => file.replace(/\.\w+$/, '');

export function takeFor(actor: string, vo: string | undefined, { voicePrefixes, voices }: Pick<Known, 'voicePrefixes' | 'voices'>): string | undefined {
    if (!vo || !(actor in voicePrefixes)) return undefined;
    const base = `${voicePrefixes[actor]}${vo}`;
    return voices.find((file) => baseOf(file) === base);
}

/** El diálogo donde está el cursor o, si no hay, el último antes de él: ahí se pega una voz nueva. */
export function dialogueNear(statements: Statement[], pos: number): Statement | null {
    return statements.filter(({ instruction, from }) => instruction.type === 'DIALOGUE' && from <= pos).at(-1) ?? null;
}

/** Los diálogos de la escena, en orden. */
export function voiceLines(statements: Statement[], project: Known): VoiceLine[] {
    const lines: VoiceLine[] = [];
    for (const statement of statements) {
        const { instruction } = statement;
        if (instruction.type !== 'DIALOGUE') continue;
        const { actor, pose, text, vo } = instruction;
        const file = takeFor(actor, vo, project);
        lines.push({
            index: lines.length, statement, actor, pose, text: plainText(text), vo, file,
            name: project.actors.find(({ id }) => id === actor)?.name ?? actor,
            state: file ? 'ready' : vo ? 'pending' : 'none',
        });
    }
    return lines;
}

/** Primer número libre del personaje: ni en esta escena, ni en otra, ni ya grabado. */
export function nextVoice(actor: string, lines: Pick<VoiceLine, 'actor' | 'vo'>[], project: Known): string {
    const taken = new Set([...lines, ...project.voiceUses].filter((use) => use.actor === actor).map(({ vo }) => vo));
    let count = 1;
    while (taken.has(three(count)) || takeFor(actor, three(count), project)) count++;
    return three(count);
}

/** Da número a los diálogos que no tienen. Null si no falta ninguno. */
export function numberLines(source: string, statements: Statement[], project: Known): { text: string; count: number } | null {
    const lines = voiceLines(statements, project);
    const missing = lines.filter(({ vo, actor }) => !vo && actor in project.voicePrefixes);
    if (!missing.length) return null;
    for (const line of missing) line.vo = nextVoice(line.actor, lines, project);
    let text = source;
    // De abajo arriba: así las posiciones de las de arriba siguen valiendo.
    for (const { statement, vo } of [...missing].reverse()) {
        const { from, to, insert } = setValues(source, statement, { ...valuesOf(statement.instruction), vo });
        text = text.slice(0, from) + insert + text.slice(to);
    }
    return { text, count: missing.length };
}

export interface Match { file: File; line: VoiceLine }

/**
 * Reparte audios entre líneas: primero por nombre (`VAL_003.wav`), y los demás,
 * en orden de nombre, entre las que faltan por grabar.
 */
export function matchFiles(files: File[], lines: VoiceLine[], { voicePrefixes }: Pick<Known, 'voicePrefixes'>): { matches: Match[]; left: File[] } {
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    const matches: Match[] = [];
    const named = (file: File) => lines.find(({ actor, vo }) =>
        vo && baseOf(file.name).toLowerCase() === `${voicePrefixes[actor]}${vo}`.toLowerCase());
    for (const file of sorted) {
        const line = named(file);
        if (line && !matches.some((match) => match.line === line)) matches.push({ file, line });
    }
    const pending = lines.filter((line) => line.state !== 'ready' && !matches.some((match) => match.line === line));
    const left: File[] = [];
    for (const file of sorted) {
        if (matches.some((match) => match.file === file)) continue;
        const line = named(file) ? undefined : pending.shift();
        if (line) matches.push({ file, line });
        else left.push(file);
    }
    return { matches: matches.sort((a, b) => a.line.index - b.line.index), left };
}

export interface SpareTake { file: string; actor?: string; vo?: string }

/** Grabaciones que ninguna línea usa. `scene`: la abierta, que se mira en el borrador y no en el disco. */
export function spareTakes(lines: VoiceLine[], scene: string, project: Known): SpareTake[] {
    const used = new Set([...lines, ...project.voiceUses.filter((use) => use.scene !== scene)]
        .filter(({ vo }) => vo).map(({ actor, vo }) => `${project.voicePrefixes[actor]}${vo}`));
    // El prefijo más largo gana: VALE_001 no es de VAL.
    const owners = Object.entries(project.voicePrefixes).filter(([, prefix]) => prefix).sort((a, b) => b[1].length - a[1].length);
    return project.voices.filter((file) => !used.has(baseOf(file))).map((file) => {
        const [actor, prefix] = owners.find(([, candidate]) => file.startsWith(candidate)) ?? [];
        const vo = prefix && baseOf(file).slice(prefix.length);
        return vo && /^\w+$/.test(vo) ? { file, actor, vo } : { file };
    });
}

/** CSV para quien graba: una fila por línea, con el nombre que debe tener cada archivo. */
export function voiceSheet(lines: VoiceLine[], { voicePrefixes }: Pick<Known, 'voicePrefixes'>): string {
    const table = [['ARCHIVO', 'PERSONAJE', 'POSE', 'TEXTO', 'GRABADA', 'LÍNEA'], ...lines.map(({ actor, vo, name, pose, text, state, statement }) =>
        [vo ? `${voicePrefixes[actor] ?? ''}${vo}` : '', name, pose, text, state === 'ready' ? 'sí' : 'no', String(statement.line + 1)])];
    // El BOM hace que Excel lea bien las tildes.
    return `\uFEFF${table.map((cells) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')}`;
}
