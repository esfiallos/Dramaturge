// src/core/parser/Parser.ts

import { KDN_GRAMMAR } from './Grammar.ts';
import { parseTest, unquote } from './conditionParser.ts';
import { diagnoseMarkup, diagnoseUnknownLine, formatDiagnostic, type Diagnostic } from './Diagnostics.ts';
import { parseMarkup } from '../markup.ts';
import type {
    ChoiceInstruction,
    ComparisonOp,
    Condition,
    FilterKind,
    FilterLayer,
    CondJumpInstruction,
    DuelInstruction,
    Ease,
    FrameStyle,
    IfTestCondition,
    Instruction,
    JumpInstruction,
    MatchedInstruction,
    Mood, Weather,
    ParallelChild,
    ParallelInstruction,
    Side,
    TransitionEffect,
    SplatKind,
    Timing,
} from './Instruction.ts';

export type * from './Instruction.ts';
export type { Diagnostic, DiagnosticSeverity } from './Diagnostics.ts';

/** Resultado completo del análisis de un script. */
export interface ParseResult {
    instructions: Instruction[];
    diagnostics: Diagnostic[];
}

// ─── Tipos internos ───────────────────────────────────────────────────────────

/**
 * Grupos con nombre de un match. Los grupos opcionales que no participan
 * del match llegan como `undefined`.
 */
type Groups = Record<string, string | undefined>;

/** Final de lo que cambia toda la imagen: transición, detalles y tiempo. */
const change = (g: Groups) => ({
    effect: g.effect, ...(g.side && { side: g.side as Side }), ...(g.at && { at: g.at }), time: g.time, ...(g.nowait && { nowait: true }),
});

type RuleType = Exclude<MatchedInstruction['type'], 'UNKNOWN'>;
type MatchedOf<T extends RuleType> = Extract<MatchedInstruction, { type: T }>;
type FieldsOf<T extends RuleType> = Omit<MatchedOf<T>, 'type' | 'line'>;
/** Los campos que una instrucción lleva siempre: su regex no casa sin ellos. */
type AlwaysIn<F> = { [K in keyof F]-?: undefined extends F[K] ? never : K }[keyof F] & string;
type GroupsOf<T extends RuleType> = Groups & Record<AlwaysIn<FieldsOf<T>>, string>;

interface ParseRule {
    type: RuleType;
    regex: RegExp;
    build: (groups: Groups, line: number) => MatchedInstruction;
}

/** Elección abierta durante la compilación. */
interface ChoiceFrame {
    choice: ChoiceInstruction;
    /** Saltos al final de cada opción, que llevan tras `endchoice`. */
    exits: JumpInstruction[];
    line: number;
}

/** Bloque `if` abierto durante la compilación: el salto que falta resolver. */
interface ConditionalFrame {
    pendingJump: CondJumpInstruction | JumpInstruction;
    /** Saltos al final de cada rama que ya acabó: llevan tras `endif`. */
    exits: JumpInstruction[];
    hasElse: boolean;
    /** Línea (0-based) y columna (1-based) del `if`, para diagnosticar si no se cierra. */
    line: number;
    column: number;
}

/** Tramo del guion: posiciones absolutas, `to` exclusivo. */
export interface Span {
    from: number;
    to: number;
}

/** Nota del guionista (`# …`). */
export interface CommentStatement {
    type: 'COMMENT';
    text: string;
    line: number;
}

/** Una instrucción o nota con su lugar en el archivo. Lo que edita el editor. */
export interface Statement extends Span {
    instruction: MatchedInstruction | CommentStatement;
    /** Primera y última línea física (0-based). */
    line: number;
    endLine: number;
    /** Cuántos niveles de `if`, `parallel`, `choice` u `option` la contienen. */
    depth: number;
    /** Lugar de cada campo. En un texto de varias líneas, solo el de `text`. */
    fields: Record<string, Span>;
}

/** Línea lógica: una o varias líneas físicas unidas por un texto multilínea. */
interface LogicalLine {
    text: string;
    lineIndex: number;
    /** Última línea física que ocupa. */
    endLineIndex: number;
    /** Columna (1-based) donde empieza el texto en la línea física. */
    column: number;
    isUnterminated: boolean;
}

/** Columna (1-based) del primer carácter no blanco. */
function firstColumn(rawLine: string): number {
    return rawLine.length - rawLine.trimStart().length + 1;
}

