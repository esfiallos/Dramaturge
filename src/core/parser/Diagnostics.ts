// src/core/parser/Diagnostics.ts
//
// Diagnósticos del parser para el guionista (DRM-030).
// Todo mensaje está en español, con ubicación y, si se puede, una sugerencia.

import { TEXT_COLORS, TEXT_MOTIONS, type MarkupProblem } from '../markup.ts';

export type DiagnosticSeverity = 'error' | 'warning';

/**
 * Un problema encontrado en el script.
 *
 * `line` y `column` empiezan en 1, como en cualquier editor de texto
 * (a diferencia de `Instruction.line`, que empieza en 0).
 */
export interface Diagnostic {
    line: number;
    column: number;
    /** Columna (exclusiva) donde termina el tramo marcado, si se conoce. */
    endColumn?: number;
    severity: DiagnosticSeverity;
    message: string;
    suggestion?: string;
    /** Personaje que tendría que haber entrado antes: el editor ofrece añadir su entrada. */
    absent?: string;
}

// ─── Instrucciones conocidas ──────────────────────────────────────────────────

/** Primera palabra de cada instrucción y su forma correcta. */
export const KEYWORD_USAGE: Readonly<Record<string, string>> = {
    'pawn':       '`pawn valeria, miki`',
    'show':       '`show actor:pose at left|center|right [efecto] [duración]`, por ejemplo `show valeria:neutral at left slide left 0.6s`',
    'hide':       '`hide actor [efecto] [duración]`, por ejemplo `hide miki slide right 0.5s`',
    'move':       '`move actor to center [scale 1.2] [flip] [front|back] [duración]`',
    'camera':     '`camera zoom 1.3 at valeria 1s`, `camera pan to 0.3 0.5 1s`, `camera roll 4 1s`, `camera shake 0.4s` o `camera reset 1s`',
    'parallel':   '`parallel`, solo, en su propia línea, y `end` para cerrarlo',
    'end':        '`end`, solo, en su propia línea',
    'narrate':    '`narrate "Texto."`',
    'bg.set':     '`bg.set fondo [efecto] [tiempo]`, por ejemplo `bg.set forest fade 2s` o `bg.set forest iris at valeria`',
    'bg.motion':  '`bg.motion drift`, `bg.motion sway` o `bg.motion off`',
    'frame':      '`frame lace`, `frame ornate`, `frame torn`, `frame cinema` o `frame off`',
    'mood':       '`mood joy`, `mood sadness`, `mood anxiety` o `mood off`, con duración si quieres: `mood sadness 3s`',
    'weather':    '`weather rain`, `weather fog`, `weather snow` o `weather embers`, con intensidad de 0 a 1 y duración si quieres: `weather rain 0.6 3s`; y `weather off`',
    'cg':         '`cg show ilustración [transición] [tiempo]`, por ejemplo `cg show reunion iris 1s`, o `cg hide fade 1s`',
    'filter':     '`filter sepia`, `filter desaturate`, `filter tint #304080` o `filter glitch`, con la capa (`bg`, `chars` o `all`) y la duración si quieres: `filter sepia bg 1s`; y `filter off`',
    'video':      '`video intro`, con volumen de 0 a 1 si quieres: `video intro 0.8`',
    'run':        '`run nombre`, con los datos que pida ese comando propio: `run latido 3`',
    'mode':       '`mode nvl`, para acumular el texto en una página; `mode screen`, directo sobre la escena, o `mode adv`, para volver al cuadro',
    'nvl':        '`nvl clear`, para empezar una página en blanco',
    'card':       '`card valeria` o `card place mansion`, con duración si quieres: `card valeria 4s`',
    'reveal':     '`reveal valeria.secreto`',
    'audio.bgm':  '`audio.bgm play[pista] [volumen] [fade 2s]` o `audio.bgm stop [2s]`',
    'audio.se':   '`audio.se play[sonido] [volumen]`, `audio.se loop[sonido] [volumen] [fade 2s]` para que se repita, o `audio.se stop[sonido] [2s]`',
    'wait':       '`wait 2s` o `wait 500ms`',
    'puzzle':     '`puzzle P01 pass:"Texto si acierta." fail:"Texto si falla."`',
    'goto':       '`goto carpeta/escena`, con transición si quieres: `fade:black`, `fade:white`, `iris`, `burn`, `shards` o `lines` (con `at personaje`), `wipe` o `whip` (con un lado), `clock`, `slash` o `eyes`, y su duración',
    'act':        '`act "Acto I — La mansión"`',
    'ending':     '`ending`, para el final que toque, o `ending id_del_final`',
    'fx':         '`fx shake 0.4s`, `fx flash white 0.3s`, `fx vignette on` o `fx splat ink|blood|mud|rain|petals [cantidad 0–1] [duración]`',
    'set':        '`set flag.nombre = valor` (con espacios, entre comillas), `set flag.nombre += 1`, `set score += 10`, `set coins -= 1`, `set inventory.add ítem` o `set inventory.remove ítem`',
    'coins':      '`coins +1`, con las monedas que se consiguen',
    'unlock':     '`unlock cg_id [title:"Título"]`',
    'if':         '`if flag.nombre == valor`, `if score >= 100`, `if coins > 0` o `if inventory.has ítem`; se unen con `and`, `or`, `not` y paréntesis',
    'choice':     '`choice`, solo, en su propia línea; dentro, sus `option`, y `endchoice` para cerrarlo',
    'option':     '`option "Texto"`, con una condición si quieres: `option "Abrir" if inventory.has llave`',
    'endchoice':  '`endchoice`, solo, en su propia línea',
    'duel':       '`duel valeria vs detective 4s`; dentro, sus `round`, y `endduel` para cerrarlo',
    'round':      '`round "¡Va a por tu izquierda!"`, con un tiempo propio si quieres: `round "¡Otra vez!" 2.5s`',
    'poses':      '`poses valeria ok:sorpresa fail:triste`, dentro de un duelo',
    'hit':        '`hit`, solo, detrás de las `option` de una ronda; debajo, lo que se cuenta si acierta',
    'miss':       '`miss`, solo, detrás de las `option` de una ronda; debajo, lo que se cuenta si falla',
    'endduel':    '`endduel`, solo, en su propia línea',
    'elif':       '`elif` y una condición, como en `if`: `elif score >= 100`',
    'input':      '`input flag.nombre "¿Cómo te llamas?"`, con `default:"Val"` si quieres',
    'else':       '`else`, solo, en su propia línea',
    'endif':      '`endif`, solo, en su propia línea',
};

