// dev/branches/map.ts — cómo se ramifica la historia: sale entero de los guiones. Puro: sin DOM ni red.

import { plainText } from '../../src/core/markup.ts';
import type { StoryMoment } from '../../src/core/story.ts';
import type { TitleCondition, TitleVersion } from '../../src/core/titles.ts';
import { type Condition, KParser } from '../../src/core/parser/Parser.ts';

export interface Sources {
    /** Primera escena de la novela. */
    start: string;
    scenes: { scene: string; text: string }[];
    /** Acertijos, con su archivo tal cual: para saber qué objetos piden. */
    puzzles: { id: string; text: string }[];
    titles: Pick<TitleVersion, 'name' | 'when'>[];
    moments: Pick<StoryMoment, 'title' | 'when'>[];
}

/** Un sitio al que ir: una línea de un guion o una página del taller. */
export interface Ref { label: string; href: string }

/** Lo que cambia por ir por un camino. `fact`: ID del dato. */
export interface Change { fact: string; text: string; line: number }

/** Una opción de una elección, o cada lado de una condición. */
export interface Path {
    label: string;
    line: number;
    /** Lo que hace falta para que se ofrezca. */
    condition: string | null;
    changes: Change[];
    goesTo: string[];
}

export interface Decision {
    kind: 'choice' | 'if' | 'puzzle';
    title: string;
    line: number;
    paths: Path[];
    /** Dato que mira, o que deja un acertijo. */
    fact: string | null;
}

export interface Exit { to: string; label: string; line: number }

export interface SceneNode {
    scene: string;
    /** La nombra un `goto`, pero no hay archivo. */
    missing: boolean;
    exits: Exit[];
    decisions: Decision[];
    warnings: Warning[];
}

export interface Warning { scene: string; line: number; text: string }

/** Algo que la historia recuerda: una marca, un objeto o el puntaje. */
export interface Fact {
    id: string;
    kind: 'flag' | 'item' | 'score';
    name: string;
    /** Valores que puede tomar una marca. */
    values: string[];
    sets: Ref[];
    uses: Ref[];
}

export interface StoryMap {
    nodes: Map<string, SceneNode>;
    /** Escenas a las que se llega desde el principio, por distancia. */
    main: string[][];
    /** Las demás, cada grupo con su propia distancia. */
    loose: string[][];
    facts: Fact[];
    warnings: Warning[];
}

export const editorLink = (scene: string, line = 1) => `/dev/editor.html?escena=${encodeURIComponent(scene)}&linea=${line}`;

const SYMBOLS = { '==': '=', '!=': '≠', '>': '>', '<': '<', '>=': '≥', '<=': '≤' } as const;
/** Las cuenta el motor al resolver acertijos. */
const COUNTERS = ['puzzles_solved', 'puzzles_failed'];
const RESULT = /^(\w+)_result$/;

/** El valor como lo guarda la partida: `1.0` es `1`. */
const stored = (value: string) => (Number.isNaN(Number(value)) ? value : String(Number(value)));

const factOf = (condition: Condition) => (condition.type === 'IF_FLAG' ? `flag:${condition.key}`
    : condition.type === 'IF_INVENTORY' ? `item:${condition.item}` : 'score');

export function conditionText(condition: Condition): string {
    if (condition.type === 'IF_INVENTORY') return `lleva ${condition.item}`;
    if (condition.type === 'IF_SCORE') return `puntaje ${SYMBOLS[condition.op]} ${condition.value}`;
    const { key, op, value } = condition;
    const puzzle = RESULT.exec(key)?.[1];
    if (puzzle && (op === '==' || op === '!=') && (value === 'true' || value === 'false')) {
        return `${(value === 'true') === (op === '==') ? 'acierta' : 'falla'} ${puzzle}`;
    }
    return `${key} ${SYMBOLS[op]} ${value}`;
}

/** Por qué no se cumplirá nunca, o null si puede cumplirse. */
function impossible(condition: Condition, facts: Map<string, Fact>): string | null {
    const fact = facts.get(factOf(condition))!;
    if (condition.type === 'IF_INVENTORY') return fact.sets.length ? null : `Nunca se cumple: ninguna escena da ${condition.item}.`;
    if (condition.type === 'IF_SCORE') {
        return fact.sets.length || holds(0, condition.op, Number(condition.value)) ? null : 'Nunca se cumple: ninguna escena tiene acertijos que den puntos.';
    }
    const { key, op, value } = condition;
    if (op === '!=' || COUNTERS.includes(key)) return null;
    if (op === '==') {
        if (fact.values.includes(stored(value))) return null;
    } else if ([0, ...fact.values.map(Number)].some((number) => holds(number, op, Number(value)))) return null;
    return fact.values.length ? `Nunca se cumple: ${key} solo vale ${fact.values.join(' o ')}.` : `Nunca se cumple: ninguna escena pone ${key}.`;
}

