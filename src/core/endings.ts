// src/core/endings.ts — qué final toca. Los finales son `public/endings.json` y se editan en /dev/endings.html.

import { ruleHolds, type Rule } from './conditions.ts';

export interface EndingData {
    /** El que nombra `ending verdadero`. */
    id: string;
    /** El jugador lo lee al terminar. */
    name: string;
    /** Escena que lo cuenta, sin `.dan`. Sin ella, la historia sigue en el mismo guion. */
    scene?: string;
    /** Hacen falta todas. Ausente = siempre. */
    when?: Rule[];
}

/** El primero de la lista que se cumple, o null si ninguno. */
export function pickEnding(endings: EndingData[], state: Parameters<typeof ruleHolds>[1]): EndingData | null {
    return endings.find(({ when = [] }) => when.every((rule) => ruleHolds(rule, state))) ?? null;
}
