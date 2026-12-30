// src/core/parser/Instruction.ts
//
// Tipos de las instrucciones Koedan (DRM-012).
//
// Cada instrucción es una interfaz propia y todas forman una unión
// discriminada por `type`. Para añadir una instrucción nueva:
//   1. Definir su interfaz aquí y añadirla a `MatchedInstruction`
//   2. Definir el regex en Grammar.ts
//   3. Añadir su regla en PARSE_RULES (Parser.ts)
//   4. Añadir su handler en InstructionExecutor — si falta, no compila

import type { ScreenEffect } from './transitions.ts';

// ─── Base ─────────────────────────────────────────────────────────────────────

interface Base<T extends string> {
    type: T;
    /** Índice (0-based) de la línea del .dan donde empieza la instrucción. */
    line: number;
}

export type ComparisonOp = '==' | '!=' | '>' | '<' | '>=' | '<=';

/** Duración, curva y espera: lo que comparten las acciones de escena. */
export interface Timing {
    time?: string;
    ease?: Ease;
    /** `nowait`: la historia sigue sin esperar a que termine. */
    nowait?: boolean;
}

export type Ease = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
export type Side = 'left' | 'right' | 'up' | 'down';

// ─── Personajes ───────────────────────────────────────────────────────────────

/** `pawn valeria, miki` */
export interface PawnLoadInstruction extends Base<'PAWN_LOAD'> {
    names: string[];
}

/** `show valeria:neutral at center slide left 0.6s` */
export interface SpriteShowInstruction extends Base<'SPRITE_SHOW'>, Timing {
    actor: string;
    pose: string;
    /** `left`, `center`, `right` o una fracción del ancho (`0.7`). */
    slot: string;
    effect?: string;
    side?: Side;
}

/** `hide valeria slide left 0.5s` */
export interface SpriteHideInstruction extends Base<'SPRITE_HIDE'>, Timing {
    actor: string;
    effect?: string;
    side?: Side;
}

/** `move valeria to 0.4 scale 1.2 flip front 0.6s ease-out` */
export interface SpriteMoveInstruction extends Base<'SPRITE_MOVE'>, Timing {
    actor: string;
    slot?: string;
    scale?: string;
    flip?: boolean;
    order?: 'front' | 'back';
}

// ─── Diálogo y narración ──────────────────────────────────────────────────────

/** `valeria:triste "Texto." [001]` */
export interface DialogueInstruction extends Base<'DIALOGUE'> {
    actor: string;
    pose: string;
    text: string;
    vo?: string;
}

/** `narrate "Texto."` */
export interface NarrateInstruction extends Base<'NARRATE'> {
    text: string;
}

// ─── Escena y audio ───────────────────────────────────────────────────────────

/** `bg.set mansion fade 2s` */
export interface BgChangeInstruction extends Base<'BG_CHANGE'>, Timing {
    target: string;
    effect?: string;
    /** Por dónde llega, en las transiciones que lo admiten (`transitions.ts`). */
    side?: Side;
    /** Personaje o sitio donde se centra, en las que lo admiten. */
    at?: string;
}

/** `bg.motion drift`: el fondo se mueve sin parar hasta `off`. */
export interface BgMotionInstruction extends Base<'BG_MOTION'> {
    motion: 'drift' | 'sway' | 'off';
}

export type FrameStyle = 'cinema' | 'ornate' | 'lace' | 'torn';

/** `frame lace`: marco alrededor de la escena, hasta `off`. */
export interface FrameInstruction extends Base<'FRAME'> {
    style: FrameStyle | 'off';
    time?: string;
}

export type Mood = 'joy' | 'sadness' | 'anxiety';

/** `mood sadness 3s`: emoción que tiñe la escena, hasta `off`. */
export interface MoodInstruction extends Base<'MOOD'> {
    mood: Mood | 'off';
    time?: string;
}

export type Weather = 'rain' | 'fog' | 'snow' | 'embers';

/** `weather rain 0.6`: el tiempo que hace delante de la escena, hasta `off`. */
export interface WeatherInstruction extends Base<'WEATHER'> {
    kind: Weather | 'off';
    /** De 0 a 1. */
    amount?: string;
    time?: string;
}

