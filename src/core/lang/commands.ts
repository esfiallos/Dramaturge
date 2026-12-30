// src/core/lang/commands.ts
//
// Catálogo de comandos para el guionista: cómo se llaman, qué datos piden y
// qué hace cada uno. De aquí salen los botones, el menú «/» y las fichas del
// editor. Añadir un comando al lenguaje incluye añadirlo aquí.

import { AUDIO_FADE } from '../audio.ts';
import { testText } from '../conditions.ts';
import { parseTest } from '../parser/conditionParser.ts';
import { storyCommand } from '../storyCommands.ts';
import { SLOT_X } from '../stagePosition.ts';
import { plainText } from '../markup.ts';
import { TIMING } from '../../modules/stage/presets.ts';
import { isScreenEffect, TRANSITIONS, type ScreenEffect } from '../parser/transitions.ts';
import type { Statement } from '../parser/Parser.ts';
import { EMPTY_TITLE, formatInstruction, INDENT, TEST_EXAMPLE, titleSpan, type Values, type WritableType } from './format.ts';

export type Group = 'text' | 'actor' | 'scene' | 'camera' | 'audio' | 'puzzle' | 'logic' | 'note';

/** De dónde salen los valores posibles de un campo. */
export type FieldKind =
    | 'actor' | 'pose' | 'background' | 'music' | 'sound' | 'puzzle' | 'scene' | 'transition'
    | 'position' | 'target' | 'choice' | 'toggle' | 'duration' | 'number' | 'line' | 'text' | 'name' | 'voice' | 'cast' | 'place' | 'fact' | 'cg' | 'ending' | 'video' | 'color' | 'command' | 'item';

export interface Field {
    key: string;
    label: string;
    kind: FieldKind;
    help?: string;
    /** Puede quedar vacío: el motor usa su valor por defecto. */
    optional?: boolean;
    /** Lo que se muestra cuando está vacío. */
    placeholder?: string;
    options?: { value: string; label: string }[];
    min?: number;
    max?: number;
    step?: number;
    /** Se aplica al salir del campo: a medias querría decir otra cosa. */
    late?: boolean;
    /** En una pose, el campo que dice de quién es. Por defecto, `actor`. */
    of?: string;
    /** Solo se muestra si se cumple. */
    when?: (values: Values) => boolean;
}

/** Traduce los ID del guion a nombres legibles. */
export interface Names {
    actor(id: string): string;
    puzzle(id: string): string;
    scene(id: string): string;
    place(id: string): string;
    fact(actor: string, id: string): string;
    cg(id: string): string;
    ending(id: string): string;
    item(id: string): string;
}

export interface Command {
    id: string;
    type: WritableType;
    group: Group;
    label: string;
    /** Una frase: qué verá el jugador. */
    help: string;
    fields: Field[];
    /** Valores al insertarlo. */
    initial: Values;
    /** Resumen para leer el guion de un vistazo. */
    summary: (values: Values, names: Names) => string;
    /** Líneas que cierran un bloque. */
    closing?: WritableType[];
    /** Todo el bloque, si al insertarlo trae más que la apertura y el cierre. */
    block?: string[] | ((values: Values) => string[]);
    /** No se ofrece para insertar. */
    hidden?: boolean;
}

// ─── Campos que se repiten ────────────────────────────────────────────────────

const choice = (labels: Record<string, string>) =>
    Object.entries(labels).map(([value, label]) => ({ value, label }));
const seconds = (ms: number) => `${String(ms / 1000).replace('.', ',')} s`;

const SLOTS  = { left: 'Izquierda', center: 'Centro', right: 'Derecha' } as const;
const SIDES  = { left: 'izquierda', right: 'derecha', up: 'arriba', down: 'abajo' } as const;
const COLORS = { black: 'negro', white: 'blanco' } as const;
const FRAMES = { lace: 'Encaje', ornate: 'Ornamentado', torn: 'Papel rasgado', cinema: 'Bandas de cine' } as const;
const MOODS  = { joy: 'Felicidad', sadness: 'Tristeza', anxiety: 'Ansiedad' } as const;
const WEATHERS = { rain: 'Lluvia', fog: 'Niebla', snow: 'Nieve', embers: 'Brasas' } as const;
const LOOKS = { sepia: 'Sepia', desaturate: 'Sin color', tint: 'Teñido', glitch: 'Interferencias' } as const;
const LAYERS = { bg: 'el fondo', chars: 'los personajes' } as const;
const SPLATS = { ink: 'Tinta', blood: 'Sangre', mud: 'Barro', rain: 'Lluvia', petals: 'Pétalos' } as const;
const OPERATORS = { '==': 'es igual a', '!=': 'no es', '>': 'es mayor que', '<': 'es menor que', '>=': 'es al menos', '<=': 'es como mucho' } as const;

const ACTOR: Field = { key: 'actor', label: 'Personaje', kind: 'actor' };
const POSE:  Field = { key: 'pose', label: 'Pose', kind: 'pose' };

const DUEL_POSE = (key: string, of: string): Field => ({ key, of, label: 'Pose', kind: 'pose', optional: true, placeholder: 'La que tenga' });

