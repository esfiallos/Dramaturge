// src/core/parser/Parser.ts

import { KDN_GRAMMAR } from './Grammar.ts';
import type {
    ComparisonOp,
    CondJumpInstruction,
    Instruction,
    JumpInstruction,
    MatchedInstruction,
} from './Instruction.ts';

export type * from './Instruction.ts';

// ─── Tipos internos ───────────────────────────────────────────────────────────

/**
 * Grupos con nombre de un match. Los grupos opcionales que no participan
 * del match llegan como `undefined`.
 */
type Groups = Record<string, string | undefined>;

type RuleType = Exclude<MatchedInstruction['type'], 'UNKNOWN'>;
type MatchedOf<T extends RuleType> = Extract<MatchedInstruction, { type: T }>;
type FieldsOf<T extends RuleType> = Omit<MatchedOf<T>, 'type' | 'line'>;

interface ParseRule {
    type: RuleType;
    regex: RegExp;
    build: (groups: Groups, line: number) => MatchedInstruction;
}

/** Bloque `if` abierto durante la compilación: el salto que falta resolver. */
interface ConditionalFrame {
    pendingJump: CondJumpInstruction | JumpInstruction;
    hasElse: boolean;
}

/** Línea lógica: una o varias líneas físicas unidas por un texto multilínea. */
interface LogicalLine {
    text: string;
    lineIndex: number;
    isUnterminated: boolean;
}

/**
 * Crea una regla de parseo tipada: `fields` debe devolver exactamente
 * los campos de la instrucción de tipo `type`.
 */
function rule<T extends RuleType>(
    type: T,
    regex: RegExp,
    fields: (groups: Groups) => FieldsOf<T>,
): ParseRule {
    return {
        type,
        regex,
        build: (groups, line) => ({ type, ...fields(groups), line }) as unknown as MatchedOf<T>,
    };
}

/** Regla de una instrucción sin campos (`else`, `endif`). */
function marker<T extends 'ELSE' | 'ENDIF'>(type: T, regex: RegExp): ParseRule {
    return { type, regex, build: (_groups, line) => ({ type, line }) };
}

// ─── Texto entre comillas ─────────────────────────────────────────────────────

/** Grupos de la gramática que contienen texto entre comillas. */
const QUOTED_TEXT_GROUPS = ['text', 'passText', 'failText', 'title'];

/** ¿Queda una comilla abierta? Cuenta las comillas no escapadas. */
function hasOpenQuote(line: string): boolean {
    const unescapedQuotes = (line.match(/\\.|"/g) ?? []).filter(token => token === '"');
    return unescapedQuotes.length % 2 === 1;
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
    })),
    rule('SPRITE_HIDE', KDN_GRAMMAR.HIDE, g => ({ actor: g.actor, effect: g.effect })),

    // ── Diálogo y narración ────────────────────────────────────────────────
    rule('DIALOGUE', KDN_GRAMMAR.DIALOGUE, g => ({
        actor: g.actor, pose: g.pose, text: g.text, vo: g.vo,
    })),
    rule('NARRATE', KDN_GRAMMAR.NARRATE, g => ({ text: g.text })),

    // ── Escena y audio ─────────────────────────────────────────────────────
    rule('BG_CHANGE', KDN_GRAMMAR.BG_COMMAND, g => ({
        target: g.target, effect: g.effect, time: g.time,
    })),
    rule('AUDIO', KDN_GRAMMAR.AUDIO_COMMAND, g => ({
        audioType: g.audioType as 'bgm' | 'se', action: g.action, param: g.param, vol: g.vol,
    })),

    // ── Control de flujo ───────────────────────────────────────────────────
    rule('WAIT', KDN_GRAMMAR.WAIT, g => ({ duration: g.duration })),
    rule('PUZZLE', KDN_GRAMMAR.PUZZLE, g => ({
        puzzleId: g.puzzleId, passText: g.passText, failText: g.failText,
    })),
    rule('GOTO', KDN_GRAMMAR.GOTO, g => ({
        target: g.target, fadeColor: g.fadeColor as 'black' | 'white' | undefined,
    })),

    // ── Efectos de pantalla ────────────────────────────────────────────────
    rule('FX_SHAKE', KDN_GRAMMAR.FX_SHAKE, g => ({ duration: g.duration })),
    rule('FX_FLASH', KDN_GRAMMAR.FX_FLASH, g => ({
        color: g.color as 'white' | 'black', duration: g.duration,
    })),
    rule('FX_VIGNETTE', KDN_GRAMMAR.FX_VIGNETTE, g => ({ state: g.state as 'on' | 'off' })),

    // ── Estado — más específico primero dentro del grupo `set` ────────────
    rule('INVENTORY_ADD',    KDN_GRAMMAR.INVENTORY_ADD,    g => ({ item: g.item })),
    rule('INVENTORY_REMOVE', KDN_GRAMMAR.INVENTORY_REMOVE, g => ({ item: g.item })),
    rule('SET_FLAG',         KDN_GRAMMAR.SET_FLAG,         g => ({ key: g.key, value: g.value })),
    rule('UNLOCK',           KDN_GRAMMAR.UNLOCK,           g => ({ cgId: g.cgId, title: g.title })),

    // ── Condicionales — compilados a saltos en el segundo pase ────────────
    // (un tipo de condición nuevo también va en Condition y en #compileConditionalBlocks)
    rule('IF_FLAG', KDN_GRAMMAR.IF_FLAG, g => ({
        key: g.key, op: g.op as ComparisonOp, value: g.value,
    })),
    rule('IF_SCORE', KDN_GRAMMAR.IF_SCORE, g => ({ op: g.op as ComparisonOp, value: g.value })),
    rule('IF_INVENTORY', KDN_GRAMMAR.IF_INVENTORY, g => ({ item: g.item })),
    marker('ELSE',  KDN_GRAMMAR.ELSE),
    marker('ENDIF', KDN_GRAMMAR.ENDIF),
];

