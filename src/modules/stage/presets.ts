// src/modules/stage/presets.ts
//
// El ritmo del motor en un solo sitio: cuánto dura cada cosa si el guion no
// lo dice, y con qué curva. Para que todo se sienta más lento o más ágil, aquí.

/** Duraciones por defecto, en milisegundos. */
export const TIMING = Object.freeze({
    /** Para responder a una ronda de un duelo. */
    duel: 4000,
    enter:      600,
    exit:       450,
    /** Las que cuentan algo por sí mismas necesitan más tiempo. */
    orbs:       1500,
    sweep:      1000,
    paper:      900,
    pose:       250,
    move:       700,
    flip:       300,
    background: 1200,
    page:       1500,
    camera:     1000,
    textBox:    250,
    shade:      300,
    vignette:   600,
    frame:      900,
    /** Lo que tarda una emoción en notarse del todo. */
    mood:       2000,
    /** Lo que tarda en cambiar el tiempo. */
    weather:    2500,
    /** Lo que tarda un filtro en notarse del todo. */
    filter:     800,
    /** Un vídeo: entrada y salida. */
    video:      400,
    /** Lo que se ve una mancha, hasta que se ha ido. */
    splat:      6000,
    /** Tarjetas: entrada, salida, y lo que se ven según las letras que tengan. */
    cardIn:     500,
    cardOut:    400,
    cardBase:   2000,
    cardLetter: 45,
    /** Aviso de dato descubierto. */
    notice:     3200,
    /** Cambio de escena: cada mitad del fundido y la pausa a pantalla cubierta. */
    sceneFade:  800,
    sceneHold:  300,
    /** El iris, las líneas y los párpados, cada mitad; las demás, enteras. */
    iris:       1100,
    wipe:       1000,
    clock:      1400,
    burn:       2000,
    slash:      1100,
    shards:     1500,
    lines:      900,
    eyes:       1300,
    whip:       750,
});

/** Curvas con el nombre que tienen en el guion. */
export type Ease = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

const CURVES: Record<Ease, (t: number) => number> = {
    'linear':      (t) => t,
    'ease-in':     (t) => t * t * t,
    'ease-out':    (t) => 1 - (1 - t) ** 3,
    'ease-in-out': (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

export function applyEase(t: number, ease: Ease): number {
    return CURVES[ease](t);
}

/** Con tristeza, texto y movimientos tardan esto más. */
export const SADNESS_DRAG = 1.4;

/** Brillo de los personajes mientras habla la narración (1 = normal). */
export const NARRATION_SHADE = 0.6;

/** Con dos o más personajes en escena: brillo de quien escucha y tamaño de quien habla. */
export const LISTENER_SHADE = 0.62;
export const SPEAKER_SIZE = 1.03;

/** Tras un tirón, una animación avanza como mucho esto en un fotograma. */
export const MAX_FRAME_MS = 100;