function holds(left: number, op: string, right: number): boolean {
    switch (op) {
        case '>':  return left > right;
        case '<':  return left < right;
        case '>=': return left >= right;
        case '<=': return left <= right;
        case '==': return left === right;
        default:   return left !== right;
    }
}

export function buildMap({ start, scenes, puzzles, titles, moments }: Sources): StoryMap {
    const parser = new KParser();
    const nodes = new Map<string, SceneNode>();
    const facts = new Map<string, Fact>();
    const checks: { scene: string; line: number; condition: Condition }[] = [];
    const firstSet = new Map<string, { scene: string; line: number }>();

    const fact = (id: string): Fact => {
        let found = facts.get(id);
        if (!found) {
            const [kind, name = 'Puntaje'] = id.split(':') as [Fact['kind'], string?];
            facts.set(id, found = { id, kind, name, values: [], sets: [], uses: [] });
        }
        return found;
    };

    for (const { scene, text } of scenes) {
        const node: SceneNode = { scene, missing: false, exits: [], decisions: [], warnings: [] };
        nodes.set(scene, node);
        const ref = (line: number): Ref => ({ label: `${scene}, línea ${line}`, href: editorLink(scene, line) });
        const look = (condition: Condition, line: number) => {
            fact(factOf(condition)).uses.push(ref(line));
            checks.push({ scene, line, condition });
        };
        const record = (id: string, line: number, value?: string) => {
            const target = fact(id);
            target.sets.push(ref(line));
            if (value !== undefined && !target.values.includes(value)) target.values.push(value);
            if (!firstSet.has(id)) firstSet.set(id, { scene, line });
        };

        /** Bloques abiertos: por qué camino va cada uno y cómo se dice. */
        const open: { decision: Decision | null; path: Path | null; label: string; otherwise: string }[] = [];
        const enter = (path: Path) => { open.at(-1)!.path = path; open.at(-1)!.decision?.paths.push(path); };
        const change = (id: string, line: number, words: string) => {
            for (const { path } of open) path?.changes.push({ fact: id, text: words, line });
        };

        for (const { instruction, line: index } of parser.outline(text.replace(/\r\n/g, '\n'))) {
            const line = index + 1;
            const block = open.at(-1);
            switch (instruction.type) {
                case 'IF_FLAG': case 'IF_SCORE': case 'IF_INVENTORY': {
                    const words = conditionText(instruction);
                    look(instruction, line);
                    const decision: Decision = { kind: 'if', title: `Si ${words}`, line, paths: [], fact: factOf(instruction) };
                    node.decisions.push(decision);
                    open.push({ decision, path: null, label: `Si ${words}`, otherwise: `Si no: ${words}` });
                    enter({ label: 'Se cumple', line, condition: null, changes: [], goesTo: [] });
                    break;
                }
                case 'ELSE':
                    if (!block) break;
                    block.label = block.otherwise;
                    enter({ label: 'Si no', line, condition: null, changes: [], goesTo: [] });
                    break;
                case 'CHOICE': {
                    const decision: Decision = { kind: 'choice', title: 'El jugador elige', line, paths: [], fact: null };
                    node.decisions.push(decision);
                    open.push({ decision, path: null, label: '', otherwise: '' });
                    break;
                }
                case 'OPTION': {
                    if (block?.decision?.kind !== 'choice') break;
                    const { condition } = instruction;
                    if (condition) look(condition, line);
                    const words = plainText(instruction.text);
                    block.label = `Si elige «${words}»`;
                    enter({ label: words, line, condition: condition ? conditionText(condition) : null, changes: [], goesTo: [] });
                    break;
                }
                case 'PARALLEL': open.push({ decision: null, path: null, label: '', otherwise: '' }); break;
                case 'ENDIF': case 'ENDCHOICE': case 'END': open.pop(); break;
                case 'SET_FLAG':
                    record(`flag:${instruction.key}`, line, stored(instruction.value));
                    change(`flag:${instruction.key}`, line, `${instruction.key} = ${stored(instruction.value)}`);
                    break;
                case 'INVENTORY_ADD':
                    record(`item:${instruction.item}`, line);
                    change(`item:${instruction.item}`, line, `consigue ${instruction.item}`);
                    break;
                case 'INVENTORY_REMOVE':
                    change(`item:${instruction.item}`, line, `pierde ${instruction.item}`);
                    fact(`item:${instruction.item}`);
                    break;
                case 'PUZZLE': {
                    const { puzzleId } = instruction;
                    const id = `flag:${puzzleId}_result`;
                    for (const value of ['true', 'false']) if (!fact(id).values.includes(value)) fact(id).values.push(value);
                    fact(id).sets.push(ref(line));
                    fact('score').sets.push(ref(line));
                    node.decisions.push({ kind: 'puzzle', title: `Acertijo ${puzzleId}`, line, paths: [], fact: id });
                    break;
                }
                case 'GOTO':
                    node.exits.push({ to: instruction.target, line, label: open.map(({ label }) => label).filter(Boolean).join(' · ') || 'Sigue' });
                    for (const { path } of open) if (path && !path.goesTo.includes(instruction.target)) path.goesTo.push(instruction.target);
                    break;
            }
        }
    }

    // Fuera de los guiones también se miran datos.
    const watch = (when: TitleCondition | undefined, label: string, href: string) => {
        if (when?.flag) fact(`flag:${when.flag.key}`).uses.push({ label, href });
    };
    for (const { name, when } of titles) watch(when, `Portada «${name}»`, '/dev/title.html');
    for (const { title, when } of moments) watch(when, `Momento «${title}»`, '/dev/story.html');
    for (const { id, text } of puzzles) {
        for (const item of facts.values()) {
            if (item.kind === 'item' && text.includes(`"${item.name}"`)) item.uses.push({ label: `Acertijo ${id}`, href: '/dev/puzzles.html' });
        }
    }

    const warn = (scene: string, line: number, text: string) => nodes.get(scene)!.warnings.push({ scene, line, text });
    for (const { scene, line, condition } of checks) {
        const why = impossible(condition, facts);
        if (why) warn(scene, line, why);
    }
    for (const { id, kind, name, uses } of facts.values()) {
        const set = firstSet.get(id);
        if (set && !uses.length) warn(set.scene, set.line, kind === 'item' ? `Nadie usa ${name}: se consigue, pero nada lo pide.` : `Nadie usa ${name}: se recuerda, pero no cambia nada.`);
    }
    for (const node of [...nodes.values()]) {
        for (const { to, line } of node.exits) {
            if (nodes.has(to) && !nodes.get(to)!.missing) continue;
            warn(node.scene, line, `Va a ${to}, que no existe.`);
            nodes.set(to, { scene: to, missing: true, exits: [], decisions: [], warnings: [] });
        }
    }

    const { main, loose, roots } = arrange(nodes, start);
    for (const scene of roots) warn(scene, 1, 'No se llega desde el principio. Si es un ensayo, es normal.');
    for (const node of nodes.values()) node.warnings.sort((a, b) => a.line - b.line);
    return { nodes, main, loose, facts: [...facts.values()], warnings: [...nodes.values()].flatMap(({ warnings }) => warnings) };
}