const KEYWORDS = Object.keys(KEYWORD_USAGE);

const DIALOGUE_HEAD = /^\w+:\w+$/;

// ─── Distancia de edición ─────────────────────────────────────────────────────

/** Distancia de Levenshtein (inserciones, borrados y sustituciones). */
export function editDistance(a: string, b: string): number {
    const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let diagonal = previous[0];
        previous[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const above = previous[j];
            previous[j] = a[i - 1] === b[j - 1]
                ? diagonal
                : 1 + Math.min(diagonal, above, previous[j - 1]);
            diagonal = above;
        }
    }
    return previous[b.length];
}

/** La opción más parecida, o null si ninguna está cerca. */
export function closest(word: string, options: readonly string[]): string | null {
    const maxDistance = word.length <= 4 ? 1 : 2;
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const option of options) {
        const distance = editDistance(word.toLowerCase(), option.toLowerCase());
        if (distance < bestDistance) {
            best = option;
            bestDistance = distance;
        }
    }
    return bestDistance <= maxDistance ? best : null;
}

/** La palabra clave más parecida, o null si ninguna está cerca. */
export function closestKeyword(word: string): string | null {
    return closest(word, KEYWORDS);
}

// ─── Diagnóstico de una línea no reconocida ──────────────────────────────────

/**
 * Explica por qué una línea no coincide con ninguna instrucción.
 *
 * @param text   - Línea lógica sin sangría
 * @param line   - Línea (1-based)
 * @param column - Columna (1-based) donde empieza el texto
 */
