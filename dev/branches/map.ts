// dev/branches/map.ts — cómo se ramifica la historia: sale entero de los guiones. Puro: sin DOM ni red.

import { leavesOf, testText, type Rule } from '../../src/core/conditions.ts';
import type { Condition, Test, TestLeaf } from '../../src/core/parser/Instruction.ts';
import type { EndingData } from '../../src/core/endings.ts';
import { plainText } from '../../src/core/markup.ts';
import type { StoryMoment } from '../../src/core/story.ts';
import type { TitleCondition, TitleVersion } from '../../src/core/titles.ts';
import { KParser } from '../../src/core/parser/Parser.ts';

export interface Sources {
    /** Primera escena de la novela. */
    start: string;
    scenes: { scene: string; text: string }[];
    /** Acertijos, con su archivo tal cual: para saber qué objetos piden. */
    puzzles: { id: string; text: string }[];
    titles: Pick<TitleVersion, 'name' | 'when'>[];
    moments: Pick<StoryMoment, 'title' | 'when'>[];
    /** Finales, en el orden en que se miran. */
    endings: EndingData[];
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
    /** Actos que empiezan aquí. */
    acts: string[];
    /** Finales que cuenta esta escena. */
    endings: string[];
    decisions: Decision[];
    warnings: Warning[];
}

/** `href`: si no se arregla en un guion. Entonces `scene` solo dice de qué es el aviso. */
export interface Warning { scene: string; line: number; text: string; href?: string }

/** Algo que la historia recuerda: una marca, un objeto o el puntaje. */
export interface Fact {
    id: string;
    kind: 'flag' | 'item' | 'score';
    name: string;
    /** Valores que puede tomar una marca. Vacío si puede valer cualquier cosa. */
    values: string[];
    /** Se le suma o la escribe el jugador: no se sabe cuánto valdrá. */
    open?: boolean;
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
    /** Los de las escenas y los de los finales. */
    warnings: Warning[];
    /** Lo que impide que cada final salga, o que salga bien. */
    endingProblems: Map<string, string[]>;
    /** Puntos que hay entre todos los acertijos que usa la historia. */
    points: number;
}

const ENDINGS_PAGE = '/dev/endings.html';
export const editorLink = (scene: string, line = 1) => `/dev/editor.html?escena=${encodeURIComponent(scene)}&linea=${line}`;

const SYMBOLS = { '==': '=', '!=': '≠', '>': '>', '<': '<', '>=': '≥', '<=': '≤' } as const;
/** Las cuenta el motor al resolver acertijos. */
export const COUNTERS = ['puzzles_solved', 'puzzles_failed'];
const RESULT = /^(\w+)_result$/;

/** El valor como lo guarda la partida: `1.0` es `1`. */
const stored = (value: string) => (Number.isNaN(Number(value)) ? value : String(Number(value)));

export const factOf = (condition: Rule) => (condition.type === 'IF_FLAG' ? `flag:${condition.key}`
    : condition.type === 'IF_INVENTORY' ? `item:${condition.item}` : 'score');

export function conditionText(condition: Rule): string {
    if (condition.type === 'IF_INVENTORY') return `lleva ${condition.item}`;
    if (condition.type === 'IF_SCORE') return `puntaje ${SYMBOLS[condition.op]} ${condition.value}`;
    const { key, op, value } = condition;
    const puzzle = RESULT.exec(key)?.[1];
    if (puzzle && (op === '==' || op === '!=') && (value === 'true' || value === 'false')) {
        return `${(value === 'true') === (op === '==') ? 'acierta' : 'falla'} ${puzzle}`;
    }
    return `${key} ${SYMBOLS[op]} ${value}`;
}

const leafText = (leaf: TestLeaf): string => (leaf.type === 'FLAG_ON' ? conditionText({ type: 'IF_FLAG', key: leaf.key, op: '==', value: 'true' }).replace(/ = true$/, '')
    : leaf.type === 'IF_COINS' ? `monedas ${SYMBOLS[leaf.op]} ${leaf.value}` : conditionText(leaf));