/** Reparte las escenas en columnas según los saltos que hacen falta para llegar. */
function arrange(nodes: Map<string, SceneNode>, start: string) {
    const visited = new Set<string>();
    const spread = (from: string, columns: string[][]) => {
        let current = [from];
        visited.add(from);
        for (let column = 0; current.length; column++) {
            (columns[column] ??= []).push(...current);
            const next = [...new Set(current.flatMap((scene) => nodes.get(scene)!.exits.map(({ to }) => to)))].filter((to) => !visited.has(to));
            next.forEach((scene) => visited.add(scene));
            current = next;
        }
        return columns;
    };
    const main = nodes.has(start) ? spread(start, []) : [];

    const rest = [...nodes.keys()].filter((scene) => !visited.has(scene));
    const reached = new Set(rest.flatMap((scene) => nodes.get(scene)!.exits.filter(({ to }) => to !== scene).map(({ to }) => to)));
    const loose: string[][] = [];
    const roots: string[] = [];
    // Primero las que no tienen quien las llame; lo que quede son círculos: se entra por cualquiera.
    for (const scene of [...rest.filter((name) => !reached.has(name)), ...rest]) {
        if (visited.has(scene)) continue;
        roots.push(scene);
        spread(scene, loose);
    }
    return { main, loose, roots };
}