/** `cg show reunion iris 1s`: una ilustración a pantalla completa, hasta `cg hide`. La consigue el jugador. */
export interface CgShowInstruction extends Base<'CG_SHOW'>, Pick<BgChangeInstruction, 'effect' | 'side' | 'at' | 'time' | 'nowait'> {
    cgId: string;
}

/** `cg hide fade 1s` */
export interface CgHideInstruction extends Base<'CG_HIDE'>, Pick<BgChangeInstruction, 'effect' | 'side' | 'at' | 'time' | 'nowait'> {}

export type FilterKind = 'sepia' | 'desaturate' | 'tint' | 'glitch';
export type FilterLayer = 'bg' | 'chars' | 'all';

/** `filter tint #304080 bg 1s`: cómo se ve una capa, hasta `off`. */
export interface FilterInstruction extends Base<'FILTER'> {
    kind: FilterKind | 'off';
    /** Del tinte: `#304080`. */
    color?: string;
    /** Sin ella, toda la escena. */
    layer?: FilterLayer;
    time?: string;
}

/** `video intro 0.8`: un vídeo a pantalla completa. La historia sigue cuando acaba. */
export interface VideoInstruction extends Base<'VIDEO'> {
    video: string;
    /** De 0 a 1. */
    vol?: string;
}

/** `run latido 3`: un comando propio de la novela (`storyCommands.ts`). */
export interface CustomInstruction extends Base<'CUSTOM'> {
    name: string;
    /** Lo que sigue al nombre, tal cual. */
    args?: string;
}

/** `mode nvl`: el texto se acumula en una página, hasta `mode adv`. `mode screen`: igual, pero directo sobre la escena. */
export interface TextModeInstruction extends Base<'TEXT_MODE'> {
    mode: 'nvl' | 'screen' | 'adv';
}

/** `nvl clear`: empieza una página en blanco. */
export type NvlClearInstruction = Base<'NVL_CLEAR'>;

/** `card valeria`: presenta a un personaje y abre su ficha. `time`: cuánto se ve. */
export interface CardInstruction extends Base<'CARD'>, Timing {
    actor: string;
}

/** `card place mansion`: presenta un lugar de `public/places.json`. */
export interface CardPlaceInstruction extends Base<'CARD_PLACE'>, Timing {
    place: string;
}

/** `reveal valeria.secreto`: descubre un dato de su ficha. */
export interface RevealInstruction extends Base<'REVEAL'> {
    actor: string;
    fact: string;
}

/** `audio.bgm play[track_01] 0.4 fade 2s`, `audio.se loop[rain]` */
export interface AudioInstruction extends Base<'AUDIO'> {
    audioType: 'bgm' | 'se';
    /** `loop`, solo en sonidos: se repite hasta que se pare. La música siempre se repite. */
    action: 'play' | 'loop';
    param: string;
    vol?: string;
    /** Duración del fundido. */
    time?: string;
}

/** `audio.bgm stop 2s`, `audio.se stop[rain]`. Un `se` sin nombre los para todos. */
export interface AudioStopInstruction extends Base<'AUDIO_STOP'> {
    audioType: 'bgm' | 'se';
    param?: string;
    time?: string;
}

// ─── Control de flujo ─────────────────────────────────────────────────────────

/** `wait 1.5s` */
export interface WaitInstruction extends Base<'WAIT'> {
    duration: string;
}

/** `puzzle P01 pass:"…" fail:"…"` */
export interface PuzzleInstruction extends Base<'PUZZLE'> {
    puzzleId: string;
    passText: string;
    failText: string;
}

/** Cómo se pasa a otra escena. `black` y `white` son `fade:black` y `fade:white`. */
export type TransitionEffect = 'black' | 'white' | ScreenEffect;

export interface Transition {
    effect: TransitionEffect;
    side?: Side;
    at?: string;
    time?: string;
}

/** `goto cap02/scene_01 fade:black`  |  `goto cap02/scene_01 iris at valeria 1.2s`. Sin efecto, sigue en el mismo lugar. */
export interface GotoInstruction extends Base<'GOTO'>, Partial<Transition> {
    target: string;
}

