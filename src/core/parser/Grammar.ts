// src/core/parser/Grammar.ts

import { TRANSITIONS } from './transitions.ts';
/**
 * Expresiones regulares del lenguaje Koedan (.dan).
 *
 * Cada entrada usa named groups (`?<nombre>`) para que el Parser
 * pueda extraer los valores por nombre sin depender de índices posicionales.
 *
 * Para añadir una instrucción nueva al lenguaje:
 *   1. Definir el regex aquí con named groups
 *   2. Definir su tipo en `Instruction.ts`
 *   3. Añadir la entrada en `PARSE_RULES` (Parser.ts)
 *   4. Añadir el handler en `InstructionExecutor.ts`
 */
const TIME = String.raw`\d+(?:\.\d+)?(?:ms|s)`;
const NUM  = String.raw`\d*\.?\d+`;
const OPERATOR = '==|!=|>=|<=|>|<';
/** Valor de un dato: `true`, `3`, `aldric` o `"Aldric Voss"`. */
const VALUE = String.raw`-?\d+(?:\.\d+)?|\w+|"(?:[^"\\]|\\.)*"`;
/** Nada más en la línea, salvo una nota. */
/** Un trozo de los datos de `run`: algo entre comillas o un carácter suelto. */
const ARG = String.raw`(?:"(?:[^"\\]|\\.)*"|[^"#\s])`;
const LAST = String.raw`(?=\s*(?:#|$))`;
/** Una condición entera, hasta la nota si la hay. */
const WHEN = String.raw`(?<when>(?:[^\s#"]|"(?:[^"\\]|\\.)*")(?:(?:[^#"]|"(?:[^"\\]|\\.)*")*(?:[^\s#"]|"(?:[^"\\]|\\.)*"))?)`;

/** Final común de las acciones de escena: `[duración] [curva] [nowait]`. */
const TIMING = String.raw`(?:\s+(?<time>${TIME})\b)?(?:\s+(?<ease>ease-in-out|ease-in|ease-out|linear)\b)?(?:\s+(?<nowait>nowait)\b)?`;

/** `[efecto [lado]]` de `show` y `hide`. */
const EFFECT = String.raw`(?:\s+(?<effect>(?!nowait\b|ease-|linear\b)[a-z]\w*)(?:\s+(?<side>left|right|up|down)\b)?)?`;

/** Detalles de una transición de pantalla: `[lado] [at personaje|sitio]`. */
const SCREEN = String.raw`(?:\s+(?<side>left|right|up|down)\b)?(?:\s+at\s+(?<at>${NUM}|[a-zA-Z_]\w*))?`;

/** Final de lo que cambia toda la imagen: `[transición [lado] [at sitio] [duración]] [nowait]`. */
const CHANGE = String.raw`(?:\s+(?<effect>(?!nowait\b)[a-z]\w*)${SCREEN}`
    + String.raw`(?:[:\s]\s*(?<time>\d+(?:\.\d+)?(?:ms|s)?)(?=\s|$))?)?(?:\s+(?<nowait>nowait)\b)?`;

