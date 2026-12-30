// src/core/lang/format.ts
//
// Escribe Koedan en su forma canónica a partir de los campos (DRM-109).
// Es el único sitio que sabe dónde va cada palabra: el editor nunca monta
// texto de guion por su cuenta.

import { isScreenEffect, TRANSITIONS } from '../parser/transitions.ts';
import type { MatchedInstruction, Statement } from '../parser/Parser.ts';

/** Campos de una instrucción como texto. Un campo vacío o ausente se omite. */
export type Values = Record<string, string | undefined>;

export const INDENT = '    ';

/** Escapa un texto para ponerlo entre comillas. */
export function escapeText(text: string): string {
    return text.replace(/["\\]/g, '\\$&');
}

const quote = (text = '') => `"${escapeText(text)}"`;

/** Una nota entre rayas es un título: `# ── La llegada ──`. Sin nada escrito, el cursor va en medio. */
export const EMPTY_TITLE = '──  ──';

/** Dónde empieza y acaba lo escrito en un título; null si la nota no lo es. Una raya suelta tampoco. */
export function titleSpan(note: string): { from: number; to: number } | null {
    if (isRule(note)) return null;
    const match = /^([=─═-]{2,} ?)(.*?)( ?[=─═-]{2,})?$/.exec(note);
    return match && { from: match[1].length, to: match[1].length + match[2].length };
}

/** Solo una raya de adorno: `# ─────`. */
export const isRule = (note: string) => /^[=─═-]{2,}$/.test(note);

/** `500ms` y `0.50s` → `0.5s`; una duración sin unidad son segundos. */
export function canonicalDuration(time: string | undefined): string {
    const match = /^(\d+(?:\.\d+)?)(ms|s)?$/.exec(time?.trim() ?? '');
    if (!match) return time ?? '';
    return `${match[2] === 'ms' ? Number(match[1]) / 1000 : Number(match[1])}s`;
}

/** Une las partes que tienen algo. */
const words = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

const timing = ({ time, ease, nowait }: Values) =>
    words(time && canonicalDuration(time), ease, nowait && 'nowait');
const entrance = ({ effect, side }: Values) => words(effect,
    (effect === 'slide' || (effect === 'sweep' && (side === 'left' || side === 'right'))) && side);

/** Detalles de una transición de pantalla: solo los que ese efecto usa. */
const screen = ({ effect, side, at }: Values) => {
    if (!isScreenEffect(effect)) return '';
    const uses = TRANSITIONS[effect];
    return words(uses.side && side, uses.at && at && `at ${at}`);
};

/** Un tinte sin color no dice nada: al elegirlo en el editor empieza por este, de noche. */
const TINT = '#304080';

/** `valeria:triste`, o solo `valeria`. */
const pose = (actor = '', alias?: string) => (alias ? `${actor}:${alias}` : actor);

type Writer = (values: Values) => string;

const shake: Writer = (v) => words(`camera shake ${canonicalDuration(v.time)}`, v.intensity, v.nowait && 'nowait');

/** Valor de un dato: con comillas solo si las necesita. */
const flagValue = (value = '') => (/^(?:-?\d+(?:\.\d+)?|(?!(?:and|or|not)$)\w+)$/.test(value.trim()) ? value.trim() : quote(value));

/** Cuándo se ofrece una opción: con un dato, un objeto, unos puntos o varias cosas. */
export type OptionIf = 'flag' | 'item' | 'score' | 'test';
const OPTION_IF: Record<OptionIf, Writer> = {
    flag:  (v) => `flag.${v.key} ${v.op} ${flagValue(v.value)}`,
    item:  (v) => `inventory.has ${v.item}`,
    score: (v) => `score ${v.op} ${v.value}`,
    test:  (v) => v.when!,
};
export const TEST_EXAMPLE = 'flag.uno and flag.dos';
/** Para que sea válida desde que se elige la condición. */
const OPTION_DEFAULTS: Record<OptionIf, Values> = {
    flag: { key: 'nombre', op: '==', value: 'true' }, item: { item: 'objeto' }, score: { op: '>=', value: '50' },
    test: { when: TEST_EXAMPLE },
};

const WRITERS: Record<Exclude<MatchedInstruction['type'], 'UNKNOWN'> | 'COMMENT', Writer> = {
    COMMENT:   (v) => `# ${v.text ?? ''}`,
    DIALOGUE:  (v) => words(`${v.actor}:${v.pose}`, quote(v.text), v.vo && `[${v.vo}]`),
    NARRATE:   (v) => words('narrate', quote(v.text)),
    TEXT_MODE: (v) => `mode ${v.mode}`,
    NVL_CLEAR: () => 'nvl clear',

    PAWN_LOAD:   (v) => `pawn ${v.names}`,
    SPRITE_SHOW: (v) => words(`show ${v.actor}:${v.pose} at ${v.slot}`, entrance(v), timing(v)),
    SPRITE_HIDE: (v) => words(`hide ${v.actor}`, entrance(v), timing(v)),
    SPRITE_MOVE: (v) => words(`move ${v.actor}`, v.slot && `to ${v.slot}`, v.scale && `scale ${v.scale}`,
        v.flip && 'flip', v.order, timing(v)),

    BG_CHANGE: (v) => words(`bg.set ${v.target}`, v.effect || (v.time && 'fade'), screen(v), timing({ ...v, ease: undefined })),
    CG_SHOW:   (v) => words(`cg show ${v.cgId}`, v.effect || (v.time && 'fade'), screen(v), timing({ ...v, ease: undefined })),
    CG_HIDE:   (v) => words('cg hide', v.effect || (v.time && 'fade'), screen(v), timing({ ...v, ease: undefined })),
    FILTER:    (v) => words(`filter ${v.kind}`, v.kind === 'tint' && (v.color || TINT), v.layer, v.time && canonicalDuration(v.time)),
    CUSTOM:    (v) => words(`run ${v.name}`, v.args?.trim().replace(/\s*\n\s*/g, ' ')),
    VIDEO:     (v) => words(`video ${v.video}`, v.vol),
    BG_MOTION: (v) => `bg.motion ${v.motion}`,
    FRAME:     (v) => words(`frame ${v.style}`, v.time && canonicalDuration(v.time)),
    MOOD:      (v) => words(`mood ${v.mood}`, v.time && canonicalDuration(v.time)),

    WEATHER:   (v) => words(`weather ${v.kind}`, v.kind !== 'off' && v.amount, v.time && canonicalDuration(v.time)),

    CARD:       (v) => words(`card ${v.actor}`, timing({ ...v, ease: undefined })),
    CARD_PLACE: (v) => words(`card place ${v.place}`, timing({ ...v, ease: undefined })),
    REVEAL:     (v) => `reveal ${v.actor}.${v.fact}`,

    AUDIO:     (v) => words(`audio.${v.audioType} ${v.action || 'play'}[${v.param}]`, v.vol, v.time && `fade ${canonicalDuration(v.time)}`),
    AUDIO_STOP: (v) => words(`audio.${v.audioType} stop${v.param ? `[${v.param}]` : ''}`, v.time && canonicalDuration(v.time)),

    CAMERA_ZOOM:  (v) => words(`camera zoom ${v.zoom}`, v.target && `at ${v.target}`, timing(v)),
    CAMERA_PAN:   (v) => words(`camera pan to ${v.x} ${v.y}`, timing(v)),
    CAMERA_ROLL:  (v) => words(`camera roll ${v.degrees}`, timing(v)),
    CAMERA_SHAKE: shake,
    CAMERA_RESET: (v) => words('camera reset', timing(v)),
    PARALLEL:     () => 'parallel',
    END:          () => 'end',

    FX_SHAKE:    shake, // forma antigua
    FX_FLASH:    (v) => `fx flash ${v.color} ${canonicalDuration(v.duration)}`,
    FX_VIGNETTE: (v) => `fx vignette ${v.state}`,
    FX_SPLAT:    (v) => words(`fx splat ${v.kind}`, v.amount, v.time && canonicalDuration(v.time)),

    WAIT:   (v) => `wait ${canonicalDuration(v.duration)}`,
    PUZZLE: (v) => `puzzle ${v.puzzleId} pass:${quote(v.passText)} fail:${quote(v.failText)}`,
    GOTO:   (v) => words(`goto ${v.target}`, v.effect && words(
        v.effect === 'black' || v.effect === 'white' ? `fade:${v.effect}` : v.effect, screen(v), v.time && canonicalDuration(v.time))),

    ACT:    (v) => `act ${quote(v.title)}`,
    ENDING: (v) => words('ending', v.id),

    SET_FLAG:         (v) => `set flag.${v.key} = ${flagValue(v.value)}`,
    ADD_VALUE:        (v) => `set ${v.key ? `flag.${v.key}` : v.counter} ${v.op} ${v.amount}`,
    INPUT:            (v) => words(`input flag.${v.key} ${quote(v.text)}`, v.fallback && `default:${quote(v.fallback)}`),
    INVENTORY_ADD:    (v) => `set inventory.add ${v.item}`,
    INVENTORY_REMOVE: (v) => `set inventory.remove ${v.item}`,
    COINS:            (v) => `coins +${v.amount}`,
    UNLOCK:           (v) => words(`unlock ${v.cgId}`, v.title && `title:${quote(v.title)}`),

    IF_FLAG:      (v) => `if flag.${v.key} ${v.op} ${flagValue(v.value)}`,
    IF_SCORE:     (v) => `if score ${v.op} ${v.value}`,
    IF_INVENTORY: (v) => `if inventory.has ${v.item}`,
    IF_TEST:      (v) => `if ${v.when}`,
    ELIF:         (v) => `elif ${v.when}`,
    CHOICE:       () => 'choice',
    OPTION:       (v) => words(`option ${quote(v.text)}`, v.if && `if ${OPTION_IF[v.if as OptionIf]({ ...OPTION_DEFAULTS[v.if as OptionIf], ...v })}`),
    ENDCHOICE:    () => 'endchoice',
    DUEL:         (v) => words(`duel ${pose(v.left, v.leftPose)} vs ${pose(v.right, v.rightPose)}`, v.time && canonicalDuration(v.time)),
    ROUND:        (v) => words('round', v.actor && pose(v.actor, v.pose), quote(v.text), v.time && canonicalDuration(v.time)),
    DUEL_OPTION:  (v) => words(`option ${quote(v.text)}`, v.ok && 'ok'),
    ENDDUEL:      () => 'endduel',
    HIT:          () => 'hit',
    MISS:         () => 'miss',
    POSES:        (v) => words('poses', v.actor, v.ok && `ok:${v.ok}`, v.fail && `fail:${v.fail}`),
    ELSE:         () => 'else',
    ENDIF:        () => 'endif',
};

export type WritableType = keyof typeof WRITERS;

/** Una línea de Koedan en forma canónica, sin sangría. */
export function formatInstruction(type: WritableType, values: Values): string {
    return WRITERS[type](values);
}

/** Los campos de una instrucción como texto: lo contrario de `formatInstruction`. */
export function valuesOf(instruction: Statement['instruction']): Values {
    const values: Values = {};
    for (const [key, value] of Object.entries(instruction)) {
        if (key === 'type' || key === 'line' || key === 'children' || key === 'rounds' || key === 'poses' || key === 'before' || key === 'test' || value === undefined || value === false) continue;
        values[key] = Array.isArray(value) ? value.join(', ') : String(value);
    }
    if (instruction.type === 'CHOICE') return {};
    if (instruction.type === 'OPTION') {
        const { text, condition } = instruction;
        if (!condition) return { text };
        if (condition.type === 'IF_TEST') return { text, if: 'test', when: condition.when };
        const { type, line: _line, ...data } = condition;
        return { text, if: ({ IF_FLAG: 'flag', IF_INVENTORY: 'item', IF_SCORE: 'score' } as const)[type], ...data };
    }
    if (instruction.type === 'FX_SHAKE') return { time: values.duration };
    return values;
}

/**
 * Da a un guion su forma canónica: sangría, espacios y variantes antiguas.
 * No toca textos de varias líneas, notas, líneas vacías ni lo que no entiende.
 */
export function formatScript(source: string, statements: Statement[]): string {
    const lines = source.split('\n');
    for (const { instruction, from, to, line, endLine, depth } of statements) {
        const canonical = instruction.type === 'UNKNOWN' || instruction.type === 'COMMENT' || endLine > line
            ? source.slice(from, to).split('\n')[0]
            : formatInstruction(instruction.type, valuesOf(instruction));
        lines[line] = INDENT.repeat(depth) + canonical;
    }
    return lines.map((line) => line.trimEnd()).join('\n');
}