// ─── Cámara ───────────────────────────────────────────────────────────────────

/** `camera zoom 1.3 at valeria 1.2s` */
export interface CameraZoomInstruction extends Base<'CAMERA_ZOOM'>, Timing {
    zoom: string;
    /** Personaje, sitio o fracción del ancho al que se acerca. */
    target?: string;
}

/** `camera pan to 0.3 0.5 1s` */
export interface CameraPanInstruction extends Base<'CAMERA_PAN'>, Timing {
    x: string;
    y: string;
}

/** `camera roll 4 0.8s` */
export interface CameraRollInstruction extends Base<'CAMERA_ROLL'>, Timing {
    degrees: string;
}

/** `camera shake 0.4s 0.8` */
export interface CameraShakeInstruction extends Base<'CAMERA_SHAKE'>, Timing {
    time: string;
    intensity?: string;
}

/** `camera reset 0.8s` */
export interface CameraResetInstruction extends Base<'CAMERA_RESET'>, Timing {}

// ─── Varias acciones a la vez ─────────────────────────────────────────────────

/** `parallel … end`: empiezan juntas y continúa cuando terminan todas. */
export interface ParallelInstruction extends Base<'PARALLEL'> {
    children: ParallelChild[];
}

export type EndMarker = Base<'END'>;

// ─── Efectos de pantalla ──────────────────────────────────────────────────────

/** `fx shake 0.4s` */
export interface FxShakeInstruction extends Base<'FX_SHAKE'> {
    duration: string;
}

/** `fx flash white 0.3s` */
export interface FxFlashInstruction extends Base<'FX_FLASH'> {
    color: 'white' | 'black';
    duration: string;
}

/** `fx vignette on` */
export interface FxVignetteInstruction extends Base<'FX_VIGNETTE'> {
    state: 'on' | 'off';
}

export type SplatKind = 'ink' | 'blood' | 'mud' | 'rain' | 'petals';

/** `fx splat ink 0.8 6s`: la pantalla se mancha un rato. `amount`: de 0 a 1. */
export interface FxSplatInstruction extends Base<'FX_SPLAT'> {
    kind: SplatKind;
    amount?: string;
    time?: string;
}

// ─── Estado del juego ─────────────────────────────────────────────────────────

/** `set flag.key = value` — `value` llega como texto y GameState lo convierte. */
export interface SetFlagInstruction extends Base<'SET_FLAG'> {
    key: string;
    value: string;
}

/** `set flag.intentos += 1`, `set coins -= 1`. Con `key`, un dato; con `counter`, una cuenta del motor. */
export interface AddValueInstruction extends Base<'ADD_VALUE'> {
    key?: string;
    counter?: 'score' | 'coins';
    op: '+=' | '-=';
    amount: string;
}

/** `input flag.nombre "¿Cómo te llamas?" default:"Val"`: el jugador escribe. */
export interface InputInstruction extends Base<'INPUT'> {
    key: string;
    text: string;
    /** Lo que se guarda si no escribe nada. */
    fallback?: string;
}

/** `act "Acto I — La mansión"` */
export interface ActInstruction extends Base<'ACT'> {
    title: string;
}

/** `ending`: el que toque según `endings.json`. `ending verdadero`: ese, se cumpla o no. */
export interface EndingInstruction extends Base<'ENDING'> {
    id?: string;
}

/** `set inventory.add llave` */
export interface InventoryAddInstruction extends Base<'INVENTORY_ADD'> {
    item: string;
}

/** `set inventory.remove llave` */
export interface InventoryRemoveInstruction extends Base<'INVENTORY_REMOVE'> {
    item: string;
}

/** `coins +1`: monedas para abrir pistas. */
export interface CoinsInstruction extends Base<'COINS'> {
    amount: string;
}

/** `unlock cg_01 title:"…"` */
export interface UnlockInstruction extends Base<'UNLOCK'> {
    cgId: string;
    title?: string;
}

// ─── Condiciones ──────────────────────────────────────────────────────────────