/** La de un guion, que puede tener varias piezas. */
const wordsOf = (condition: Condition | Test | string): string => (typeof condition === 'string' ? condition
    : condition.type === 'IF_TEST' ? (condition.test ? testText(condition.test, leafText) : condition.when) : testText(condition, leafText));
/** Datos que mira. Las monedas no son un dato del mapa. */
const rulesOf = (test: Test | null): Rule[] => (test ? leavesOf(test) : []).flatMap((leaf): Rule[] => (leaf.type === 'IF_COINS' ? []
    : leaf.type === 'FLAG_ON' ? [{ type: 'IF_FLAG', key: leaf.key, op: '!=', value: 'false' }] : [leaf]));
/** Las piezas que tienen que cumplirse todas: solo de ellas se sabe si la condición es imposible. */
const requiredOf = (test: Test | null): Rule[] => (test?.type === 'AND' ? test.tests.flatMap(requiredOf)
    : !test || test.type === 'OR' || test.type === 'NOT' ? [] : rulesOf(test));
const testOf = (condition: Condition): Test | null => (condition.type === 'IF_TEST' ? condition.test : condition);

/** Por qué no se cumplirá nunca, o null si puede cumplirse. */
function impossible(condition: Rule, facts: Map<string, Fact>): string | null {
    const fact = facts.get(factOf(condition))!;
    if (condition.type === 'IF_INVENTORY') return fact.sets.length ? null : `Nunca se cumple: ninguna escena da ${condition.item}.`;
    if (condition.type === 'IF_SCORE') {
        return fact.sets.length || holds(0, condition.op, Number(condition.value)) ? null : 'Nunca se cumple: ninguna escena tiene acertijos que den puntos.';
    }
    const { key, op, value } = condition;
    if (op === '!=' || fact.open || COUNTERS.includes(key)) return null;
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

export function buildMap({ start, scenes, puzzles, titles, moments, endings }: Sources): StoryMap {
    const parser = new KParser();
    const nodes = new Map<string, SceneNode>();
    const facts = new Map<string, Fact>();
    const checks: { scene: string; line: number; condition: Rule }[] = [];
    const firstSet = new Map<string, { scene: string; line: number }>();
    const broken: Omit<Warning, 'href'>[] = [];
    const used = new Set<string>();
    /** Finales que alguna escena pide por su nombre, y si alguna deja que lo decidan las reglas. */
    const forced = new Set<string>();
    let decided = false;
    /** Acertijos con pistas de pago, y dónde salen. */
    const paid = new Set(puzzles.filter(({ text }) => {
        try { return JSON.parse(text).hintCoins > 0; } catch { return false; }
    }).map(({ id }) => id));
    const required = new Set(puzzles.filter(({ text }) => {
        try { return JSON.parse(text).required === true; } catch { return false; }
    }).map(({ id }) => id));
    const payers: { scene: string; line: number; puzzleId: string }[] = [];
    let givesCoins = false;

    const fact = (id: string): Fact => {
        let found = facts.get(id);
        if (!found) {
            const [kind, name = 'Puntaje'] = id.split(':') as [Fact['kind'], string?];
            facts.set(id, found = { id, kind, name, values: [], sets: [], uses: [] });
        }
        return found;
    };

    for (const { scene, text } of scenes) {
        const node: SceneNode = { scene, missing: false, exits: [], acts: [], endings: endings.filter((ending) => ending.scene === scene).map(({ name }) => name), decisions: [], warnings: [] };
        nodes.set(scene, node);
        const ref = (line: number): Ref => ({ label: `${scene}, línea ${line}`, href: editorLink(scene, line) });
        const look = (test: Test | null, line: number) => {
            for (const id of new Set(rulesOf(test).map(factOf))) fact(id).uses.push(ref(line));
            for (const condition of requiredOf(test)) checks.push({ scene, line, condition });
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

        const leave = (to: string, line: number, why: string) => {
            node.exits.push({ to, line, label: [...open.map(({ label }) => label), why].filter(Boolean).join(' · ') || 'Sigue' });
            for (const { path } of open) if (path && !path.goesTo.includes(to)) path.goesTo.push(to);
        };

        for (const { instruction, line: index } of parser.outline(text.replace(/\r\n/g, '\n'))) {
            const line = index + 1;
            const block = open.at(-1);
            switch (instruction.type) {
                case 'IF_FLAG': case 'IF_SCORE': case 'IF_INVENTORY': case 'IF_TEST': {
                    const words = wordsOf(instruction);
                    const [first] = rulesOf(testOf(instruction));
                    look(testOf(instruction), line);
                    const decision: Decision = { kind: 'if', title: `Si ${words}`, line, paths: [], fact: first ? factOf(first) : null };
                    node.decisions.push(decision);
                    open.push({ decision, path: null, label: `Si ${words}`, otherwise: `Si no: ${words}` });
                    enter({ label: 'Se cumple', line, condition: null, changes: [], goesTo: [] });
                    break;
                }
                case 'ELIF': {
                    if (block?.decision?.kind !== 'if') break;
                    const words = instruction.test ? wordsOf(instruction.test) : instruction.when;
                    look(instruction.test, line);
                    block.label = `Si ${words}`;
                    enter({ label: `Si no, pero ${words}`, line, condition: null, changes: [], goesTo: [] });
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
                    if (condition) look(testOf(condition), line);
                    const words = plainText(instruction.text);
                    block.label = `Si elige «${words}»`;
                    enter({ label: words, line, condition: condition ? wordsOf(condition) : null, changes: [], goesTo: [] });
                    break;
                }
                case 'PARALLEL': open.push({ decision: null, path: null, label: '', otherwise: '' }); break;
                case 'ENDIF': case 'ENDCHOICE': case 'END': open.pop(); break;
                case 'SET_FLAG':
                    record(`flag:${instruction.key}`, line, stored(instruction.value));
                    change(`flag:${instruction.key}`, line, `${instruction.key} = ${stored(instruction.value)}`);
                    break;
                case 'ADD_VALUE': {
                    const { key, counter, op, amount } = instruction;
                    if (counter === 'coins') { givesCoins ||= op === '+='; break; }
                    const id = key ? `flag:${key}` : 'score';
                    record(id, line);
                    fact(id).open = true;
                    change(id, line, `${key ?? 'puntaje'} ${op === '+=' ? '+' : '−'}${amount}`);
                    break;
                }
                case 'INPUT':
                    record(`flag:${instruction.key}`, line);
                    fact(`flag:${instruction.key}`).open = true;
                    change(`flag:${instruction.key}`, line, `el jugador escribe ${instruction.key}`);
                    break;
                case 'INVENTORY_ADD':
                    record(`item:${instruction.item}`, line);
                    change(`item:${instruction.item}`, line, `consigue ${instruction.item}`);
                    break;
                case 'INVENTORY_REMOVE':
                    change(`item:${instruction.item}`, line, `pierde ${instruction.item}`);
                    fact(`item:${instruction.item}`);
                    break;
                case 'COINS': givesCoins = true; break;
                case 'PUZZLE': {
                    const { puzzleId } = instruction;
                    if (paid.has(puzzleId)) payers.push({ scene, line, puzzleId });
                    used.add(puzzleId);
                    const id = `flag:${puzzleId}_result`;
                    for (const value of required.has(puzzleId) ? ['true'] : ['true', 'false']) if (!fact(id).values.includes(value)) fact(id).values.push(value);
                    fact(id).sets.push(ref(line));
                    fact('score').sets.push(ref(line));
                    node.decisions.push({ kind: 'puzzle', title: `Acertijo ${puzzleId}`, line, paths: [], fact: id });
                    break;
                }
                case 'ACT': node.acts.push(instruction.title); break;
                case 'GOTO': leave(instruction.target, line, ''); break;
                case 'ENDING': {
                    const { id } = instruction;
                    if (id) forced.add(id);
                    else decided = true;
                    const possible = id ? endings.filter((ending) => ending.id === id) : endings;
                    if (!possible.length) broken.push({ scene, line, text: id ? `No existe el final ${id}.` : 'Todavía no hay finales: créalos en «Finales».' });
                    for (const ending of possible) if (ending.scene) leave(ending.scene, line, `Final «${ending.name}»`);
                    break;
                }
            }
        }
    }

    for (const item of facts.values()) if (item.open) item.values = [];

    // Fuera de los guiones también se miran datos.
    const watch = (when: TitleCondition | undefined, label: string, href: string) => {
        if (when?.flag) fact(`flag:${when.flag.key}`).uses.push({ label, href });
    };
    for (const { name, when } of titles) watch(when, `Portada «${name}»`, '/dev/title.html');
    for (const { title, when } of moments) watch(when, `Momento «${title}»`, '/dev/story.html');
    for (const { name, when = [] } of endings) {
        for (const rule of when) fact(factOf(rule)).uses.push({ label: `Final «${name}»`, href: ENDINGS_PAGE });
    }
    for (const { id, text } of puzzles) {
        for (const item of facts.values()) {
            if (item.kind === 'item' && text.includes(`"${item.name}"`)) item.uses.push({ label: `Acertijo ${id}`, href: '/dev/puzzles.html' });
        }
    }

    const warn = (scene: string, line: number, text: string) => nodes.get(scene)!.warnings.push({ scene, line, text });
    for (const { scene, line, text } of broken) warn(scene, line, text);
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
            nodes.set(to, { scene: to, missing: true, exits: [], acts: [], endings: [], decisions: [], warnings: [] });
        }
    }

    const { main, loose, roots } = arrange(nodes, start);
    for (const scene of roots) warn(scene, 1, 'No se llega desde el principio. Si es un ensayo, es normal.');
    if (!givesCoins) for (const { scene, line, puzzleId } of payers) warn(scene, line, `Las pistas de ${puzzleId} cuestan monedas, pero ninguna escena las da: añade «Dar monedas».`);
    for (const node of nodes.values()) node.warnings.sort((a, b) => a.line - b.line);

    const endingProblems = new Map(endings.map((ending, index) => {
        const { id, scene, when = [] } = ending;
        const problems = when.map((rule) => impossible(rule, facts)).filter((why) => why !== null);
        const cover = endings.slice(0, index).find((other) => !other.when?.length);
        if (cover) problems.unshift(`Las reglas no lo elegirán nunca: «${cover.name}» va antes y sale siempre. Baja «${cover.name}» o ponle una regla.`);
        if (!scene) problems.push('Sin escena: la historia seguirá en el mismo guion.');
        else if (!nodes.has(scene) || nodes.get(scene)!.missing) problems.push(`No existe la escena ${scene}.`);
        if (!decided && !forced.has(id)) problems.push('Ninguna escena lleva a los finales: añade «Ir al final» donde acabe la historia.');
        if (decided && index === endings.length - 1 && when.length && !endings.some((other) => !other.when?.length)) {
            problems.push('Si no se cumple ninguna regla, no habrá final: deja el último sin reglas.');
        }
        return [id, problems];
    }));
    const points = puzzles.filter(({ id }) => used.has(id)).reduce((sum, { text }) => {
        try { return sum + (Number(JSON.parse(text).score) || 0); } catch { return sum; }
    }, 0);
    const warnings: Warning[] = [
        ...[...nodes.values()].flatMap((node) => node.warnings),
        ...endings.flatMap(({ id, name }) => endingProblems.get(id)!.map((text) => ({ scene: `Final «${name}»`, line: 1, text, href: ENDINGS_PAGE }))),
    ];
    return { nodes, main, loose, facts: [...facts.values()], warnings, endingProblems, points };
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