const duration = (ms: number): Field => ({
    key: 'time', label: 'Duración', kind: 'duration', optional: true, placeholder: `Normal (${seconds(ms)})`,
});
const CARD_TIME: Field = { key: 'time', label: 'Se ve durante', kind: 'duration', optional: true, placeholder: 'Según el texto' };
const NOWAIT: Field = {
    key: 'nowait', label: 'Seguir sin esperar', kind: 'toggle', optional: true,
    help: 'La historia continúa mientras ocurre, sin retirar el cuadro de texto.',
};
/** Entrada poco a poco de una música o un sonido. */
const FADE: Field = { key: 'time', label: 'Fundido', kind: 'duration', optional: true, placeholder: 'Entra de golpe' };
const EASE: Field = {
    key: 'ease', label: 'Ritmo', kind: 'choice', optional: true, placeholder: 'Suave al empezar y al terminar',
    options: choice({ linear: 'Constante', 'ease-in': 'Arranca despacio', 'ease-out': 'Frena al llegar' }),
};
const entranceFields = (going: boolean): Field[] => [
    {
        key: 'effect', label: 'Animación', kind: 'choice', optional: true, placeholder: 'Fundido',
        options: choice({
            slide: going ? 'Sale por un lado' : 'Entra por un lado', zoom: going ? 'Se encoge' : 'Crece',
            silhouette: going ? 'Se vuelve sombra' : 'Sombra que toma color',
            orbs: going ? 'Se deshace en esferas de luz' : 'Esferas de luz que lo forman',
            sweep: going ? 'Algo cruza y se lo lleva' : 'Algo cruza y lo descubre',
            paper: going ? 'Gira como un recorte de papel y desaparece' : 'Gira como un recorte de papel', none: 'Sin animación',
        }),
    },
    {
        key: 'side', label: 'Lado', kind: 'choice', optional: true, placeholder: 'El más cercano',
        options: choice({ left: 'Izquierda', right: 'Derecha', up: 'Arriba', down: 'Abajo' }),
        when: (values) => values.effect === 'slide',
    },
    {
        key: 'side', label: 'Viene desde', kind: 'choice', optional: true, placeholder: 'El lado más cercano',
        options: choice({ left: 'Izquierda', right: 'Derecha' }),
        when: (values) => values.effect === 'sweep',
    },
    // La duración normal depende de la animación.
    { ...duration(going ? TIMING.exit : TIMING.enter), when: ({ effect }) => effect !== 'orbs' && effect !== 'sweep' && effect !== 'paper' },
    { ...duration(TIMING.orbs), when: ({ effect }) => effect === 'orbs' },
    { ...duration(TIMING.sweep), when: ({ effect }) => effect === 'sweep' },
    { ...duration(TIMING.paper), when: ({ effect }) => effect === 'paper' },
];
const SCREEN_EFFECTS = {
    iris: 'Iris: un círculo se cierra y se abre', wipe: 'Cortinilla: una línea trae lo nuevo',
    clock: 'Reloj: una aguja da la vuelta', burn: 'Película quemada',
    slash: 'Tajo: un corte separa la imagen', shards: 'Cristal: la imagen se rompe', lines: 'Líneas de velocidad',
    eyes: 'Párpados: los ojos se cierran y se abren', whip: 'Latigazo: la cámara sale disparada',
} as const satisfies Record<ScreenEffect, string>;
/** Tapan la pantalla y la descubren: su duración es la de cada mitad. */
const HALVES: readonly ScreenEffect[] = ['iris', 'lines', 'eyes'];
/** Lo que piden las transiciones de pantalla, en `bg.set` y `goto`. */
const SCREEN_FIELDS: Field[] = [
    {
        key: 'side', label: 'Viene desde', kind: 'choice', optional: true, placeholder: 'Izquierda',
        options: choice({ left: 'Izquierda', right: 'Derecha', up: 'Arriba', down: 'Abajo' }), when: ({ effect }) => isScreenEffect(effect) && TRANSITIONS[effect].side,
    },
    { key: 'at', label: 'Centrado en', kind: 'target', optional: true, placeholder: 'El centro', when: ({ effect }) => isScreenEffect(effect) && TRANSITIONS[effect].at },
    ...(Object.keys(TRANSITIONS) as ScreenEffect[]).map((name) => ({
        ...duration(TIMING[name]), ...(HALVES.includes(name) && { label: 'Cada mitad' }), when: ({ effect }: Values) => effect === name,
    })),
];
/** Transición, su duración y sus detalles, para lo que cambia toda la imagen. */
const CHANGE_FIELDS: Field[] = [
    { key: 'effect', label: 'Transición', kind: 'transition', optional: true, placeholder: 'Fundido', options: choice({ page: 'Pasar la página', ...SCREEN_EFFECTS, none: 'De golpe' }) },
    { ...duration(TIMING.background), when: ({ effect }) => effect !== 'none' && effect !== 'page' && !isScreenEffect(effect) },
    { ...duration(TIMING.page), when: ({ effect }) => effect === 'page' }, ...SCREEN_FIELDS, NOWAIT,
];
const FLAG_KEY: Field = { key: 'key', label: 'Dato', kind: 'name', help: 'Un nombre para recordarlo, sin espacios: miki_confio.' };
const FLAG_VALUE: Field = { key: 'value', label: 'Valor', kind: 'line', help: 'true (sí), false (no), un número o un texto.' };
const WHEN: Field = {
    key: 'when', label: 'Condición', kind: 'line', late: true,
    help: 'Une con and (y), or (o), not (no) y paréntesis: flag.dato, flag.dato == 3, score >= 50, coins > 0, inventory.has llave.',
};
const ADD_OP: Field = { key: 'op', label: 'Operación', kind: 'choice', options: choice({ '+=': 'Sumar', '-=': 'Restar' }) };
const OPERATOR: Field = { key: 'op', label: 'Comparación', kind: 'choice', options: choice(OPERATORS) };
const POINTS: Field = { key: 'value', label: 'Puntos', kind: 'number', step: 1 };
const ITEM: Field = { key: 'item', label: 'Objeto', kind: 'item', help: 'Se crean en su propia página, «Objetos».' };

// ─── Piezas de los resúmenes ──────────────────────────────────────────────────

const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
const place = (slot = '') => (SLOTS as Record<string, string>)[slot]?.toLowerCase() ?? `${Math.round(Number(slot) * 100)} %`;
const time  = (value?: string) => value && value.replace(/ms$/, ' ms').replace(/(\d)s$/, '$1 s').replace('.', ',');
const fadeOf = (v: Values) => v.time && `fundido de ${time(v.time)}`;
const EFFECT_NAMES: Record<string, string> = {
    fade: 'fundido', dissolve: 'fundido', slide: 'desliza', zoom: 'zoom', silhouette: 'sombra', orbs: 'esferas de luz', sweep: 'barrido', paper: 'recorte de papel', page: 'pasa la página', none: 'sin animación',
    iris: 'iris', wipe: 'cortinilla', clock: 'reloj', burn: 'película quemada',
    slash: 'tajo', shards: 'cristal roto', lines: 'líneas de velocidad', eyes: 'párpados', whip: 'latigazo', black: 'fundido a negro', white: 'fundido a blanco',
};
const centered = (v: Values, names: Names) => v.at && `en ${v.at in SLOT_X || !Number.isNaN(Number(v.at)) ? place(v.at) : names.actor(v.at)}`;
const effect = (v: Values) => v.effect && [EFFECT_NAMES[v.effect] ?? v.effect, v.side && SIDES[v.side as keyof typeof SIDES]].filter(Boolean).join(' ');
const tail   = (v: Values) => join(time(v.time), v.nowait && 'sin esperar');
const flagText = (value = '') => (value === 'true' ? 'sí' : value === 'false' ? 'no' : value);
/** Una condición compuesta en palabras; si está mal escrita, tal cual. */
const whenText = ({ when = '' }: Values) => {
    const { test } = parseTest(when);
    if (!test) return when;
    return testText(test, (leaf) => {
        if (leaf.type === 'FLAG_ON') return leaf.key;
        if (leaf.type === 'IF_INVENTORY') return `lleva ${leaf.item}`;
        const name = leaf.type === 'IF_FLAG' ? leaf.key : leaf.type === 'IF_SCORE' ? 'el puntaje' : 'las monedas';
        return `${name} ${leaf.type === 'IF_COINS' ? COINS_ARE[leaf.op] : OPERATORS[leaf.op]} ${flagText(leaf.value)}`;
    });
};
const COINS_ARE = { '==': 'son', '!=': 'no son', '>': 'son más de', '<': 'son menos de', '>=': 'son al menos', '<=': 'son como mucho' } as const;

