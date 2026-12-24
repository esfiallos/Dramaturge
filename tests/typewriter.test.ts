import { describe, expect, it } from 'vitest';
import { graphemes, revealTimes } from '../src/modules/Typewriter.ts';

const rest = (text: string, index: number) => {
    const times = revealTimes(graphemes(text), 10);
    return times[index + 1] - times[index];
};

describe('Ritmo del texto', () => {
    it('respira tras la puntuación, más en el punto que en la coma', () => {
        expect(rest('Hola, tú', 0)).toBe(10);
        expect(rest('Hola, tú', 4)).toBeGreaterThan(10);
        expect(rest('Hola. Tú', 4)).toBeGreaterThan(rest('Hola, tú', 4));
    });

    it('no se detiene dentro de números ni entre los puntos suspensivos', () => {
        expect(rest('3,5', 1)).toBe(10);
        expect(rest('Y... no', 1)).toBe(10);
        expect(rest('Y... no', 3)).toBeGreaterThan(10);
    });

    it('un emoji compuesto cuenta como un carácter', () => {
        expect(graphemes('a👩‍🚀é')).toEqual(['a', '👩‍🚀', 'é']);
    });
});