// ─── KParser ──────────────────────────────────────────────────────────────────

/**
 * Parser Table-Driven para scripts Koedan (.dan).
 *
 * Proceso en dos pases:
 *   1. **Match** — cada línea se compara contra `PARSE_RULES` en orden,
 *      produciendo un array plano de instrucciones tipadas.
 *   2. **Resolve** — los marcadores `IF/ELSE/ENDIF` se convierten en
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
     * para ser ejecutado por el Engine.
     *
     * @param rawScript - Contenido completo del archivo .dan
     */
    parse(rawScript: string): Instruction[] {
        const scriptLines = rawScript.trim().split('\n');
        console.log(`[Parser] Procesando ${scriptLines.length} líneas...`);

        const matchedInstructions  = this.#matchAllLines(scriptLines);
        const compiledInstructions = this.#compileConditionalBlocks(matchedInstructions);

        console.log('[Parser] Árbol generado:', compiledInstructions);
        return compiledInstructions;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PASE 1 — Match de líneas
    // ─────────────────────────────────────────────────────────────────────────

    #matchAllLines(lines: string[]): MatchedInstruction[] {
        const instructions: MatchedInstruction[] = [];

        for (const { text, lineIndex, isUnterminated } of this.#joinLogicalLines(lines)) {
            if (isUnterminated) {
                console.error(`[Parser] Comillas sin cerrar desde la línea ${lineIndex + 1}: "${text}"`);
                instructions.push({ type: 'UNKNOWN', raw: text, line: lineIndex });
                continue;
            }

            const instruction = this.#matchSingleLine(text, lineIndex);
            instructions.push(instruction);

            if (instruction.type === 'UNKNOWN') {
                console.warn(`[Parser] Línea ${lineIndex + 1} no reconocida: "${text}"`);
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
    #joinLogicalLines(lines: string[]): LogicalLine[] {
        const logicalLines: LogicalLine[] = [];
        let open: { parts: string[]; lineIndex: number } | null = null;

        lines.forEach((rawLine, lineIndex) => {
            const trimmedLine = rawLine.trim();

            if (open) {
                if (trimmedLine) open.parts.push(trimmedLine);
                const joined = open.parts.join(' ');
                if (hasOpenQuote(joined)) return;
                logicalLines.push({ text: joined, lineIndex: open.lineIndex, isUnterminated: false });
                open = null;
                return;
            }

            if (!trimmedLine || trimmedLine.startsWith('#')) return;

            if (hasOpenQuote(trimmedLine)) {
                open = { parts: [trimmedLine], lineIndex };
                return;
            }
            logicalLines.push({ text: trimmedLine, lineIndex, isUnterminated: false });
        });

        if (open) {
            logicalLines.push({ text: open.parts.join(' '), lineIndex: open.lineIndex, isUnterminated: true });
        }
        return logicalLines;
    }

    /**
     * Compara una línea contra todas las reglas en orden.
     * Devuelve la primera que coincida, o tipo UNKNOWN si ninguna aplica.
     */
    #matchSingleLine(trimmedLine: string, lineIndex: number): MatchedInstruction {
        for (const parseRule of PARSE_RULES) {
            const match = trimmedLine.match(parseRule.regex);
            if (!match) continue;
            return parseRule.build(unescapeTextGroups(match.groups ?? {}), lineIndex);
        }

        return { type: 'UNKNOWN', raw: trimmedLine, line: lineIndex };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PASE 2 — Compilación de bloques condicionales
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
     */
    #compileConditionalBlocks(matchedInstructions: MatchedInstruction[]): Instruction[] {
        const compiledOutput: Instruction[]          = [];
        const pendingJumpsStack: ConditionalFrame[] = [];

        for (const instruction of matchedInstructions) {

            if (instruction.type === 'IF_FLAG' || instruction.type === 'IF_SCORE' || instruction.type === 'IF_INVENTORY') {
                const conditionalJump: CondJumpInstruction = {
                    type:        'COND_JUMP',
                    condition:   instruction,
                    targetIndex: -1, // se rellena al encontrar ELSE o ENDIF
                    line:        instruction.line,
                };
                pendingJumpsStack.push({ pendingJump: conditionalJump, hasElse: false });
                compiledOutput.push(conditionalJump);

            } else if (instruction.type === 'ELSE') {
                const currentFrame = pendingJumpsStack[pendingJumpsStack.length - 1];
                if (!currentFrame) {
                    console.error(`[Parser] ELSE sin IF en línea ${instruction.line + 1}`);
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
                const currentFrame = pendingJumpsStack.pop();
                if (!currentFrame) {
                    console.error(`[Parser] ENDIF sin IF en línea ${instruction.line + 1}`);
                    continue;
                }

                // El último jump pendiente apunta al índice actual (tras el ENDIF)
                currentFrame.pendingJump.targetIndex = compiledOutput.length;
                // ENDIF no emite instrucción — se elimina del output

            } else {
                compiledOutput.push(instruction);
            }
        }

        if (pendingJumpsStack.length > 0) {
            console.error(`[Parser] ${pendingJumpsStack.length} bloque(s) if sin cerrar con endif.`);
        }

        return compiledOutput;
    }
}