// ─── Catálogo ─────────────────────────────────────────────────────────────────

export const COMMANDS: Command[] = [
    // ── Texto ──
    {
        id: 'dialogue', type: 'DIALOGUE', group: 'text', label: 'Diálogo', help: 'Un personaje habla.',
        fields: [
            { ...ACTOR, label: 'Quién habla' }, POSE,
            { key: 'vo', label: 'Voz', kind: 'voice', optional: true, placeholder: 'sin voz' },
        ],
        initial: { actor: '', pose: '', text: '' },
        summary: (v, names) => names.actor(v.actor!),
    },
    {
        id: 'narrate', type: 'NARRATE', group: 'text', label: 'Narración', help: 'Texto sin personaje, en el centro.',
        fields: [], initial: { text: '' }, summary: () => 'Narración',
    },
    {
        id: 'text-mode', type: 'TEXT_MODE', group: 'text', label: 'Texto a página completa', help: 'Las líneas se acumulan en una página, como en un libro, hasta que vuelvas al cuadro o cambie la escena con fundido.',
        fields: [{ key: 'mode', label: 'Cómo se lee', kind: 'choice', options: choice({ nvl: 'Página completa', screen: 'Directo sobre la escena', adv: 'Volver al cuadro' }) }],
        initial: { mode: 'nvl' }, summary: (v) => (v.mode === 'nvl' ? 'Texto a página completa' : v.mode === 'screen' ? 'Texto directo sobre la escena' : 'Vuelve el cuadro de texto'),
    },
    {
        id: 'page', type: 'NVL_CLEAR', group: 'text', label: 'Página en blanco', help: 'Con el texto a página completa, empieza otra página. Si la página se llena, pasa sola.',
        fields: [], initial: {}, summary: () => 'Página en blanco',
    },

    // ── Personajes ──
    {
        id: 'show', type: 'SPRITE_SHOW', group: 'actor', label: 'Entra personaje',
        help: 'Aparece en escena. Si ya estaba, se desplaza y cambia de pose.',
        fields: [ACTOR, POSE, { key: 'slot', label: 'Dónde', kind: 'position' }, ...entranceFields(false), NOWAIT],
        initial: { actor: '', pose: '', slot: 'center' },
        summary: (v, names) => join(`Entra ${names.actor(v.actor!)} (${v.pose})`, place(v.slot), effect(v), tail(v)),
    },
    {
        id: 'hide', type: 'SPRITE_HIDE', group: 'actor', label: 'Sale personaje', help: 'Se va de la escena.',
        fields: [ACTOR, ...entranceFields(true), NOWAIT],
        initial: { actor: '' },
        summary: (v, names) => join(`Sale ${names.actor(v.actor!)}`, effect(v), tail(v)),
    },
    {
        id: 'move', type: 'SPRITE_MOVE', group: 'actor', label: 'Mover personaje',
        help: 'Cambia de sitio, de tamaño o se da la vuelta.',
        fields: [
            ACTOR,
            { key: 'slot', label: 'Hasta', kind: 'position', optional: true, placeholder: 'Donde está' },
            { key: 'scale', label: 'Tamaño', kind: 'number', optional: true, placeholder: 'Sin cambio', min: 0.3, max: 3, step: 0.05, help: '1 es el normal; 1,2 lo acerca.' },
            { key: 'flip', label: 'Darse la vuelta', kind: 'toggle', optional: true },
            { key: 'order', label: 'Profundidad', kind: 'choice', optional: true, placeholder: 'Sin cambio', options: choice({ front: 'Delante de los demás', back: 'Detrás de los demás' }) },
            duration(TIMING.move), EASE, NOWAIT,
        ],
        initial: { actor: '', slot: 'center' },
        summary: (v, names) => join(`Se mueve ${names.actor(v.actor!)}`, v.slot && place(v.slot), v.scale && `tamaño ${v.scale.replace('.', ',')}`,
            v.flip && 'se da la vuelta', v.order && (v.order === 'front' ? 'delante' : 'detrás'), tail(v)),
    },
    {
        id: 'card', type: 'CARD', group: 'actor', label: 'Presentar personaje',
        help: 'Una tarjeta con su nombre y su título. Desde entonces su ficha se puede leer en la pausa.',
        fields: [ACTOR, CARD_TIME, NOWAIT], initial: { actor: '' },
        summary: (v, names) => join(`Presenta a ${names.actor(v.actor!)}`, tail(v)),
    },
    {
        id: 'reveal', type: 'REVEAL', group: 'actor', label: 'Descubrir un dato', help: 'Lo añade a la ficha del personaje y avisa al jugador.',
        fields: [ACTOR, { key: 'fact', label: 'Dato', kind: 'fact', help: 'Los datos se escriben en Personajes, en su ficha.' }], initial: { actor: '', fact: '' },
        summary: (v, names) => `Descubre de ${names.actor(v.actor!)}: ${names.fact(v.actor!, v.fact!)}`,
    },
    {
        id: 'pawn', type: 'PAWN_LOAD', group: 'actor', label: 'Reparto', hidden: true,
        help: 'Quién participa en la escena. Quien habla o entra se añade solo.',
        fields: [{ key: 'names', label: 'Personajes', kind: 'cast' }], initial: { names: '' },
        summary: (v, names) => `Reparto: ${v.names!.split(',').map((id) => names.actor(id.trim())).join(', ')}`,
    },

    // ── Escena ──
    {
        id: 'background', type: 'BG_CHANGE', group: 'scene', label: 'Fondo', help: 'Cambia el lugar.',
        fields: [
            { key: 'target', label: 'Fondo', kind: 'background' }, ...CHANGE_FIELDS,
        ],
        initial: { target: '' },
        summary: (v, names) => join(`Fondo: ${v.target}`, effect(v), centered(v, names), tail(v)),
    },
    {
        id: 'motion', type: 'BG_MOTION', group: 'scene', label: 'Fondo vivo', help: 'El fondo se mueve despacio hasta que lo detengas o cambie la escena con fundido.',
        fields: [{ key: 'motion', label: 'Movimiento', kind: 'choice', options: choice({ drift: 'Deriva lenta', sway: 'Vaivén, como en un barco', off: 'Detenerlo' }) }],
        initial: { motion: 'drift' },
        summary: (v) => (v.motion === 'off' ? 'El fondo se detiene' : `Fondo vivo: ${v.motion === 'sway' ? 'vaivén' : 'deriva lenta'}`),
    },
    {
        id: 'place', type: 'CARD_PLACE', group: 'scene', label: 'Presentar lugar', help: 'Una tarjeta con el nombre del lugar y una frase.',
        fields: [{ key: 'place', label: 'Lugar', kind: 'place', help: 'Los lugares se escriben en su propia página, «Lugares».' }, CARD_TIME, NOWAIT], initial: { place: '' },
        summary: (v, names) => join(`Presenta el lugar: ${names.place(v.place!)}`, tail(v)),
    },
    {
        id: 'frame', type: 'FRAME', group: 'scene', label: 'Marco', help: 'Rodea la escena hasta que lo quites o cambie la escena con fundido.',
        fields: [{ key: 'style', label: 'Marco', kind: 'choice', options: choice({ ...FRAMES, off: 'Quitarlo' }) }, duration(TIMING.frame)],
        initial: { style: 'lace' },
        summary: (v) => join(v.style === 'off' ? 'Quita el marco' : `Marco: ${FRAMES[v.style as keyof typeof FRAMES]?.toLowerCase()}`, time(v.time)),
    },
    {
        id: 'mood', type: 'MOOD', group: 'scene', label: 'Emoción', help: 'Cambia la luz y el pulso de la escena hasta que la quites o cambie la escena con fundido.',
        fields: [{ key: 'mood', label: 'Emoción', kind: 'choice', options: choice({ ...MOODS, off: 'Volver a la calma' }) }, { ...duration(TIMING.mood), label: 'Tarda en notarse' }],
        initial: { mood: 'joy' },
        summary: (v) => join(v.mood === 'off' ? 'Vuelve la calma' : `Emoción: ${MOODS[v.mood as keyof typeof MOODS]?.toLowerCase()}`, time(v.time)),
    },
    {
        id: 'weather', type: 'WEATHER', group: 'scene', label: 'Clima', help: 'Lluvia, niebla, nieve o brasas delante de la escena hasta que lo quites o cambie la escena con fundido.',
        fields: [
            { key: 'kind', label: 'Clima', kind: 'choice', options: choice({ ...WEATHERS, off: 'Despejar' }) },
            { key: 'amount', label: 'Intensidad', kind: 'number', optional: true, placeholder: 'Media (0,5)', min: 0, max: 1, step: 0.1, when: ({ kind }) => kind !== 'off' },
            { ...duration(TIMING.weather), label: 'Tarda en notarse' },
        ],
        initial: { kind: 'rain' },
        summary: (v) => join(v.kind === 'off' ? 'Se despeja' : WEATHERS[v.kind as keyof typeof WEATHERS], v.kind !== 'off' && v.amount && `intensidad ${v.amount.replace('.', ',')}`, time(v.time)),
    },
    {
        id: 'splat', type: 'FX_SPLAT', group: 'scene', label: 'Mancha', help: 'Algo salpica la pantalla, escurre y se va. No tapa el cuadro de texto ni detiene la historia.',
        fields: [
            { key: 'kind', label: 'De qué', kind: 'choice', options: choice(SPLATS) },
            { key: 'amount', label: 'Cantidad', kind: 'number', optional: true, placeholder: 'Media (0,5)', min: 0, max: 1, step: 0.1, help: '0 son unas gotas; 1 cubre casi todo.' },
            { ...duration(TIMING.splat), label: 'Se ve durante' },
        ],
        initial: { kind: 'ink' },
        summary: (v) => join(`Mancha de ${SPLATS[v.kind as keyof typeof SPLATS]?.toLowerCase()}`, v.amount && `cantidad ${v.amount.replace('.', ',')}`, time(v.time)),
    },
    {
        id: 'wait', type: 'WAIT', group: 'scene', label: 'Pausa', help: 'Un silencio, sin cuadro de texto.',
        fields: [{ key: 'duration', label: 'Duración', kind: 'duration' }], initial: { duration: '1s' },
        summary: (v) => `Pausa · ${time(v.duration)}`,
    },
    {
        id: 'flash', type: 'FX_FLASH', group: 'scene', label: 'Destello', help: 'La pantalla se llena de color un instante.',
        fields: [{ key: 'color', label: 'Color', kind: 'choice', options: choice({ white: 'Blanco', black: 'Negro' }) }, { key: 'duration', label: 'Duración', kind: 'duration' }],
        initial: { color: 'white', duration: '0.5s' },
        summary: (v) => join(`Destello ${COLORS[v.color as keyof typeof COLORS]}`, time(v.duration)),
    },
    {
        id: 'vignette', type: 'FX_VIGNETTE', group: 'scene', label: 'Bordes oscuros', help: 'Oscurece los bordes para dar tensión.',
        fields: [{ key: 'state', label: 'Estado', kind: 'choice', options: choice({ on: 'Poner', off: 'Quitar' }) }],
        initial: { state: 'on' },
        summary: (v) => (v.state === 'on' ? 'Bordes oscuros' : 'Quita los bordes oscuros'),
    },
    {
        id: 'picture', type: 'CG_SHOW', group: 'scene', label: 'Ilustración', help: 'Llena la pantalla con una ilustración, delante de los personajes, y la añade a la galería del jugador.',
        fields: [
            { key: 'cgId', label: 'Ilustración', kind: 'cg', help: 'Las ilustraciones, con su título y su imagen, se añaden en «Galería».' }, ...CHANGE_FIELDS,
        ],
        initial: { cgId: '' }, summary: (v, names) => join(`Ilustración: ${names.cg(v.cgId!)}`, effect(v), centered(v, names), tail(v)),
    },
    {
        id: 'picture-hide', type: 'CG_HIDE', group: 'scene', label: 'Quitar la ilustración', help: 'Vuelve a verse la escena que había detrás.',
        fields: CHANGE_FIELDS, initial: {}, summary: (v, names) => join('Quita la ilustración', effect(v), centered(v, names), tail(v)),
    },
    {
        id: 'filter', type: 'FILTER', group: 'scene', label: 'Filtro', help: 'Cambia el color del fondo, de los personajes o de todo: un recuerdo, la noche, una señal que falla.',
        fields: [
            { key: 'kind', label: 'Filtro', kind: 'choice', options: choice({ ...LOOKS, off: 'Quitar' }) },
            { key: 'color', label: 'Color', kind: 'color', when: ({ kind }) => kind === 'tint' },
            { key: 'layer', label: 'Se aplica a', kind: 'choice', optional: true, placeholder: 'Toda la escena', options: choice({ bg: 'El fondo', chars: 'Los personajes' }) },
            { ...duration(TIMING.filter), label: 'Tarda en notarse' },
        ],
        initial: { kind: 'sepia' },
        summary: (v) => join(v.kind === 'off' ? 'Quita el filtro' : `Filtro: ${LOOKS[v.kind as keyof typeof LOOKS]?.toLowerCase()}`, v.kind === 'tint' && v.color,
            v.layer && `en ${LAYERS[v.layer as keyof typeof LAYERS]}`, time(v.time)),
    },
    {
        id: 'video', type: 'VIDEO', group: 'scene', label: 'Vídeo', help: 'Un vídeo a pantalla completa. La historia sigue cuando acaba o cuando el jugador lo salta.',
        fields: [
            { key: 'video', label: 'Vídeo', kind: 'video', help: 'Los vídeos, en WebM o MP4, van en public/assets/video/.' },
            { key: 'vol', label: 'Volumen', kind: 'number', optional: true, placeholder: 'Entero (1)', min: 0, max: 1, step: 0.1 },
        ],
        initial: { video: '' }, summary: (v) => join(`Vídeo: ${v.video}`, v.vol && `volumen ${v.vol.replace('.', ',')}`),
    },
    {
        id: 'custom', type: 'CUSTOM', group: 'scene', label: 'Comando propio', help: 'Algo que esta novela añade al motor.',
        fields: [
            { key: 'name', label: 'Comando', kind: 'command', help: 'Se programan en src/extensions/.' },
            { key: 'args', label: 'Datos', kind: 'text', optional: true, help: 'Los que pide el comando, separados por espacios. Con espacios o # dentro, entre comillas.' },
        ],
        initial: { name: '' }, summary: (v) => join(storyCommand(v.name!)?.label ?? `Comando: ${v.name}`, v.args),
    },
    {
        id: 'cg', type: 'UNLOCK', group: 'scene', label: 'Desbloquear ilustración', help: 'La añade a la galería del jugador sin enseñarla.',
        fields: [
            { key: 'cgId', label: 'Ilustración', kind: 'cg', help: 'Las ilustraciones, con su título y su imagen, se añaden en «Galería».' },
            // Forma antigua: ahora el título está en la galería.
            { key: 'title', label: 'Título si no está en la galería', kind: 'line', optional: true, when: ({ title }) => Boolean(title) },
        ],
        initial: { cgId: '' }, summary: (v, names) => `Desbloquea la ilustración: ${names.cg(v.cgId!)}`,
    },

    // ── Cámara ──
    {
        id: 'zoom', type: 'CAMERA_ZOOM', group: 'camera', label: 'Zoom', help: 'Acerca o aleja la cámara.',
        fields: [
            { key: 'zoom', label: 'Acercamiento', kind: 'number', min: 1, max: 4, step: 0.05, help: '1 es el plano general. Más, se acerca.' },
            { key: 'target', label: 'Hacia', kind: 'target', optional: true, placeholder: 'Donde ya mira' },
            duration(TIMING.camera), EASE, NOWAIT,
        ],
        initial: { zoom: '1.3', target: 'center' },
        summary: (v, names) => join(`Zoom ${v.zoom!.replace('.', ',')}`,
            v.target && `a ${v.target in SLOT_X || !Number.isNaN(Number(v.target)) ? place(v.target) : names.actor(v.target)}`, tail(v)),
    },
    {
        id: 'pan', type: 'CAMERA_PAN', group: 'camera', label: 'Desplazar cámara',
        help: 'Mira a otro punto. Solo se nota si antes hay zoom.',
        fields: [
            { key: 'x', label: 'Horizontal', kind: 'number', min: 0, max: 1, step: 0.05, help: '0 es la izquierda, 1 la derecha.' },
            { key: 'y', label: 'Vertical', kind: 'number', min: 0, max: 1, step: 0.05, help: '0 es arriba, 1 abajo.' },
            duration(TIMING.camera), EASE, NOWAIT,
        ],
        initial: { x: '0.3', y: '0.5' },
        summary: (v) => join(`La cámara mira a ${place(v.x)}, ${place(v.y)}`, tail(v)),
    },
    {
        id: 'roll', type: 'CAMERA_ROLL', group: 'camera', label: 'Inclinar cámara', help: 'Ladea la imagen (roll).',
        fields: [{ key: 'degrees', label: 'Grados', kind: 'number', min: -45, max: 45, step: 1, help: 'Negativo, hacia el otro lado. 0 la endereza.' }, duration(TIMING.camera), EASE, NOWAIT],
        initial: { degrees: '4' }, summary: (v) => join(`Inclina la cámara ${v.degrees}°`, tail(v)),
    },
    {
        id: 'shake', type: 'CAMERA_SHAKE', group: 'camera', label: 'Temblor', help: 'Sacude la imagen.',
        fields: [
            { key: 'time', label: 'Duración', kind: 'duration' },
            { key: 'intensity', label: 'Fuerza', kind: 'number', optional: true, placeholder: 'Media (0,5)', min: 0, max: 1, step: 0.1 }, NOWAIT,
        ],
        initial: { time: '0.4s' }, summary: (v) => join('Temblor', v.intensity && `fuerza ${v.intensity.replace('.', ',')}`, tail(v)),
    },
    {
        id: 'reset', type: 'CAMERA_RESET', group: 'camera', label: 'Restaurar cámara', help: 'Vuelve al plano general.',
        fields: [duration(TIMING.camera), EASE, NOWAIT], initial: {}, summary: (v) => join('Restaura la cámara', tail(v)),
    },

    // ── Sonido ──
    {
        id: 'music', type: 'AUDIO', group: 'audio', label: 'Música', help: 'Suena en bucle hasta que cambie o se pare. La anterior se funde con esta.',
        fields: [
            { key: 'param', label: 'Pista', kind: 'music' },
            { key: 'vol', label: 'Volumen', kind: 'number', optional: true, placeholder: 'Normal (0,5)', min: 0, max: 1, step: 0.05 },
            FADE,
        ],
        initial: { audioType: 'bgm', action: 'play', param: '' }, summary: (v) => join(`Música: ${v.param}`, v.vol && `volumen ${v.vol.replace('.', ',')}`, fadeOf(v)),
    },
    {
        id: 'music-stop', type: 'AUDIO_STOP', group: 'audio', label: 'Parar música', help: 'La música se apaga poco a poco.',
        fields: [duration(AUDIO_FADE.stopMusic)],
        initial: { audioType: 'bgm' }, summary: (v) => join('Para la música', tail(v)),
    },
    {
        id: 'sound', type: 'AUDIO', group: 'audio', label: 'Sonido', help: 'Suena una vez, o se repite como fondo: lluvia, un reloj. Puede haber varios a la vez.',
        fields: [
            { key: 'param', label: 'Sonido', kind: 'sound' },
            { key: 'action', label: 'Cuánto suena', kind: 'choice', options: choice({ play: 'Una vez', loop: 'Se repite hasta pararlo' }) },
            { key: 'vol', label: 'Volumen', kind: 'number', optional: true, placeholder: 'Normal (0,8)', min: 0, max: 1, step: 0.05 },
            FADE,
        ],
        initial: { audioType: 'se', action: 'play', param: '' }, summary: (v) => join(`${v.action === 'loop' ? 'Sonido en bucle' : 'Sonido'}: ${v.param}`, v.vol && `volumen ${v.vol.replace('.', ',')}`, fadeOf(v)),
    },
    {
        id: 'sound-stop', type: 'AUDIO_STOP', group: 'audio', label: 'Parar sonido', help: 'Calla un sonido o todos a la vez. La música sigue.',
        fields: [
            { key: 'param', label: 'Sonido', kind: 'sound', optional: true, placeholder: 'Todos' },
            duration(AUDIO_FADE.stopSound),
        ],
        initial: { audioType: 'se' }, summary: (v) => join(v.param ? `Para el sonido: ${v.param}` : 'Para todos los sonidos', tail(v)),
    },

    // ── Acertijo ──
    {
        id: 'puzzle', type: 'PUZZLE', group: 'puzzle', label: 'Acertijo', help: 'Abre un acertijo y espera a que se resuelva.',
        fields: [
            { key: 'puzzleId', label: 'Acertijo', kind: 'puzzle' },
            { key: 'passText', label: 'Si acierta, se narra', kind: 'text' },
            { key: 'failText', label: 'Si falla o lo deja, se narra', kind: 'text', help: 'En un acertijo de historia no se lee: hay que resolverlo.' },
        ],
        initial: { puzzleId: '', passText: 'Lo ha resuelto.', failText: 'No era eso.' },
        summary: (v, names) => `Acertijo ${v.puzzleId}: ${names.puzzle(v.puzzleId!)}`,
    },

    // ── Historia ──
    {
        id: 'choice', type: 'CHOICE', group: 'logic', label: 'Elección', help: 'El jugador elige entre varias opciones. Lo que hay bajo cada una ocurre solo si se elige.',
        fields: [], initial: {}, summary: () => 'El jugador elige',
        block: ['choice', `${INDENT}option "Primera opción"`, INDENT + INDENT, `${INDENT}option "Segunda opción"`, INDENT + INDENT, 'endchoice'],
    },
    {
        id: 'option', type: 'OPTION', group: 'logic', label: 'Opción', help: 'Lo que lee el jugador. Al quitarla se va también lo que lleva dentro.', hidden: true,
        fields: [
            { key: 'text', label: 'Texto', kind: 'line' },
            {
                key: 'if', label: 'Se ofrece', kind: 'choice', optional: true, placeholder: 'Siempre',
                options: choice({ flag: 'Si un dato lo cumple', item: 'Si lleva un objeto', score: 'Si tiene puntos', test: 'Si se cumplen varias cosas' }),
            },
            ...[FLAG_KEY, OPERATOR, FLAG_VALUE].map((field) => ({ ...field, when: (v: Values) => v.if === 'flag' })),
            { ...ITEM, when: (v) => v.if === 'item' },
            ...[OPERATOR, POINTS].map((field) => ({ ...field, when: (v: Values) => v.if === 'score' })),
            { ...WHEN, when: (v) => v.if === 'test' },
        ],
        initial: { text: 'Nueva opción' },
        summary: (v) => join(plainText(v.text ?? ''), v.if === 'flag' && `solo si ${v.key} ${OPERATORS[v.op as keyof typeof OPERATORS]} ${flagText(v.value)}`,
            v.if === 'item' && `solo si lleva ${v.item}`, v.if === 'score' && `solo si el puntaje ${OPERATORS[v.op as keyof typeof OPERATORS]} ${v.value}`,
            v.if === 'test' && `solo si ${whenText(v)}`),
    },
    { id: 'endchoice', type: 'ENDCHOICE', group: 'logic', label: 'Fin de la elección', help: 'A partir de aquí ocurre siempre, se elija lo que se elija.', fields: [], initial: {}, summary: () => 'Fin de la elección', hidden: true },
    {
        id: 'duel', type: 'DUEL', group: 'logic', label: 'Duelo rápido', help: 'Dos personajes frente a frente: hay que responder a tiempo a cada ronda. Se gana con más de la mitad: 2 de 3, 3 de 5. Si se pierde, el duelo empieza de nuevo.',
        fields: [
            { key: 'left', label: 'A la izquierda', kind: 'actor' }, DUEL_POSE('leftPose', 'left'),
            { key: 'right', label: 'A la derecha', kind: 'actor' }, DUEL_POSE('rightPose', 'right'),
            { key: 'time', label: 'Tiempo por ronda', kind: 'duration', optional: true, placeholder: `Normal (${seconds(TIMING.duel)})`, help: 'Cuenta desde que salen las opciones. El jugador puede pedir más tiempo en Ajustes.' },
        ],
        initial: { left: '', right: '', time: '4s' }, summary: (v, names) => join(`Duelo: ${names.actor(v.left!)} contra ${names.actor(v.right!)}`, v.time && time(v.time)),
        block: (v) => [formatInstruction('DUEL', v),
            ...['¡Va a por tu izquierda!', '¡Ahora por arriba!', '¡Último golpe!'].flatMap((text, i) => [`${INDENT}round "${text}"`,
                ...[['Esquivar', 'Bloquear'], ['Agacharse', 'Saltar'], ['Desarmar', 'Retroceder']][i].map((option, right) => `${INDENT}${INDENT}option "${option}"${right ? '' : ' ok'}`)]), 'endduel'],
    },
    {
        id: 'round', type: 'ROUND', group: 'logic', label: 'Ronda', help: 'El ataque que hay que leer. Da alguna pista de cuál es la respuesta.', hidden: true,
        fields: [
            { key: 'text', label: 'Lo que se lee', kind: 'line' },
            { key: 'actor', label: 'Ataca', kind: 'actor', optional: true, placeholder: 'Quien está a la derecha' },
            { ...DUEL_POSE('pose', 'actor'), when: (v) => Boolean(v.actor) },
            { key: 'time', label: 'Tiempo para responder', kind: 'duration', optional: true, placeholder: 'El del duelo' },
        ],
        initial: { text: '¡Otra vez!' }, summary: (v, names) => join(`Ronda: ${plainText(v.text ?? '')}`, v.actor && `ataca ${names.actor(v.actor)}`, v.time && time(v.time)),
    },
    {
        id: 'duel-option', type: 'DUEL_OPTION', group: 'logic', label: 'Respuesta', help: 'Lo que se puede hacer en esta ronda. En el juego salen en otro orden cada vez.', hidden: true,
        fields: [{ key: 'text', label: 'Texto', kind: 'line' }, { key: 'ok', label: 'Es la buena', kind: 'toggle', optional: true, help: 'Cada ronda necesita al menos una.' }],
        initial: { text: 'Nueva respuesta' }, summary: (v) => join(plainText(v.text ?? ''), v.ok && 'la buena'),
    },
    {
        id: 'poses', type: 'POSES', group: 'logic', label: 'Poses de éxito y fracaso', help: 'El gesto con que reacciona a cada ronda. Sin elegir ninguna, reacciona solo con el movimiento.', hidden: true,
        fields: [{ key: 'actor', label: 'Personaje', kind: 'actor' }, { ...DUEL_POSE('ok', 'actor'), label: 'Si le sale bien' }, { ...DUEL_POSE('fail', 'actor'), label: 'Si le sale mal' }],
        initial: { actor: '' }, summary: (v, names) => join(`Poses de ${names.actor(v.actor!)}`, v.ok && `bien: ${v.ok}`, v.fail && `mal: ${v.fail}`),
    },
    { id: 'hit', type: 'HIT', group: 'logic', label: 'Si acierta', help: 'Los diálogos y la narración de dentro solo se leen si se acierta la ronda.', fields: [], initial: {}, summary: () => 'Si acierta', hidden: true },
    { id: 'miss', type: 'MISS', group: 'logic', label: 'Si falla', help: 'Los diálogos y la narración de dentro solo se leen si se falla la ronda o se acaba el tiempo.', fields: [], initial: {}, summary: () => 'Si falla', hidden: true },
    { id: 'endduel', type: 'ENDDUEL', group: 'logic', label: 'Fin del duelo', help: 'Aquí se llega al ganar el duelo.', fields: [], initial: {}, summary: () => 'Fin del duelo', hidden: true },
    {
        id: 'if-flag', type: 'IF_FLAG', group: 'logic', label: 'Si… (dato)', help: 'Muestra una parte solo si un dato lo cumple.',
        fields: [FLAG_KEY, OPERATOR, FLAG_VALUE], initial: { key: 'nombre', op: '==', value: 'true' }, closing: ['ELSE', 'ENDIF'],
        summary: (v) => `Si ${v.key} ${OPERATORS[v.op as keyof typeof OPERATORS]} ${flagText(v.value)}`,
    },
    {
        id: 'if-item', type: 'IF_INVENTORY', group: 'logic', label: 'Si tiene un objeto', help: 'Muestra una parte solo si lleva el objeto.',
        fields: [ITEM], initial: { item: '' }, closing: ['ELSE', 'ENDIF'], summary: (v, names) => `Si lleva ${names.item(v.item!)}`,
    },
    {
        id: 'if-score', type: 'IF_SCORE', group: 'logic', label: 'Si tiene puntos', help: 'Según los puntos de los acertijos.',
        fields: [OPERATOR, POINTS],
        initial: { op: '>=', value: '50' }, closing: ['ELSE', 'ENDIF'],
        summary: (v) => `Si el puntaje ${OPERATORS[v.op as keyof typeof OPERATORS]} ${v.value}`,
    },
    {
        id: 'if-test', type: 'IF_TEST', group: 'logic', label: 'Si se cumplen varias cosas', help: 'Combina datos, objetos, puntos y monedas en una sola condición.',
        fields: [WHEN], initial: { when: TEST_EXAMPLE }, closing: ['ELSE', 'ENDIF'], summary: (v) => `Si ${whenText(v)}`,
    },
    {
        id: 'elif', type: 'ELIF', group: 'logic', label: 'Si no, pero sí…', help: 'Otro caso de una condición: se mira solo si no se cumplió lo anterior. Va antes de «Si no».',
        fields: [WHEN], initial: { when: 'flag.nombre' }, summary: (v) => `Si no, pero ${whenText(v)}`, hidden: true,
    },
    { id: 'else', type: 'ELSE', group: 'logic', label: 'Si no', help: 'Lo que ocurre cuando no se cumple.', fields: [], initial: {}, summary: () => 'Si no', hidden: true },
    { id: 'endif', type: 'ENDIF', group: 'logic', label: 'Fin de la condición', help: 'A partir de aquí ocurre siempre.', fields: [], initial: {}, summary: () => 'Fin de la condición', hidden: true },
    {
        id: 'parallel', type: 'PARALLEL', group: 'logic', label: 'A la vez', help: 'Lo de dentro empieza junto. Admite personajes, fondo, cámara, efectos y sonido.',
        fields: [], initial: {}, closing: ['END'], summary: () => 'A la vez',
    },
    { id: 'end', type: 'END', group: 'logic', label: 'Fin de «a la vez»', help: 'La historia sigue cuando todo termina.', fields: [], initial: {}, summary: () => 'Fin de «a la vez»', hidden: true },
    {
        id: 'flag', type: 'SET_FLAG', group: 'logic', label: 'Recordar un dato', help: 'Guarda algo que pasó, para usarlo después en una condición.',
        fields: [FLAG_KEY, FLAG_VALUE], initial: { key: 'nombre', value: 'true' }, summary: (v) => `Recuerda: ${v.key} = ${flagText(v.value)}`,
    },
    {
        id: 'add', type: 'ADD_VALUE', group: 'logic', label: 'Sumar a un dato', help: 'Lleva una cuenta: confianza, intentos. Si el dato no existía, empieza en 0.',
        fields: [FLAG_KEY, ADD_OP, { key: 'amount', label: 'Cuánto', kind: 'number', min: 0 }], initial: { key: 'nombre', op: '+=', amount: '1' },
        summary: (v) => `${v.op === '-=' ? 'Resta' : 'Suma'} ${v.amount} a ${v.key}`,
    },
    {
        id: 'count', type: 'ADD_VALUE', group: 'logic', label: 'Cambiar puntos o monedas', help: 'Suma o resta al puntaje o a las monedas. Nunca bajan de 0.',
        fields: [
            { key: 'counter', label: 'Qué', kind: 'choice', options: choice({ score: 'Puntos', coins: 'Monedas' }) },
            ADD_OP, { key: 'amount', label: 'Cuántos', kind: 'number', min: 0, step: 1 },
        ],
        initial: { counter: 'score', op: '+=', amount: '10' },
        summary: (v) => `${v.op === '-=' ? 'Resta' : 'Suma'} ${v.amount} ${v.counter === 'coins' ? (v.amount === '1' ? 'moneda' : 'monedas') : (v.amount === '1' ? 'punto' : 'puntos')}`,
    },
    {
        id: 'input', type: 'INPUT', group: 'logic', label: 'Preguntar un texto', help: 'El jugador escribe, por ejemplo su nombre. Para mostrarlo después en un texto: {flag.nombre}.',
        fields: [
            { key: 'text', label: 'Pregunta', kind: 'line' }, { ...FLAG_KEY, label: 'Se guarda en' },
            { key: 'fallback', label: 'Si no escribe nada', kind: 'line', optional: true, placeholder: 'Tiene que escribir algo' },
        ],
        initial: { key: 'nombre', text: '¿Cómo te llamas?' },
        summary: (v) => `Pregunta «${plainText(v.text ?? '')}» y lo guarda en ${v.key}`,
    },
    {
        id: 'item-add', type: 'INVENTORY_ADD', group: 'logic', label: 'Dar objeto', help: 'Lo añade al inventario.',
        fields: [ITEM], initial: { item: '' }, summary: (v, names) => `Consigue ${names.item(v.item!)}`,
    },
    {
        id: 'item-remove', type: 'INVENTORY_REMOVE', group: 'logic', label: 'Quitar objeto', help: 'Lo saca del inventario.',
        fields: [ITEM], initial: { item: '' }, summary: (v, names) => `Pierde ${names.item(v.item!)}`,
    },
    {
        id: 'coins', type: 'COINS', group: 'logic', label: 'Dar monedas', help: 'Sirven para abrir pistas en los acertijos que las piden.',
        fields: [{ key: 'amount', label: 'Cuántas', kind: 'number', min: 1, step: 1 }], initial: { amount: '1' },
        summary: (v) => (v.amount === '1' ? 'Consigue 1 moneda' : `Consigue ${v.amount} monedas`),
    },
    {
        id: 'goto', type: 'GOTO', group: 'logic', label: 'Ir a otra escena', help: 'Continúa la historia en otro archivo.',
        fields: [
            { key: 'target', label: 'Escena', kind: 'scene' },
            { key: 'effect', label: 'Transición', kind: 'transition', optional: true, placeholder: 'Ninguna: sigue en el mismo lugar', options: choice({ black: 'Fundido a negro', white: 'Fundido a blanco', ...SCREEN_EFFECTS }) },
            { ...duration(TIMING.sceneFade), when: ({ effect }) => effect === 'black' || effect === 'white' }, ...SCREEN_FIELDS,
        ],
        initial: { target: '', effect: 'black' },
        summary: (v, names) => join(`Ir a ${names.scene(v.target!)}`, effect(v), centered(v, names), time(v.time)),
    },

    {
        id: 'act', type: 'ACT', group: 'logic', label: 'Empezar un acto', help: 'El jugador lo ve en sus partidas guardadas y en la pausa.',
        fields: [{ key: 'title', label: 'Nombre del acto', kind: 'line' }],
        initial: { title: 'Acto I' }, summary: (v) => `Empieza: ${v.title}`,
    },
    {
        id: 'ending', type: 'ENDING', group: 'logic', label: 'Ir al final', help: 'Lleva al final que se haya ganado el jugador.',
        fields: [{ key: 'id', label: 'Final', kind: 'ending', optional: true, placeholder: 'El que toque según sus reglas', help: 'Los finales y sus reglas están en «Finales».' }],
        initial: {}, summary: (v, names) => (v.id ? `Va al final: ${names.ending(v.id)}` : 'Va al final que toque'),
    },

    { id: 'title', type: 'COMMENT', group: 'note', label: 'Título', help: 'Separa las partes de la escena. El jugador no lo ve.', fields: [], initial: { text: EMPTY_TITLE }, summary: () => 'Título' },
    { id: 'note', type: 'COMMENT', group: 'note', label: 'Nota', help: 'Un apunte para ti. El jugador no lo ve.', fields: [], initial: { text: '' }, summary: () => 'Nota' },
];