/** `if flag.key == value` */
export interface IfFlagCondition extends Base<'IF_FLAG'> {
    key: string;
    op: ComparisonOp;
    value: string;
}

/** `if score >= 100` */
export interface IfScoreCondition extends Base<'IF_SCORE'> {
    op: ComparisonOp;
    value: string;
}

/** `if inventory.has llave` */
export interface IfInventoryCondition extends Base<'IF_INVENTORY'> {
    item: string;
}

type WithoutLine<T> = T extends unknown ? Omit<T, 'line'> : never;
/** Una condición de una sola pieza, venga de un guion o de `endings.json`. */
export type Rule = WithoutLine<IfFlagCondition | IfScoreCondition | IfInventoryCondition>;
/** `FLAG_ON`: el dato a secas, cierto si existe y no es `false`, `0` ni vacío. */
export type TestLeaf = Rule | { type: 'FLAG_ON'; key: string } | { type: 'IF_COINS'; op: ComparisonOp; value: string };
export type Test = TestLeaf | { type: 'AND' | 'OR'; tests: Test[] } | { type: 'NOT'; test: Test };

/** `if flag.a and not (score >= 10 or coins > 3)`: todo lo que no cabe en las otras. */
export interface IfTestCondition extends Base<'IF_TEST'> {
    /** Como está escrita. */
    when: string;
    /** Null si está mal escrita: no se cumple nunca. */
    test: Test | null;
}

/** Condición que abre un bloque `if`. */
export type Condition = IfFlagCondition | IfScoreCondition | IfInventoryCondition | IfTestCondition;

// ─── Elecciones ───────────────────────────────────────────────────────────────

/** Una opción, ya compilada: lo que se lee, cuándo se ofrece y a dónde lleva. */
export interface ChoiceOption {
    text: string;
    condition?: Condition;
    targetIndex: number;
}

/** `choice … endchoice`: el jugador elige por dónde sigue la historia. */
export interface ChoiceInstruction extends Base<'CHOICE'> {
    options: ChoiceOption[];
    /** Tras `endchoice`: por dónde seguir si no hay ninguna opción que ofrecer. */
    targetIndex: number;
}

/** `option "Confiar en Miki" if flag.x == true` */
export interface OptionMarker extends Base<'OPTION'> {
    text: string;
    condition?: Condition;
}

export type EndchoiceMarker = Base<'ENDCHOICE'>;

export type DuelSide = 'left' | 'right';

/** Una opción de una ronda. `ok`: es una de las buenas. */
export interface DuelOption {
    text: string;
    ok?: true;
}

/** `round detective:idea "¡Por arriba!" 2.5s`: quién ataca y con qué pose, qué se lee y cuánto hay para responder. */
export interface DuelRound {
    actor?: string;
    pose?: string;
    text: string;
    time?: string;
    options: DuelOption[];
    /** Lo que se cuenta después: si acierta, si falla y en cualquier caso. */
    hit?: DuelLine[];
    miss?: DuelLine[];
    after?: DuelLine[];
}

export type DuelLine = DialogueInstruction | NarrateInstruction;

/** `duel valeria vs detective 4s … endduel`: se gana con más de la mitad de las rondas. Al perder se repite entero. */
export interface DuelInstruction extends Base<'DUEL'> {
    left: string;
    leftPose?: string;
    right: string;
    rightPose?: string;
    /** Para responder a cada ronda que no diga otra cosa. */
    time?: string;
    /** Con qué gesto recibe cada personaje lo bueno y lo malo. */
    poses?: Record<string, { ok?: string; fail?: string }>;
    /** Lo que se lee antes de la primera ronda. */
    before?: DuelLine[];
    rounds: DuelRound[];
}

export interface RoundMarker extends Base<'ROUND'>, Pick<DuelRound, 'actor' | 'pose' | 'text' | 'time'> {}
export interface DuelOptionMarker extends Base<'DUEL_OPTION'>, DuelOption {}
export type EndduelMarker = Base<'ENDDUEL'>;
/** `hit` y `miss`: lo que sigue solo se cuenta si se acierta, o si se falla. */
export type HitMarker = Base<'HIT'>;
export type MissMarker = Base<'MISS'>;