export function diagnoseUnknownLine(text: string, line: number, column: number): Diagnostic {
    const firstWord = text.split(/\s+/)[0];
    const wordSpan  = { line, column, endColumn: column + firstWord.length };

    if (/^(?:\w+:\w+|narrate|option|round|input\s+flag\.\w+)\s*""/.test(text)) {
        return {
            ...wordSpan,
            severity:   'warning',
            message:    'El texto está vacío: esta línea se salta al jugar.',
            suggestion: 'Escribe algo o bórrala.',
        };
    }

    if (KEYWORD_USAGE[firstWord]) {
        return {
            ...wordSpan,
            severity:   'error',
            message:    `La instrucción \`${firstWord}\` no tiene el formato esperado.`,
            suggestion: `Forma: ${KEYWORD_USAGE[firstWord]}.`,
        };
    }

    if (DIALOGUE_HEAD.test(firstWord)) {
        return {
            ...wordSpan,
            severity:   'error',
            message:    'Diálogo mal formado.',
            suggestion: 'Forma: `actor:pose "Texto." [001]`. El texto va entre comillas y la voz es opcional.',
        };
    }

    const closest = closestKeyword(firstWord);
    if (closest) {
        return {
            ...wordSpan,
            severity:   'error',
            message:    `Instrucción desconocida \`${firstWord}\`.`,
            suggestion: `¿Quisiste decir \`${closest}\`?`,
        };
    }

    return {
        ...wordSpan,
        severity:   'error',
        message:    `Línea no reconocida: \`${firstWord}\` no es una instrucción de Koedan.`,
        suggestion: 'Revisa la referencia del lenguaje en docs/KOEDAN.md.',
    };
}

/** Explica qué pasa con una etiqueta de estilo dentro de un texto. */
export function diagnoseMarkup({ tag, kind }: MarkupProblem, line: number, column: number): Diagnostic {
    const where = { line, column, endColumn: column + tag.length, severity: 'warning' as const };
    const name = tag.replace(/[{}/]/g, '');
    if (kind === 'unknown') {
        const known = closest(name, [...TEXT_COLORS, ...TEXT_MOTIONS, 'lento', 'b', 'i', 'br']);
        return {
            ...where, message: `La etiqueta \`${tag}\` no existe: se verá tal cual.`,
            suggestion: name.length > 1 && known ? `¿Quisiste decir \`{${known}}\`?`
                : /^p\b/.test(name) ? 'Una pausa lleva los segundos: `{p 0.5}`.'
                : 'Hay `{rojo}`, `{azul}`, `{dorado}`, `{color #a04040}`, `{b}`, `{i}`, `{temblor}`, `{onda}` y `{lento}`; `{p 0.5}` para una pausa y `{br}` para otra línea; y `{flag.nombre}`, `{score}` o `{coins}` para mostrar un valor. Para escribir una llave, `\\{`.',
        };
    }
    return kind === 'unclosed'
        ? { ...where, message: `\`${tag}\` no se cierra: el estilo llega hasta el final del texto.`, suggestion: `Ciérrala con \`{/${name.split(' ')[0]}}\`.` }
        : { ...where, message: `\`${tag}\` cierra un estilo que no está abierto.`, suggestion: 'Bórrala, o abre el estilo antes.' };
}

/** Texto de un diagnóstico para la consola. */
export function formatDiagnostic(diagnostic: Diagnostic): string {
    const where = `(línea ${diagnostic.line}, col ${diagnostic.column})`;
    const hint  = diagnostic.suggestion ? ` — ${diagnostic.suggestion}` : '';
    return `[Parser] ${diagnostic.message} ${where}${hint}`;
}