/** Índice de la primera comilla no escapada, o -1. */
function firstQuoteIndex(text: string): number {
    for (const match of text.matchAll(/\\.|"/g)) {
        if (match[0] === '"') return match.index;
    }
    return -1;
}

/**
 * Crea una regla de parseo tipada: `fields` debe devolver exactamente
 * los campos de la instrucción de tipo `type`.
 */
function rule<T extends RuleType>(
    type: T,
    regex: RegExp,
    fields: (groups: GroupsOf<T>) => FieldsOf<T>,
): ParseRule {
    return {
        type,
        regex,
        build: (groups, line) => ({ type, ...fields(groups as GroupsOf<T>), line }) as unknown as MatchedOf<T>,
    };
}

/** Duración, curva y `nowait` de una acción de escena; solo lo que se escribió. */
function timing(g: Groups): Timing {
    return {
        ...(g.time   && { time: g.time }),
        ...(g.ease   && { ease: g.ease as Ease }),
        ...(g.nowait && { nowait: true }),
    };
}

/** Una condición con `and`, `or`, `not` o paréntesis. */
function testFields(g: Groups): Pick<IfTestCondition, 'when' | 'test'> {
    const { when, test } = parseTest(g.when!);
    return { when, test };
}

/** Condición de una `option`; undefined si se ofrece siempre. */
function optionCondition(g: Groups, line: number): Condition | undefined {
    if (g.key)   return { type: 'IF_FLAG', key: g.key, op: g.op as ComparisonOp, value: unquote(g.value!), line };
    if (g.score) return { type: 'IF_SCORE', op: g.scoreOp as ComparisonOp, value: g.score, line };
    if (g.item)  return { type: 'IF_INVENTORY', item: g.item, line };
    if (g.when)  return { type: 'IF_TEST', ...testFields(g), line };
    return undefined;
}

/** Regla de una instrucción sin campos (`else`, `endif`, `end`). */
function marker<T extends 'ELSE' | 'ENDIF' | 'END' | 'ENDCHOICE' | 'ENDDUEL' | 'HIT' | 'MISS'>(type: T, regex: RegExp): ParseRule {
    return { type, regex, build: (_groups, line) => ({ type, line }) };
}

// ─── Texto entre comillas ─────────────────────────────────────────────────────

/** Grupos de la gramática que contienen texto entre comillas. */
const QUOTED_TEXT_GROUPS = ['text', 'passText', 'failText', 'title', 'fallback'];

/** Textos que lee el jugador en el cuadro: admiten estilos. */
function storyTexts(instruction: MatchedInstruction): string[] {
    switch (instruction.type) {
        case 'DIALOGUE':
        case 'OPTION':
        case 'ROUND':
        case 'DUEL_OPTION':
        case 'INPUT':
        case 'NARRATE': return [instruction.text];
        case 'PUZZLE':  return [instruction.passText, instruction.failText];
        default:        return [];
    }
}

/** ¿Queda una comilla abierta? Cuenta las comillas no escapadas. */
function hasOpenQuote(line: string): boolean {
    const unescapedQuotes = (line.match(/\\.|"/g) ?? []).filter(token => token === '"');
    return unescapedQuotes.length % 2 === 1;
}

/** En un duelo: columna de la ronda y del `hit` o `miss` en que se está. */
interface DuelBranch {
    round: number;
    part?: number;
}

/**
 * ¿Lo escrito en esta columna es de `hit` o `miss`? Es el único sitio donde cuenta la
 * sangría: al volver a la altura de `round`, se cuenta siempre. Sin sangrar nada, es suyo.
 */
const isInBranch = (column: number, { round, part }: DuelBranch) => part !== undefined && !(column <= round && column < part);

/** Diálogo o narración sin nada entre las comillas. */
const EMPTY_TEXT = /^(?:\w+:\w+|narrate)\s*""\s*(?:\[\w+\])?$/;

/** Lugar de cada campo de una instrucción dentro del guion. */
function fieldSpans(
    { type }: Statement['instruction'], source: string, offset: number, isMultiline: boolean, isEmptyText: boolean,
): Record<string, Span> {
    const spans: Record<string, Span> = {};
    const regex = PARSE_RULES.find((parseRule) => parseRule.type === type)?.regex;

    if (regex && !isMultiline) {
        // El indicador `d` da la posición de cada grupo.
        const groups = new RegExp(regex.source, `${regex.flags}d`).exec(isEmptyText ? source.replace('""', '"-"') : source)?.indices?.groups ?? {};
        for (const [name, range] of Object.entries(groups)) {
            if (range) spans[name] = { from: offset + range[0], to: offset + range[1] };
        }
        if (isEmptyText && spans.text) {
            // Se deshace el carácter de relleno.
            spans.text.to = spans.text.from;
            if (spans.vo) spans.vo = { from: spans.vo.from - 1, to: spans.vo.to - 1 };
        }
    } else if (type === 'DIALOGUE' || type === 'NARRATE') {
        const start = firstQuoteIndex(source) + 1;
        const end   = start + firstQuoteIndex(source.slice(start));
        spans.text = { from: offset + start, to: offset + end };
    }
    return spans;
}

/** Convierte `\"` en `"` y `\\` en `\` dentro de los grupos de texto. */
function unescapeTextGroups(groups: Groups): Groups {
    const result = { ...groups };
    for (const key of QUOTED_TEXT_GROUPS) {
        const value = result[key];
        if (typeof value === 'string') {
            result[key] = value.replace(/\\(["\\])/g, '$1');
        }
    }
    return result;
}

// ─── Tabla de reglas ──────────────────────────────────────────────────────────

/**
 * Reglas de parseo en orden de aplicación.
 *
 * El orden importa — las reglas más específicas van primero:
 * - INVENTORY_ADD y INVENTORY_REMOVE antes que SET_FLAG (ambas empiezan con `set`)
 * - NARRATE antes que DIALOGUE (distintos prefijos, no colisionan)
 *
 * Los campos se listan en el mismo orden que los grupos del regex.
 */
const PARSE_RULES: ParseRule[] = [

    // ── Personajes ─────────────────────────────────────────────────────────
    rule('PAWN_LOAD', KDN_GRAMMAR.PAWN_INSTANTIATE, g => ({
        names: g.names.split(',').map(name => name.trim()),
    })),
    rule('SPRITE_SHOW', KDN_GRAMMAR.SHOW, g => ({
        actor: g.actor, pose: g.pose, slot: g.slot, effect: g.effect,
        ...(g.side && { side: g.side as Side }), ...timing(g),
    })),
    rule('SPRITE_HIDE', KDN_GRAMMAR.HIDE, g => ({
        actor: g.actor, effect: g.effect, ...(g.side && { side: g.side as Side }), ...timing(g),
    })),
    rule('SPRITE_MOVE', KDN_GRAMMAR.MOVE, g => ({
        actor: g.actor,
        ...(g.slot  && { slot: g.slot }),
        ...(g.scale && { scale: g.scale }),
        ...(g.flip  && { flip: true }),
        ...(g.order && { order: g.order as 'front' | 'back' }),
        ...timing(g),
    })),

    // ── Cámara ─────────────────────────────────────────────────────────────
    rule('CAMERA_ZOOM', KDN_GRAMMAR.CAMERA_ZOOM, g => ({
        zoom: g.zoom, ...(g.target && { target: g.target }), ...timing(g),
    })),
    rule('CAMERA_PAN',   KDN_GRAMMAR.CAMERA_PAN,   g => ({ x: g.x, y: g.y, ...timing(g) })),
    rule('CAMERA_ROLL',  KDN_GRAMMAR.CAMERA_ROLL,  g => ({ degrees: g.degrees, ...timing(g) })),
    rule('CAMERA_SHAKE', KDN_GRAMMAR.CAMERA_SHAKE, g => ({
        ...timing(g), time: g.time, ...(g.intensity && { intensity: g.intensity }),
    })),
    rule('CAMERA_RESET', KDN_GRAMMAR.CAMERA_RESET, g => timing(g)),

    // ── Bloque `parallel` — se rellena al agrupar ──────────────────────────
    rule('PARALLEL', KDN_GRAMMAR.PARALLEL, () => ({ children: [] })),
    marker('END', KDN_GRAMMAR.END),

    // ── Diálogo y narración ────────────────────────────────────────────────
    rule('DIALOGUE', KDN_GRAMMAR.DIALOGUE, g => ({
        actor: g.actor, pose: g.pose, text: g.text, vo: g.vo,
    })),
    rule('NARRATE', KDN_GRAMMAR.NARRATE, g => ({ text: g.text })),
    rule('TEXT_MODE', KDN_GRAMMAR.TEXT_MODE, g => ({ mode: g.mode as 'nvl' | 'screen' | 'adv' })),
    rule('NVL_CLEAR', KDN_GRAMMAR.NVL_CLEAR, () => ({})),

    // ── Escena y audio ─────────────────────────────────────────────────────
    rule('BG_CHANGE', KDN_GRAMMAR.BG_COMMAND, g => ({ target: g.target, ...change(g) })),
    rule('CG_SHOW', KDN_GRAMMAR.CG_SHOW, g => ({ cgId: g.cgId, ...change(g) })),
    rule('CG_HIDE', KDN_GRAMMAR.CG_HIDE, g => change(g)),
    rule('FILTER', KDN_GRAMMAR.FILTER, g => ({
        kind: (g.kind ?? 'tint') as FilterKind | 'off', ...(g.color && { color: g.color.toLowerCase() }),
        // `all` es lo mismo que no decir capa.
        ...(g.layer && g.layer !== 'all' && { layer: g.layer as FilterLayer }), ...(g.time && { time: g.time }),
    })),
    rule('CUSTOM', KDN_GRAMMAR.CUSTOM, g => ({ name: g.name, ...(g.args && { args: g.args }) })),
    rule('VIDEO', KDN_GRAMMAR.VIDEO, g => ({ video: g.video, ...(g.vol && { vol: g.vol }) })),
    rule('BG_MOTION', KDN_GRAMMAR.BG_MOTION, g => ({ motion: g.motion as 'drift' | 'sway' | 'off' })),
    rule('FRAME', KDN_GRAMMAR.FRAME, g => ({ style: g.style as FrameStyle | 'off', ...(g.time && { time: g.time }) })),
    rule('MOOD', KDN_GRAMMAR.MOOD, g => ({ mood: g.mood as Mood | 'off', ...(g.time && { time: g.time }) })),

    rule('WEATHER', KDN_GRAMMAR.WEATHER, g => ({
        kind: g.kind as Weather | 'off', ...(g.amount && { amount: g.amount }), ...(g.time && { time: g.time }),
    })),

    // ── Presentaciones y fichas — `card place x` antes que `card x` ────────
    rule('CARD_PLACE', KDN_GRAMMAR.CARD_PLACE, g => ({ place: g.place, ...timing(g) })),
    rule('CARD',       KDN_GRAMMAR.CARD,       g => ({ actor: g.actor, ...timing(g) })),
    rule('REVEAL',     KDN_GRAMMAR.REVEAL,     g => ({ actor: g.actor, fact: g.fact })),
    rule('AUDIO', KDN_GRAMMAR.AUDIO_COMMAND, g => ({
        audioType: g.audioType as 'bgm' | 'se', action: g.action as 'play' | 'loop', param: g.param, vol: g.vol, ...(g.time && { time: g.time }),
    })),
    rule('AUDIO_STOP', KDN_GRAMMAR.AUDIO_STOP, g => ({
        audioType: g.audioType as 'bgm' | 'se', ...(g.param && { param: g.param }), ...(g.time && { time: g.time }),
    })),

    // ── Control de flujo ───────────────────────────────────────────────────
    rule('WAIT', KDN_GRAMMAR.WAIT, g => ({ duration: g.duration })),
    rule('PUZZLE', KDN_GRAMMAR.PUZZLE, g => ({
        puzzleId: g.puzzleId, passText: g.passText, failText: g.failText,
    })),
    rule('GOTO', KDN_GRAMMAR.GOTO, g => ({
        target: g.target,
        ...((g.fade || g.effect) && { effect: (g.fade ?? g.effect) as TransitionEffect }),
        ...(g.side && { side: g.side as Side }), ...(g.at && { at: g.at }), ...(g.time && { time: g.time }),
    })),

    rule('ACT', KDN_GRAMMAR.ACT, g => ({ title: g.title })),
    rule('ENDING', KDN_GRAMMAR.ENDING, g => ({ ...(g.id && { id: g.id }) })),

    // ── Efectos de pantalla ────────────────────────────────────────────────
    rule('FX_SHAKE', KDN_GRAMMAR.FX_SHAKE, g => ({ duration: g.duration })),
    rule('FX_FLASH', KDN_GRAMMAR.FX_FLASH, g => ({
        color: g.color as 'white' | 'black', duration: g.duration,
    })),
    rule('FX_VIGNETTE', KDN_GRAMMAR.FX_VIGNETTE, g => ({ state: g.state as 'on' | 'off' })),
    rule('FX_SPLAT', KDN_GRAMMAR.FX_SPLAT, g => ({
        kind: g.kind as SplatKind, ...(g.amount && { amount: g.amount }), ...(g.time && { time: g.time }),
    })),

    // ── Estado — más específico primero dentro del grupo `set` ────────────
    rule('INVENTORY_ADD',    KDN_GRAMMAR.INVENTORY_ADD,    g => ({ item: g.item })),
    rule('INVENTORY_REMOVE', KDN_GRAMMAR.INVENTORY_REMOVE, g => ({ item: g.item })),
    rule('SET_FLAG',         KDN_GRAMMAR.SET_FLAG,         g => ({ key: g.key, value: unquote(g.value!) })),
    rule('ADD_VALUE',        KDN_GRAMMAR.ADD_VALUE,        g => ({
        ...(g.key && { key: g.key }), ...(g.counter && { counter: g.counter as 'score' | 'coins' }), op: g.op as '+=' | '-=', amount: g.amount,
    })),
    rule('INPUT', KDN_GRAMMAR.INPUT, g => ({ key: g.key, text: g.text, ...(g.fallback && { fallback: g.fallback }) })),
    rule('COINS',            KDN_GRAMMAR.COINS,            g => ({ amount: g.amount })),
    rule('UNLOCK',           KDN_GRAMMAR.UNLOCK,           g => ({ cgId: g.cgId, title: g.title })),

    // ── Condicionales — compilados a saltos en el segundo pase ────────────
    // (un tipo de condición nuevo también va en Condition y en #compileConditionalBlocks)
    rule('IF_FLAG', KDN_GRAMMAR.IF_FLAG, g => ({
        key: g.key, op: g.op as ComparisonOp, value: unquote(g.value!),
    })),
    rule('IF_SCORE', KDN_GRAMMAR.IF_SCORE, g => ({ op: g.op as ComparisonOp, value: g.value })),
    rule('IF_INVENTORY', KDN_GRAMMAR.IF_INVENTORY, g => ({ item: g.item })),
    rule('IF_TEST', KDN_GRAMMAR.IF_TEST, testFields),
    rule('ELIF',    KDN_GRAMMAR.ELIF,    testFields),
    rule('CHOICE', KDN_GRAMMAR.CHOICE, () => ({ options: [], targetIndex: -1 })),
    {
        type: 'OPTION', regex: KDN_GRAMMAR.OPTION,
        build: (g, line) => {
            const condition = optionCondition(g, line);
            return { type: 'OPTION', text: g.text!, ...(condition && { condition }), line };
        },
    },
    marker('ENDCHOICE', KDN_GRAMMAR.ENDCHOICE),
    rule('DUEL', KDN_GRAMMAR.DUEL, g => ({
        left: g.left, ...(g.leftPose && { leftPose: g.leftPose }), right: g.right, ...(g.rightPose && { rightPose: g.rightPose }), ...(g.time && { time: g.time }), rounds: [],
    })),
    rule('ROUND', KDN_GRAMMAR.ROUND, g => ({
        ...(g.actor && { actor: g.actor }), ...(g.pose && { pose: g.pose }), text: g.text, ...(g.time && { time: g.time }),
    })),
    rule('DUEL_OPTION', KDN_GRAMMAR.DUEL_OPTION, g => ({ text: g.text, ...(g.ok && { ok: true as const }) })),
    marker('ENDDUEL', KDN_GRAMMAR.ENDDUEL),
    marker('HIT', KDN_GRAMMAR.HIT),
    marker('MISS', KDN_GRAMMAR.MISS),
    rule('POSES', KDN_GRAMMAR.POSES, g => ({ actor: g.actor, ...(g.ok && { ok: g.ok }), ...(g.fail && { fail: g.fail }) })),
    marker('ELSE',  KDN_GRAMMAR.ELSE),
    marker('ENDIF', KDN_GRAMMAR.ENDIF),
];

const PARALLEL_CHILDREN: ReadonlySet<string> = new Set<ParallelChild['type']>([
    'SPRITE_SHOW', 'SPRITE_HIDE', 'SPRITE_MOVE', 'BG_CHANGE', 'BG_MOTION', 'AUDIO', 'AUDIO_STOP',
    'CAMERA_ZOOM', 'CAMERA_PAN', 'CAMERA_ROLL', 'CAMERA_SHAKE', 'CAMERA_RESET',
    'FX_SHAKE', 'FX_FLASH', 'FX_VIGNETTE', 'FX_SPLAT', 'FRAME', 'MOOD', 'WEATHER', 'CARD', 'CARD_PLACE', 'CG_SHOW', 'CG_HIDE', 'FILTER', 'VIDEO', 'CUSTOM',
]);

// ─── KParser ──────────────────────────────────────────────────────────────────

/**
 * Parser Table-Driven para scripts Koedan (.dan).
 *
 * Proceso en tres pases:
 *   1. **Match** — cada línea se compara contra `PARSE_RULES` en orden,
 *      produciendo un array plano de instrucciones tipadas.
 *   2. **Group** — cada `duel … endduel` y cada `parallel … end` se pliegan en una sola
 *      instrucción con lo que contienen.
 *   3. **Resolve** — los marcadores `IF/ELSE/ENDIF` y `CHOICE/OPTION/ENDCHOICE` se convierten en
 *      instrucciones de salto (`COND_JUMP` / `JUMP`) con índices absolutos.
 *      El Engine ejecuta saltos directamente sin conocer la estructura de bloques.
 *
 * Para añadir una instrucción nueva: `Instruction.ts`, `Grammar.ts`,
 * `PARSE_RULES` y el handler del executor. `parse()` nunca necesita modificarse.
 *
 * @example
 * const parser = new KParser();
 * const instructions = parser.parse(rawScriptText);
 * await engine.loadScript(instructions);
 */
export class KParser {

    /**
     * Parsea un script .dan completo y devuelve el array de instrucciones listo
     * para ser ejecutado por el Engine. Los diagnósticos se escriben en consola;
     * para obtenerlos como datos, usar `analyze()`.
     *
     * @param rawScript - Contenido completo del archivo .dan
     */
    parse(rawScript: string): Instruction[] {
        const { instructions, diagnostics } = this.analyze(rawScript);

        for (const diagnostic of diagnostics) {
            if (diagnostic.severity === 'error') console.error(formatDiagnostic(diagnostic));
            else                                 console.warn(formatDiagnostic(diagnostic));
        }

        console.log('[Parser] Árbol generado:', instructions);
        return instructions;
    }

    /**
     * Parsea un script y devuelve las instrucciones junto con los diagnósticos
     * (errores en español con línea, columna y sugerencia). No escribe en consola.
     *
     * @param rawScript - Contenido completo del archivo .dan
     */
    analyze(rawScript: string): ParseResult {
        // Sin trim() al inicio: las líneas en blanco del principio cuentan para la numeración.
        const scriptLines = rawScript.replace(/^\uFEFF/, '').split('\n');
        const diagnostics: Diagnostic[] = [];

        const matchedInstructions = this.#matchAllLines(scriptLines, diagnostics);
        const groupedInstructions = this.#groupParallelBlocks(this.#groupDuels(matchedInstructions, scriptLines, diagnostics), diagnostics);
        const instructions        = this.#compileConditionalBlocks(groupedInstructions, diagnostics);

        diagnostics.sort((a, b) => a.line - b.line || a.column - b.column);
        return { instructions, diagnostics };
    }

    /**
     * Las instrucciones y notas tal como están escritas, con su lugar exacto,
     * sin compilar los bloques. Es la vista que usa el editor.
     */
    outline(rawScript: string): Statement[] {
        const lines    = rawScript.split('\n');
        const comments: LogicalLine[] = [];
        const logical  = this.#joinLogicalLines(lines, comments);
        const all      = [...logical, ...comments].sort((a, b) => a.lineIndex - b.lineIndex);

        const lineStarts: number[] = [];
        let offset = 0;
        for (const line of lines) {
            lineStarts.push(offset);
            offset += line.length + 1;
        }

        /** Bloques abiertos y cuántos niveles ocupa cada uno: una elección, dos dentro de una opción. */
        const blocks: { isChoice: boolean; isDuel?: boolean; levels: number; branch?: DuelBranch }[] = [];
        const depthNow = () => blocks.reduce((total, { levels }) => total + levels, 0);
        return all.map((entry) => {
            const { text, lineIndex, endLineIndex, isUnterminated } = entry;
            const from = lineStarts[lineIndex] + entry.column - 1;
            const to   = lineStarts[endLineIndex] + lines[endLineIndex].trimEnd().length;

            // Un texto recién empezado (`""`) no se puede jugar, pero sí editar.
            const isEmptyText = !isUnterminated && EMPTY_TEXT.test(text);
            const instruction: Statement['instruction'] = text.startsWith('#')
                ? { type: 'COMMENT', text: text.replace(/^#\s?/, ''), line: lineIndex }
                : isUnterminated
                    ? { type: 'UNKNOWN', raw: text, line: lineIndex }
                    : this.#matchSingleLine(isEmptyText ? text.replace('""', '"-"') : text, lineIndex, blocks.at(-1)?.isDuel).instruction;
            if (isEmptyText && 'text' in instruction) instruction.text = '';

            const { type } = instruction;
            // Una elección no cabe en un duelo: es que falta su `endduel`.
            if (type === 'CHOICE' && blocks.at(-1)?.isDuel) blocks.pop();
            const block = blocks.at(-1);
            let depth = depthNow();
            if (block && !block.isChoice && !block.isDuel && ['END', 'ENDIF', 'ELSE', 'ELIF'].includes(type)) {
                depth--;
                if (type !== 'ELSE' && type !== 'ELIF') blocks.pop();
            } else if (block?.isChoice && type === 'OPTION') {
                block.levels = 1;
                depth = depthNow();
                block.levels = 2;
            } else if (block?.isChoice && type === 'ENDCHOICE') {
                blocks.pop();
                depth = depthNow();
            } else if (block?.isDuel && type === 'ROUND') {
                block.levels = 1;
                depth = depthNow();
                block.levels = 2;
                block.branch = { round: entry.column };
            } else if (block?.isDuel && (type === 'HIT' || type === 'MISS')) {
                block.levels = 2;
                depth = depthNow();
                block.levels = 3;
                if (block.branch) block.branch.part = entry.column;
            } else if (block?.isDuel && (type === 'DIALOGUE' || type === 'NARRATE' || type === 'POSES')) {
                if (type === 'POSES' || !block.branch || !isInBranch(entry.column, block.branch)) {
                    block.levels = 1;
                    if (block.branch) block.branch.part = undefined;
                }
                depth = depthNow();
            } else if (block?.isDuel && type === 'ENDDUEL') {
                blocks.pop();
                depth = depthNow();
            } else if (type === 'DUEL') {
                blocks.push({ isChoice: false, isDuel: true, levels: 1 });
            } else if (type === 'PARALLEL' || type === 'CHOICE' || type.startsWith('IF_')) {
                blocks.push({ isChoice: type === 'CHOICE', levels: 1 });
            }
            const statement: Statement = {
                instruction, from, to, line: lineIndex, endLine: endLineIndex, depth,
                fields: fieldSpans(instruction, rawScript.slice(from, to), from, endLineIndex > lineIndex, isEmptyText),
            };
            return statement;
        });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PASE 1 — Match de líneas
    // ─────────────────────────────────────────────────────────────────────────

    #matchAllLines(lines: string[], diagnostics: Diagnostic[]): MatchedInstruction[] {
        const instructions: MatchedInstruction[] = [];
        /** En un duelo, `option` es otra cosa. */
        let inDuel = false;

        for (const { text, lineIndex, endLineIndex, column, isUnterminated } of this.#joinLogicalLines(lines)) {
            if (isUnterminated) {
                diagnostics.push({
                    line:       lineIndex + 1,
                    column:     column + Math.max(firstQuoteIndex(text), 0),
                    severity:   'error',
                    message:    'Comillas sin cerrar: el texto empieza aquí y nunca se cierra.',
                    suggestion: 'Cierra el texto con `"`. Para escribir comillas dentro del texto usa `\\"`.',
                });
                instructions.push({ type: 'UNKNOWN', raw: text, line: lineIndex });
                continue;
            }

            const { instruction, rest } = this.#matchSingleLine(text, lineIndex, inDuel);
            instructions.push(instruction);
            if (instruction.type === 'DUEL') inDuel = true;
            else if (instruction.type === 'ENDDUEL' || instruction.type === 'CHOICE') inDuel = false;

            if (instruction.type === 'UNKNOWN') {
                diagnostics.push(diagnoseUnknownLine(text, lineIndex + 1, column));
            } else if (rest && !rest.startsWith('#')) {
                diagnostics.push({
                    line: lineIndex + 1, column: column + text.length - rest.length, severity: 'warning',
                    message:    `Se ignora \`${rest}\`: no forma parte de la instrucción.`,
                    suggestion: 'Revisa el orden de las opciones, o bórralo.',
                });
            }
            const condition = instruction.type === 'OPTION' ? instruction.condition : instruction;
            if (condition && 'when' in condition && !condition.test) {
                const { problem } = parseTest(condition.when);
                const at = column + text.lastIndexOf(condition.when);
                if (problem) diagnostics.push({
                    line: lineIndex + 1, column: at + problem.from, endColumn: at + problem.to, severity: 'error', message: problem.message, suggestion: problem.suggestion,
                });
            }
            for (const story of storyTexts(instruction)) {
                for (const problem of parseMarkup(story).problems) {
                    // En un texto de varias líneas la columna no se conoce: se señala su principio.
                    const at = endLineIndex > lineIndex ? 0 : Math.max(text.indexOf(problem.tag), 0);
                    diagnostics.push(diagnoseMarkup(problem, lineIndex + 1, column + at));
                }
            }
        }

        return instructions;
    }

    /**
     * Agrupa las líneas físicas en líneas lógicas.
     *
     * Un texto entre comillas que no se cierra en su línea continúa en las
     * siguientes; las líneas se unen con un espacio. Mientras hay comillas
     * abiertas, una línea que empieza con `#` es texto, no comentario.
     * La línea lógica conserva el índice de la línea donde empieza.
     */
    #joinLogicalLines(lines: string[], comments: LogicalLine[] = []): LogicalLine[] {
        const logicalLines: LogicalLine[] = [];
        let open: { parts: string[]; lineIndex: number; column: number } | null = null;

        for (const [lineIndex, rawLine] of lines.entries()) {
            const trimmedLine = rawLine.trim();

            if (open) {
                if (trimmedLine) open.parts.push(trimmedLine);
                const joined = open.parts.join(' ');
                if (hasOpenQuote(joined)) continue;
                logicalLines.push({ text: joined, lineIndex: open.lineIndex, endLineIndex: lineIndex, column: open.column, isUnterminated: false });
                open = null;
                continue;
            }

            if (!trimmedLine) continue;

            const column = firstColumn(rawLine);
            if (trimmedLine.startsWith('#')) {
                comments.push({ text: trimmedLine, lineIndex, endLineIndex: lineIndex, column, isUnterminated: false });
                continue;
            }
            if (hasOpenQuote(trimmedLine)) {
                open = { parts: [trimmedLine], lineIndex, column };
                continue;
            }
            logicalLines.push({ text: trimmedLine, lineIndex, endLineIndex: lineIndex, column, isUnterminated: false });
        }

        if (open) {
            logicalLines.push({ text: open.parts.join(' '), lineIndex: open.lineIndex, endLineIndex: lines.length - 1, column: open.column, isUnterminated: true });
        }
        return logicalLines;
    }

    /**
     * Compara una línea contra todas las reglas en orden.
     * Devuelve la primera que coincida, o tipo UNKNOWN si ninguna aplica,
     * y lo que haya sobrado al final de la línea.
     */
    #matchSingleLine(trimmedLine: string, lineIndex: number, inDuel = false): { instruction: MatchedInstruction; rest: string } {
        for (const parseRule of PARSE_RULES) {
            if (parseRule.type === (inDuel ? 'OPTION' : 'DUEL_OPTION')) continue;
            const match = trimmedLine.match(parseRule.regex);
            if (!match) continue;
            return {
                instruction: parseRule.build(unescapeTextGroups(match.groups ?? {}), lineIndex),
                rest: trimmedLine.slice(match[0].length).trim(),
            };
        }

        return { instruction: { type: 'UNKNOWN', raw: trimmedLine, line: lineIndex }, rest: '' };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PASE 2 — Bloques `duel` y `parallel`
    // ─────────────────────────────────────────────────────────────────────────

    /** Pliega cada `duel … endduel` en una instrucción con sus rondas. */
    #groupDuels(instructions: MatchedInstruction[], lines: string[], diagnostics: Diagnostic[]): MatchedInstruction[] {
        const output: MatchedInstruction[] = [];
        let open: DuelInstruction | null = null;
        let roundLine = 0;
        /** Dónde va lo que se cuenta: en `hit`, en `miss` o para los dos. */
        let part: 'hit' | 'miss' | null = null;
        let branch: DuelBranch = { round: 0 };
        const columnOf = (line: number) => (lines[line] ?? '').search(/\S/) + 1;
        /** Lo que no puede ir dentro se ejecuta después, para no perderlo. */
        let misplaced: MatchedInstruction[] = [];

        const problem = (line: number, message: string, suggestion: string, severity: Diagnostic['severity'] = 'error') =>
            diagnostics.push({ line: line + 1, column: 1, severity, message, suggestion });
        const checkRound = () => {
            const round = open?.rounds.at(-1);
            if (!round) return;
            if (!round.options.some(({ ok }) => ok)) problem(roundLine, 'Esta ronda no se puede ganar: ninguna opción es la buena.', 'Escribe `ok` detrás de la correcta: `option "Esquivar" ok`.');
            else if (round.options.length < 2) problem(roundLine, 'Esta ronda solo tiene una opción.', 'Con dos o tres hay algo que decidir.', 'warning');
        };
        const close = () => {
            checkRound();
            if (!open!.rounds.length) problem(open!.line, 'Este duelo no tiene rondas.', 'Añade al menos una: `round "¡Va a por ti!"`.');
            output.push(open!, ...misplaced);
            open = null;
            misplaced = [];
        };
        const unclosed = () => {
            problem(open!.line, 'Este `duel` no tiene `endduel`.', 'Cierra el bloque con `endduel` en su propia línea.');
            close();
        };

        for (const instruction of instructions) {
            const { type } = instruction;
            if (type === 'DUEL') {
                if (open) unclosed();
                open = { ...instruction, rounds: [] };
            } else if (type === 'ENDDUEL') {
                if (open) close();
                else problem(instruction.line, '`endduel` sin un `duel` abierto.', 'Sobra este `endduel`, o falta el `duel` que lo abre.');
            } else if (type === 'ROUND') {
                if (!open) {
                    problem(instruction.line, '`round` fuera de un duelo.', 'Va dentro de un bloque `duel … endduel`.');
                    continue;
                }
                checkRound();
                const { type: _type, line, ...round } = instruction;
                roundLine = line;
                part = null;
                branch = { round: columnOf(line) };
                open.rounds.push({ ...round, options: [] });
                if (round.actor && round.actor !== open.left && round.actor !== open.right) {
                    problem(line, `${round.actor} no participa en este duelo.`, `Ataca ${open.left} o ${open.right}.`, 'warning');
                }
            } else if (type === 'DUEL_OPTION') {
                const round = open?.rounds.at(-1);
                if (!round) problem(instruction.line, 'Esta opción no es de ninguna ronda.', 'Ponla debajo de un `round`.');
                else round.options.push({ text: instruction.text, ...(instruction.ok && { ok: true }) });
            } else if (type === 'HIT' || type === 'MISS') {
                const name = type === 'HIT' ? 'hit' : 'miss';
                const round = open?.rounds.at(-1);
                if (!round) {
                    problem(instruction.line, `\`${name}\` fuera de una ronda.`, 'Va detrás de las `option` de un `round`.');
                    continue;
                }
                part = name;
                branch.part = columnOf(instruction.line);
                round[name] ??= [];
            } else if (type === 'POSES') {
                if (!open) {
                    problem(instruction.line, '`poses` fuera de un duelo.', 'Va dentro de un bloque `duel … endduel`.');
                    continue;
                }
                const { actor, ok, fail } = instruction;
                if (actor !== open.left && actor !== open.right) problem(instruction.line, `${actor} no participa en este duelo.`, `Escribe ${open.left} o ${open.right}.`, 'warning');
                open.poses = { ...open.poses, [actor]: { ...(ok && { ok }), ...(fail && { fail }) } };
            } else if (!open) {
                output.push(instruction);
            } else if (type === 'DIALOGUE' || type === 'NARRATE') {
                const round = open.rounds.at(-1);
                if (!round) {
                    (open.before ??= []).push(instruction);
                    continue;
                }
                if (!round.options.length) problem(instruction.line, 'Esto se leerá después de responder, no antes.', 'Escríbelo detrás de las `option`, o antes de `round`.', 'warning');
                if (part && !isInBranch(columnOf(instruction.line), branch)) {
                    part = null;
                    branch.part = undefined;
                }
                (round[part ?? 'after'] ??= []).push(instruction);
            } else if (type === 'CHOICE') {
                unclosed();
                output.push(instruction);
            } else {
                misplaced.push(instruction);
                if (type !== 'UNKNOWN') problem(instruction.line, 'Esta instrucción no puede ir dentro de un duelo.', 'Solo admite `poses`, `round`, `option`, `hit`, `miss`, diálogos y narración. Muévela fuera del bloque.');
            }
        }
        if (open) unclosed();
        return output;
    }

    /** Pliega cada `parallel … end` en una instrucción con sus acciones dentro. */
    #groupParallelBlocks(instructions: MatchedInstruction[], diagnostics: Diagnostic[]): MatchedInstruction[] {
        const output: MatchedInstruction[] = [];
        let open: ParallelInstruction | null = null;
        /** Lo que no puede ir dentro se ejecuta después, para no perderlo. */
        let misplaced: MatchedInstruction[] = [];

        const problem = (line: number, message: string, suggestion: string) =>
            diagnostics.push({ line: line + 1, column: 1, severity: 'error', message, suggestion });
        const close = () => {
            output.push(open!, ...misplaced);
            open = null;
            misplaced = [];
        };

        for (const instruction of instructions) {
            if (instruction.type === 'PARALLEL') {
                if (open) {
                    problem(instruction.line, 'No se puede abrir un `parallel` dentro de otro.', 'Cierra antes el anterior con `end`.');
                    close();
                }
                open = { ...instruction, children: [] };
            } else if (instruction.type === 'END') {
                if (open) close();
                else problem(instruction.line, '`end` sin un `parallel` abierto.', 'Sobra este `end`, o falta el `parallel` que lo abre.');
            } else if (!open) {
                output.push(instruction);
            } else if (PARALLEL_CHILDREN.has(instruction.type)) {
                open.children.push(instruction as ParallelChild);
            } else {
                misplaced.push(instruction);
                if (instruction.type !== 'UNKNOWN') {
                    problem(instruction.line, 'Esta instrucción no puede ir dentro de `parallel`.',
                        'Solo admite personajes, fondo, cámara, efectos y audio. Muévela fuera del bloque.');
                }
            }
        }

        if (open) {
            problem((open as ParallelInstruction).line, 'Este `parallel` no tiene `end`.', 'Cierra el bloque con `end` en su propia línea.');
            close();
        }
        return output;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PASE 3 — Compilación de bloques condicionales
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Convierte los marcadores `IF/ELSE/ENDIF` en instrucciones de salto
     * con índices absolutos precalculados.
     *
     * Resultado para un bloque `if/else/endif`:
     *   IF_*      → COND_JUMP { targetIndex: índice del JUMP+1 }
     *   ...cuerpo del if...
     *   ELSE      → JUMP      { targetIndex: índice tras ENDIF }
     *   ...cuerpo del else...
     *   ENDIF     → (eliminado)
     *
     * Resultado para un bloque `if/endif` sin else:
     *   IF_*      → COND_JUMP { targetIndex: índice tras ENDIF }
     *   ...cuerpo...
     *   ENDIF     → (eliminado)
     *
     * Un `elif` cierra la rama anterior con un JUMP al final y abre otro COND_JUMP.
     *
     * Resultado para `choice / option… / endchoice`:
     *   CHOICE    → CHOICE    { options: [{ targetIndex: su primer paso }], targetIndex: tras ENDCHOICE }
     *   ...cuerpo de una opción...
     *   JUMP      → { targetIndex: tras ENDCHOICE }
     */
    #compileConditionalBlocks(matchedInstructions: MatchedInstruction[], diagnostics: Diagnostic[]): Instruction[] {
        const compiledOutput: Instruction[]          = [];
        const openBlocks: (ConditionalFrame | ChoiceFrame)[] = [];
        const problem = (line: number, message: string, suggestion: string) =>
            diagnostics.push({ line: line + 1, column: 1, severity: 'error', message, suggestion });

        const closeIf = ({ pendingJump, exits }: ConditionalFrame) => {
            for (const jump of [pendingJump, ...exits]) jump.targetIndex = compiledOutput.length;
        };
        /** El `if` más interno, salvo que haya una elección abierta dentro de él. */
        const currentIf = () => {
            const block = openBlocks.at(-1);
            return block && 'pendingJump' in block ? block : undefined;
        };
        /** La elección más interna. Un `if` sin cerrar dentro de ella se cierra aquí. */
        const currentChoice = (): ChoiceFrame | undefined => {
            if (!openBlocks.some((block) => 'choice' in block)) return undefined;
            for (let block; (block = openBlocks.at(-1)!); openBlocks.pop()) {
                if ('choice' in block) return block;
                problem(block.line, 'Este `if` no tiene `endif`.', 'Ciérralo con `endif` antes de que acabe la opción.');
                closeIf(block);
            }
        };
        /** Lo que hay tras una opción no debe caer en la siguiente. */
        const leaveOption = ({ choice, exits }: ChoiceFrame, line: number) => {
            if (!choice.options.length) return;
            const exit: JumpInstruction = { type: 'JUMP', targetIndex: -1, line };
            exits.push(exit);
            compiledOutput.push(exit);
        };
        const closeChoice = ({ choice, exits, line }: ChoiceFrame) => {
            for (const target of [choice, ...exits]) target.targetIndex = compiledOutput.length;
            if (!choice.options.length) problem(line, 'Esta elección no tiene opciones.', 'Añade al menos dos: `option "Texto"`.');
        };

        for (const instruction of matchedInstructions) {

            if (instruction.type === 'IF_FLAG' || instruction.type === 'IF_SCORE' || instruction.type === 'IF_INVENTORY' || instruction.type === 'IF_TEST') {
                const conditionalJump: CondJumpInstruction = {
                    type:        'COND_JUMP',
                    condition:   instruction,
                    targetIndex: -1, // se rellena al encontrar ELSE o ENDIF
                    line:        instruction.line,
                };
                openBlocks.push({ pendingJump: conditionalJump, exits: [], hasElse: false, line: instruction.line, column: 1 });
                compiledOutput.push(conditionalJump);

            } else if (instruction.type === 'ELIF') {
                const { line, when, test } = instruction;
                const frame = currentIf();
                if (!frame) {
                    problem(line, '`elif` sin un `if` abierto.', 'Cada `elif` va dentro de un bloque `if … endif`.');
                    continue;
                }
                if (frame.hasElse) {
                    problem(line, 'Este `elif` va después del `else`.', 'Ponlo antes: `else` es siempre lo último.');
                    continue;
                }
                const exit: JumpInstruction = { type: 'JUMP', targetIndex: -1, line };
                frame.exits.push(exit);
                compiledOutput.push(exit);
                frame.pendingJump.targetIndex = compiledOutput.length;
                const next: CondJumpInstruction = { type: 'COND_JUMP', condition: { type: 'IF_TEST', when, test, line }, targetIndex: -1, line };
                frame.pendingJump = next;
                compiledOutput.push(next);

            } else if (instruction.type === 'ELSE') {
                const currentFrame = currentIf();
                if (!currentFrame) {
                    diagnostics.push({
                        line: instruction.line + 1, column: 1, severity: 'error',
                        message:    '`else` sin un `if` abierto.',
                        suggestion: 'Cada `else` va dentro de un bloque `if … endif`.',
                    });
                    continue;
                }
                if (currentFrame.hasElse) {
                    diagnostics.push({
                        line: instruction.line + 1, column: 1, severity: 'error',
                        message:    'Este `if` ya tiene un `else`.',
                        suggestion: 'Un bloque `if` admite un solo `else`. Para más casos, usa `elif` antes del `else`.',
                    });
                    continue;
                }

                const unconditionalJump: JumpInstruction = {
                    type:        'JUMP',
                    targetIndex: -1, // se rellena al encontrar ENDIF
                    line:        instruction.line,
                };

                // El COND_JUMP del IF apunta al índice siguiente al JUMP del ELSE
                currentFrame.pendingJump.targetIndex = compiledOutput.length + 1;
                currentFrame.pendingJump = unconditionalJump;
                currentFrame.hasElse = true;
                compiledOutput.push(unconditionalJump);

            } else if (instruction.type === 'ENDIF') {
                const currentFrame = currentIf();
                if (!currentFrame) {
                    diagnostics.push({
                        line: instruction.line + 1, column: 1, severity: 'error',
                        message:    '`endif` sin un `if` abierto.',
                        suggestion: 'Sobra este `endif`, o falta el `if` que lo abre.',
                    });
                    continue;
                }

                closeIf(currentFrame);
                openBlocks.pop();
                // ENDIF no emite instrucción — se elimina del output

            } else if (instruction.type === 'CHOICE') {
                const choice: ChoiceInstruction = { ...instruction, options: [] };
                openBlocks.push({ choice, exits: [], line: choice.line });
                compiledOutput.push(choice);

            } else if (instruction.type === 'OPTION') {
                const frame = currentChoice();
                if (!frame) {
                    problem(instruction.line, '`option` fuera de una elección.', 'Va dentro de un bloque `choice … endchoice`.');
                    continue;
                }
                leaveOption(frame, instruction.line);
                const { text, condition } = instruction;
                frame.choice.options.push({ text, ...(condition && { condition }), targetIndex: compiledOutput.length });

            } else if (instruction.type === 'ENDCHOICE') {
                const frame = currentChoice();
                if (!frame) {
                    problem(instruction.line, '`endchoice` sin un `choice` abierto.', 'Sobra este `endchoice`, o falta el `choice` que lo abre.');
                    continue;
                }
                closeChoice(frame);
                openBlocks.pop();

            } else if (instruction.type !== 'END' && instruction.type !== 'ENDDUEL' && instruction.type !== 'ROUND' && instruction.type !== 'DUEL_OPTION' && instruction.type !== 'HIT' && instruction.type !== 'MISS' && instruction.type !== 'POSES') { // ya se agruparon
                const block = openBlocks.at(-1);
                if (block && 'choice' in block && !block.choice.options.length && instruction.type !== 'UNKNOWN') {
                    problem(instruction.line, 'Esto no ocurrirá nunca: está antes de la primera `option`.', 'Muévelo antes de `choice` o dentro de una opción.');
                }
                compiledOutput.push(instruction);
            }
        }

        for (const unclosedFrame of openBlocks) {
            if ('choice' in unclosedFrame) {
                closeChoice(unclosedFrame);
                problem(unclosedFrame.line, 'Este `choice` no tiene `endchoice`.', 'Cierra el bloque con `endchoice` en su propia línea.');
                continue;
            }
            closeIf(unclosedFrame);
            diagnostics.push({
                line: unclosedFrame.line + 1, column: unclosedFrame.column, severity: 'error',
                message:    'Este `if` no tiene `endif`.',
                suggestion: 'Cierra el bloque con `endif` en su propia línea.',
            });
        }

        return compiledOutput;
    }
}