/** `poses valeria ok:sorpresa fail:triste` */
export interface PosesMarker extends Base<'POSES'> {
    actor: string;
    ok?: string;
    fail?: string;
}

/** `elif score >= 10` */
export interface ElifMarker extends Base<'ELIF'>, Pick<IfTestCondition, 'when' | 'test'> {}
export type ElseMarker  = Base<'ELSE'>;
export type EndifMarker = Base<'ENDIF'>;

// ─── Instrucciones especiales ─────────────────────────────────────────────────

/** Línea que no coincide con ninguna regla (o con comillas sin cerrar). */
export interface UnknownInstruction extends Base<'UNKNOWN'> {
    raw: string;
}

/** Salto si la condición NO se cumple (compilado desde `if`). */
export interface CondJumpInstruction extends Base<'COND_JUMP'> {
    condition: Condition;
    targetIndex: number;
}

/** Salto incondicional (compilado desde `else`). */
export interface JumpInstruction extends Base<'JUMP'> {
    targetIndex: number;
}

// ─── Uniones ──────────────────────────────────────────────────────────────────

/** Instrucciones que cambian lo que se ve en el escenario. */
export type StageInstruction =
    | SpriteShowInstruction
    | SpriteHideInstruction
    | SpriteMoveInstruction
    | BgChangeInstruction
    | BgMotionInstruction
    | CgShowInstruction
    | CgHideInstruction
    | FilterInstruction
    | VideoInstruction
    | CustomInstruction
    | CameraZoomInstruction
    | CameraPanInstruction
    | CameraRollInstruction
    | CameraShakeInstruction
    | CameraResetInstruction
    | FxShakeInstruction
    | FxFlashInstruction
    | FxVignetteInstruction
    | FxSplatInstruction
    | MoodInstruction
    | WeatherInstruction
    | FrameInstruction
    | CardInstruction
    | CardPlaceInstruction;

/** Lo que puede ir dentro de `parallel`. */
export type ParallelChild = StageInstruction | AudioInstruction | AudioStopInstruction;

/** Instrucciones que ejecuta el motor tal cual salen del primer pase. */
export type ExecutableInstruction =
    | StageInstruction
    | ParallelInstruction
    | PawnLoadInstruction
    | DialogueInstruction
    | NarrateInstruction
    | TextModeInstruction
    | NvlClearInstruction
    | AudioInstruction
    | AudioStopInstruction
    | WaitInstruction
    | PuzzleInstruction
    | ChoiceInstruction
    | DuelInstruction
    | GotoInstruction
    | ActInstruction
    | EndingInstruction
    | SetFlagInstruction
    | AddValueInstruction
    | InputInstruction
    | InventoryAddInstruction
    | InventoryRemoveInstruction
    | CoinsInstruction
    | UnlockInstruction
    | RevealInstruction;

/** Resultado del primer pase (match de líneas), antes de compilar los bloques. */
export type MatchedInstruction =
    | ExecutableInstruction
    | Condition
    | ElseMarker
    | EndifMarker
    | ElifMarker
    | EndMarker
    | OptionMarker
    | EndchoiceMarker
    | RoundMarker
    | DuelOptionMarker
    | EndduelMarker
    | HitMarker
    | MissMarker
    | PosesMarker
    | UnknownInstruction;

/** Instrucción final que produce `KParser.parse()` y ejecuta el motor. */
export type Instruction =
    | ExecutableInstruction
    | UnknownInstruction
    | CondJumpInstruction
    | JumpInstruction;

export type InstructionType = Instruction['type'];

/** La instrucción concreta de un tipo: `InstructionOf<'DIALOGUE'>`. */
export type InstructionOf<T extends InstructionType> = Extract<Instruction, { type: T }>;

/**
 * Mapa con un handler por cada tipo de instrucción. Es exhaustivo:
 * si falta el handler de un tipo, el mapa no compila.
 */
export type InstructionHandlers<R> = {
    [T in InstructionType]: (instruction: InstructionOf<T>) => R;
};
