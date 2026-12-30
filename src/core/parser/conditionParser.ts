// src/core/parser/conditionParser.ts — lo que va tras `if` y `elif`: `flag.a and not (score >= 10 or coins > 3)` (DRM-034). Puro.

import type { ComparisonOp, Test, TestLeaf } from './Instruction.ts';

export interface TestProblem {
    message: string;
    suggestion: string;
    /** Dónde está, desde el principio de la condición. */
    from: number;
    to: number;
}

/** `when`: la misma condición con los espacios en su sitio. Sin `test`, `problem` dice qué falla. */
export type ParsedTest = { when: string; test: Test; problem?: undefined } | { when: string; test: null; problem: TestProblem };

interface Token { text: string; from: number; to: number; kind: 'open' | 'close' | 'op' | 'text' | 'number' | 'word' | 'bad' }

const TOKENS = /(?<open>\()|(?<close>\))|(?<op>==|!=|>=|<=|>(?!>)|<(?!<))|(?<text>"(?:[^"\\]|\\.)*")|(?<number>-?\d+(?:\.\d+)?(?![\p{L}\p{N}_.]))|(?<word>[\p{L}\p{N}_][\p{L}\p{N}_.]*)|(?<bad>&&|\|\||[^\s])/gu;
const LOGIC = new Set(['and', 'or', 'not']);
/** Como lo escribiría quien viene de otro lenguaje. */
const HABITS: Record<string, string> = { '=': '==', '&&': 'and', '||': 'or', '!': 'not', y: 'and', o: 'or', no: 'not' };

class Failure extends Error {
    constructor(readonly problem: TestProblem) { super(problem.message); }
}

/** Quita las comillas y sus escapes; sin comillas, lo deja igual. */
export const unquote = (value: string) => (value.startsWith('"') ? value.slice(1, -1).replace(/\\(["\\])/g, '$1') : value);

export function parseTest(source: string): ParsedTest {
    const tokens: Token[] = [...source.matchAll(TOKENS)].map((match) => ({
        text: match[0], from: match.index, to: match.index + match[0].length,
        kind: Object.entries(match.groups!).find(([, value]) => value !== undefined)![0] as Token['kind'],
    }));
    let at = 0;
    const peek = () => tokens[at] as Token | undefined;
    const isWord = (word: string) => peek()?.kind === 'word' && peek()!.text === word;
    const fail = (message: string, suggestion: string, token = peek()): never => {
        const habit = token && HABITS[token.text];
        const [from, to] = token ? [token.from, token.to] : [source.length, source.length + 1];
        throw new Failure({ message, suggestion: habit ? `Escribe \`${habit}\` en lugar de \`${token.text}\`.` : suggestion, from, to });
    };

    const either = (): Test => {
        const tests = [both()];
        while (isWord('or')) { at++; tests.push(both()); }
        return tests.length === 1 ? tests[0] : { type: 'OR', tests };
    };
    const both = (): Test => {
        const tests = [single()];
        while (isWord('and')) { at++; tests.push(single()); }
        return tests.length === 1 ? tests[0] : { type: 'AND', tests };
    };
    const single = (): Test => {
        if (isWord('not')) { at++; return { type: 'NOT', test: single() }; }
        if (peek()?.kind !== 'open') return leaf();
        const open = tokens[at++];
        const inside = either();
        if (peek()?.kind !== 'close') fail('Falta cerrar un paréntesis.', 'Añade `)`.', peek() ?? open);
        at++;
        return inside;
    };
    const compared = (name: string): { op: ComparisonOp; value: Token } => {
        const op = tokens[at++].text as ComparisonOp;
        const value = peek();
        if (!value || !['text', 'number', 'word'].includes(value.kind) || LOGIC.has(value.text)) {
            return fail(`Falta con qué comparar \`${name}\`.`, `Por ejemplo: \`${name} ${op} ${name.startsWith('flag.') ? 'true' : '10'}\`.`);
        }
        at++;
        return { op, value };
    };
    const leaf = (): TestLeaf => {
        const token = peek();
        const known = 'Se puede mirar `flag.nombre`, `score`, `coins` o `inventory.has objeto`.';
        if (!token || token.kind !== 'word' || LOGIC.has(token.text)) return fail('Falta una condición.', known);
        const { text: name } = token;
        const key = /^flag\.(\w+)$/.exec(name)?.[1];
        if (key) {
            at++;
            if (peek()?.kind !== 'op') return { type: 'FLAG_ON', key };
            const { op, value } = compared(name);
            return { type: 'IF_FLAG', key, op, value: unquote(value.text) };
        }
        if (name === 'score' || name === 'coins') {
            at++;
            if (peek()?.kind !== 'op') return fail(`Falta comparar \`${name}\` con un número.`, `Por ejemplo: \`${name} >= 10\`.`);
            const { op, value } = compared(name);
            if (value.kind !== 'number') return fail(`\`${name}\` solo se compara con números.`, `Por ejemplo: \`${name} >= 10\`.`, value);
            return { type: name === 'score' ? 'IF_SCORE' : 'IF_COINS', op, value: value.text };
        }
        if (name === 'inventory.has') {
            at++;
            const item = peek();
            if (item?.kind !== 'word' || !/^\w+$/.test(item.text) || LOGIC.has(item.text)) return fail('Falta el objeto.', 'Por ejemplo: `inventory.has llave`.');
            at++;
            return { type: 'IF_INVENTORY', item: item.text };
        }
        return fail(`No se puede mirar \`${name}\`.`, /^\w+$/.test(name) ? `Si es un dato, escribe \`flag.${name}\`.` : known);
    };

    try {
        const test = either();
        const extra = peek();
        if (extra) {
            fail(extra.kind === 'close' ? 'Sobra un paréntesis.' : `No se esperaba \`${extra.text}\`.`,
                extra.kind === 'close' ? 'Bórralo, o abre otro antes.' : 'Une las condiciones con `and` u `or`.');
        }
        const when = tokens.reduce((text, token, index) => {
            const tight = index === 0 || token.kind === 'close' || tokens[index - 1].kind === 'open';
            return text + (tight ? '' : ' ') + token.text;
        }, '');
        return { when, test };
    } catch (error) {
        if (!(error instanceof Failure)) throw error;
        return { when: source, test: null, problem: error.problem };
    }
}