/** El comando del catálogo que corresponde a una instrucción; null si no se reconoce. */
export function commandFor(instruction: Statement['instruction']): Command | null {
    const { type } = instruction;
    if (type === 'AUDIO') return COMMANDS.find(({ id }) => id === (instruction.audioType === 'bgm' ? 'music' : 'sound'))!;
    if (type === 'AUDIO_STOP') return COMMANDS.find(({ id }) => id === (instruction.audioType === 'bgm' ? 'music-stop' : 'sound-stop'))!;
    if (type === 'ADD_VALUE') return COMMANDS.find(({ id }) => id === (instruction.key ? 'add' : 'count'))!;
    if (type === 'COMMENT') return COMMANDS.find(({ id }) => id === (titleSpan(instruction.text) ? 'title' : 'note'))!;
    // `fx shake` es la forma antigua de `camera shake`.
    if (type === 'FX_SHAKE') return COMMANDS.find(({ id }) => id === 'shake')!;
    return COMMANDS.find((command) => command.type === type) ?? null;
}

/** El texto de un comando nuevo. Los bloques llegan cerrados y con sitio para escribir. */
export function newCommandText(command: Command, values: Values, indent = ''): string {
    const block = typeof command.block === 'function' ? command.block(values) : command.block;
    if (block) return block.map((line) => indent + line).join('\n');
    const lines = [indent + formatInstruction(command.type, values)];
    for (const type of command.closing ?? []) lines.push(indent + INDENT, indent + formatInstruction(type, {}));
    return lines.join('\n');
}