export const KDN_GRAMMAR = {

    // ── Personajes ────────────────────────────────────────────────────────────
    // pawn valeria
    // pawn valeria, miki, aldric
    PAWN_INSTANTIATE: /^pawn\s+(?<names>.+)/,

    // show valeria:neutral at center
    // show valeria:neutral at left fade
    // show miki:neutral at 0.7 slide right 0.6s nowait
    SHOW: new RegExp(String.raw`^show\s+(?<actor>\w+):(?<pose>\w+)\s+at\s+(?<slot>${NUM}|\w+)${EFFECT}${TIMING}`),

    // hide valeria
    // hide valeria slide left 0.5s
    HIDE: new RegExp(String.raw`^hide\s+(?<actor>\w+)${EFFECT}${TIMING}`),

    // move valeria to center 0.8s ease-in-out
    // move valeria to 0.4 scale 1.2 0.6s
    // move valeria flip   |   move valeria front
    MOVE: new RegExp(String.raw`^move\s+(?<actor>\w+)(?=\s+(?:to|scale|flip|front|back)\b)`
        + String.raw`(?:\s+to\s+(?<slot>left|center|right|${NUM}))?(?:\s+scale\s+(?<scale>${NUM}))?`
        + String.raw`(?:\s+(?<flip>flip)\b)?(?:\s+(?<order>front|back)\b)?${TIMING}`),

    // ── Cámara ────────────────────────────────────────────────────────────────
    // camera zoom 1.3 at valeria 1.2s   (at: personaje, sitio o fracción)
    CAMERA_ZOOM: new RegExp(String.raw`^camera\s+zoom\s+(?<zoom>${NUM})(?:\s+at\s+(?<target>${NUM}|\w+))?${TIMING}`),

    // camera pan to 0.3 0.5 1s
    CAMERA_PAN: new RegExp(String.raw`^camera\s+pan\s+to\s+(?<x>${NUM})\s+(?<y>${NUM})${TIMING}`),

    // camera roll 4 0.8s   |   camera roll -3
    CAMERA_ROLL: new RegExp(String.raw`^camera\s+roll\s+(?<degrees>-?${NUM})${TIMING}`),

    // camera shake 0.4s   |   camera shake 0.4s 0.8 nowait
    CAMERA_SHAKE: new RegExp(String.raw`^camera\s+shake\s+(?<time>${TIME})(?:\s+(?<intensity>${NUM}))?(?:\s+(?<nowait>nowait)\b)?`),

    // camera reset 0.8s
    CAMERA_RESET: new RegExp(String.raw`^camera\s+reset\b${TIMING}`),

    // ── Varias acciones a la vez ──────────────────────────────────────────────
    PARALLEL: /^parallel$/,
    END:      /^end$/,

    // ── Diálogo y narración ───────────────────────────────────────────────────
    // valeria:neutral "Texto del diálogo."
    // valeria:triste  "Texto." [001]
    DIALOGUE: /^(?<actor>\w+):(?<pose>\w+)\s+"(?<text>(?:[^"\\]|\\.)+)"(?:\s+\[(?<vo>\w+)\])?/s,

    // narrate "Texto de narración sin personaje."
    NARRATE: /^narrate\s+"(?<text>(?:[^"\\]|\\.)+)"/,

    // mode nvl  |  mode screen  |  mode adv
    TEXT_MODE: /^mode\s+(?<mode>nvl|screen|adv)$/,

    // nvl clear
    NVL_CLEAR: /^nvl\s+clear$/,

    // ── Escena ────────────────────────────────────────────────────────────────
    // bg.set forest
    // bg.set mansion fade 2s
    // bg.set void fade:500ms   (sin unidad = segundos)
    // bg.set mansion fade 2s nowait
    // bg.set mansion iris at valeria 1s   |   bg.set mansion wipe right
    BG_COMMAND: new RegExp(String.raw`^bg\.set\s+(?<target>\w+)${CHANGE}`),

    // cg show reunion  |  cg show reunion iris at valeria 1s  |  cg hide fade 1s
    CG_SHOW: new RegExp(String.raw`^cg\s+show\s+(?<cgId>\w+)${CHANGE}`),
    CG_HIDE: new RegExp(String.raw`^cg\s+hide\b${CHANGE}`),

    // filter sepia all 1s  |  filter tint #304080 bg  |  filter off
    FILTER: new RegExp(String.raw`^filter\s+(?:tint\s+(?<color>#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3}))\b|(?<kind>sepia|desaturate|glitch|off)\b)`
        + String.raw`(?:\s+(?<layer>bg|chars|all)\b)?(?:\s+(?<time>${TIME})\b)?${LAST}`),

    // video intro  |  video intro 0.8
    VIDEO: new RegExp(String.raw`^video\s+(?<video>[a-zA-Z_]\w*)(?:\s+(?<vol>${NUM}))?${LAST}`),

    // run latido  |  run latido 3 "#a8323e"
    CUSTOM: new RegExp(String.raw`^run\s+(?<name>[a-zA-Z_]\w*)(?:\s+(?<args>${ARG}(?:\s*${ARG})*))?${LAST}`),

    // bg.motion drift  |  bg.motion sway  |  bg.motion off
    BG_MOTION: /^bg\.motion\s+(?<motion>drift|sway|off)$/,

    // frame lace  |  frame cinema 1s  |  frame off
    FRAME: new RegExp(String.raw`^frame\s+(?<style>cinema|ornate|lace|torn|off)\b(?:\s+(?<time>${TIME})\b)?`),

    // mood joy  |  mood sadness 3s  |  mood off
    MOOD: new RegExp(String.raw`^mood\s+(?<mood>joy|sadness|anxiety|off)(?:\s+(?<time>${TIME}))?$`),

    // weather rain 0.6  |  weather snow 0.3 4s  |  weather off 2s
    WEATHER: new RegExp(String.raw`^weather\s+(?<kind>rain|fog|snow|embers|off)(?:\s+(?<amount>${NUM}))?(?:\s+(?<time>${TIME}))?$`),

    // ── Presentaciones y fichas ───────────────────────────────────────────────
    // card valeria  |  card valeria 4s nowait
    CARD: new RegExp(String.raw`^card\s+(?<actor>[a-zA-Z_]\w*)(?:\s+(?<time>${TIME})\b)?(?:\s+(?<nowait>nowait)\b)?`),

    // card place mansion 4s
    CARD_PLACE: new RegExp(String.raw`^card\s+place\s+(?<place>[a-zA-Z_]\w*)(?:\s+(?<time>${TIME})\b)?(?:\s+(?<nowait>nowait)\b)?`),

    // reveal valeria.secreto
    REVEAL: /^reveal\s+(?<actor>\w+)\.(?<fact>\w+)/,

    // ── Audio ─────────────────────────────────────────────────────────────────
    // audio.bgm play[track_01]
    // audio.bgm play[track_01] vol:0.4
    // audio.se  play[rain_ambience] 0.7
    // audio.bgm play[track_02] 0.4 fade 2s
    // audio.se loop[rain] 0.5 fade 1s
    AUDIO_COMMAND: new RegExp(String.raw`^audio\.(?=bgm\s+play\b|se\b)(?<audioType>bgm|se)\s+(?<action>play|loop)\[(?<param>[^\]]+)\]`
        + String.raw`(?:\s+(?:vol:)?(?<vol>[\d.]+)(?![\d.]*m?s\b))?(?:\s+fade\s+(?<time>${TIME})\b)?`),

    // audio.bgm stop 2s · audio.se stop · audio.se stop[rain] 1s
    AUDIO_STOP: new RegExp(String.raw`^audio\.(?=bgm\s+stop(?!\[)|se\b)(?<audioType>bgm|se)\s+stop(?:\[(?<param>[^\]]+)\])?(?:\s+(?<time>${TIME})\b)?`),

    // ── Control de flujo ──────────────────────────────────────────────────────
    // wait 2s  |  wait 500ms  |  wait 1.5s
    WAIT: /^wait\s+(?<duration>\d+(?:\.\d+)?(?:s|ms))/,

    // puzzle P01 pass:"¡Lo lograste!" fail:"Casi. Sigamos."
    PUZZLE: /^puzzle\s+(?<puzzleId>\w+)\s+pass:"(?<passText>(?:[^"\\]|\\.)+)"\s+fail:"(?<failText>(?:[^"\\]|\\.)+)"/,

    // goto cap01/scene_02
    // goto cap02/scene_01 fade:black
    // goto cap02/scene_01 fade:white
    // goto cap02/scene_01 iris at valeria 1.2s   |   wipe left   |   shards at center
    GOTO: new RegExp(String.raw`^goto\s+(?<target>[\w/]+)(?:\s+(?:fade:(?<fade>black|white)|(?<effect>${Object.keys(TRANSITIONS).join('|')})\b${SCREEN})(?:\s+(?<time>${TIME})\b)?)?`),

    // act "Acto I — La mansión"
    ACT: /^act\s+"(?<title>(?:[^"\\]|\\.)+)"/,

    // ending  |  ending verdadero
    ENDING: /^ending(?:\s+(?<id>\w+))?(?=\s*(?:#|$))/,

    // ── Efectos de pantalla ───────────────────────────────────────────────────
    // fx shake 0.4s
    FX_SHAKE: /^fx\s+shake\s+(?<duration>\d+(?:\.\d+)?(?:s|ms))/,

    // fx flash white 0.3s  |  fx flash black 0.5s
    FX_FLASH: /^fx\s+flash\s+(?<color>white|black)\s+(?<duration>\d+(?:\.\d+)?(?:s|ms))/,

    // fx vignette on  |  fx vignette off
    FX_VIGNETTE: /^fx\s+vignette\s+(?<state>on|off)/,

    // fx splat ink  |  fx splat petals 0.8  |  fx splat blood 0.3 6s
    FX_SPLAT: new RegExp(String.raw`^fx\s+splat\s+(?<kind>ink|blood|mud|rain|petals)(?:\s+(?<amount>${NUM}))?(?:\s+(?<time>${TIME}))?$`),

    // ── Estado del juego ──────────────────────────────────────────────────────
    // set flag.cap01_completo = true
    // set flag.intentos = 3
    // set flag.nombre = "Aldric Voss"
    SET_FLAG: new RegExp(String.raw`^set\s+flag\.(?<key>\w+)\s*=\s*(?<value>${VALUE})`),

    // set flag.intentos += 1  |  set score += 10  |  set coins -= 1
    ADD_VALUE: new RegExp(String.raw`^set\s+(?:flag\.(?<key>\w+)|(?<counter>score|coins))\s*(?<op>\+=|-=)\s*(?<amount>\d+(?:\.\d+)?)${LAST}`),

    // input flag.nombre "¿Cómo te llamas?"
    // input flag.nombre "¿Cómo te llamas?" default:"Val"
    INPUT: /^input\s+flag\.(?<key>\w+)\s+"(?<text>(?:[^"\\]|\\.)+)"(?:\s+default:"(?<fallback>(?:[^"\\]|\\.)+)")?/,

    // set inventory.add llave_maestra
    INVENTORY_ADD: /^set\s+inventory\.add\s+(?<item>\w+)/,

    // set inventory.remove llave_maestra
    INVENTORY_REMOVE: /^set\s+inventory\.remove\s+(?<item>\w+)/,

    // coins +1
    COINS: /^coins\s+\+\s*(?<amount>[1-9]\d*)(?=\s*(?:#|$))/,

    // ── Galería ───────────────────────────────────────────────────────────────
    // unlock cg_01
    // unlock cg_reunion title:"La reunión"
    UNLOCK: /^unlock\s+(?<cgId>\w+)(?:\s+title:"(?<title>(?:[^"\\]|\\.)+)")?/,

    // ── Condicionales ─────────────────────────────────────────────────────────
    // Operadores soportados: == != > < >= <=
    // if flag.miki_confio == true
    // if flag.intentos > 3
    IF_FLAG: new RegExp(String.raw`^if\s+flag\.(?<key>\w+)\s*(?<op>${OPERATOR})\s*(?<value>${VALUE})${LAST}`),

    // if score >= 100
    IF_SCORE: /^if\s+score\s*(?<op>==|!=|>=|<=|>|<)\s*(?<value>-?\d+(?:\.\d+)?)\s*$/,

    // if inventory.has llave_maestra
    IF_INVENTORY: new RegExp(String.raw`^if\s+inventory\.has\s+(?<item>\w+)${LAST}`),

    // if flag.miki_confio and not (score >= 100 or coins > 3)
    // Va la última: recoge lo que no es ninguna de las anteriores.
    IF_TEST: new RegExp(String.raw`^if\s+${WHEN}`),
    ELIF:    new RegExp(String.raw`^elif\s+${WHEN}`),

    // ── Elecciones ────────────────────────────────────────────────────────────
    CHOICE:    /^choice$/,
    ENDCHOICE: /^endchoice$/,

    // option "Confiar en Miki"
    // option "Abrir la puerta" if inventory.has llave
    OPTION: new RegExp(String.raw`^option\s+"(?<text>(?:[^"\\]|\\.)+)"(?:\s+if\s+(?:`
        + String.raw`flag\.(?<key>\w+)\s*(?<op>${OPERATOR})\s*(?<value>${VALUE})${LAST}`
        + String.raw`|score\s*(?<scoreOp>${OPERATOR})\s*(?<score>-?\d+(?:\.\d+)?)${LAST}`
        + String.raw`|inventory\.has\s+(?<item>\w+)${LAST}|${WHEN}))?${LAST}`),

    // ── Duelos ────────────────────────────────────────────────────────────────
    // duel valeria vs detective:idea 4s
    DUEL: new RegExp(String.raw`^duel\s+(?<left>[a-zA-Z_]\w*)(?::(?<leftPose>\w+))?\s+vs\s+(?<right>[a-zA-Z_]\w*)(?::(?<rightPose>\w+))?(?:\s+(?<time>${TIME})\b)?`),
    // round "¡Va a por tu izquierda!"  |  round detective:idea "¡Por arriba!" 2.5s
    ROUND: new RegExp(String.raw`^round\s+(?:(?<actor>[a-zA-Z_]\w*)(?::(?<pose>\w+))?\s+)?"(?<text>(?:[^"\\]|\\.)+)"(?:\s+(?<time>${TIME})\b)?`),
    // Dentro de una ronda: option "Esquivar" ok
    DUEL_OPTION: /^option\s+"(?<text>(?:[^"\\]|\\.)+)"(?:\s+(?<ok>ok)\b)?/,
    ENDDUEL: /^endduel$/,
    HIT:  /^hit$/,
    MISS: /^miss$/,
    // poses valeria ok:sorpresa fail:triste
    POSES: /^poses\s+(?<actor>[a-zA-Z_]\w*)(?:\s+ok:(?<ok>\w+))?(?:\s+fail:(?<fail>\w+))?/,

    ELSE:  /^else$/,
    ENDIF: /^endif$/,
} satisfies Record<string, RegExp>;
