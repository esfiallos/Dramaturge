import { describe, expect, it } from 'vitest';
import { parseMarkup } from '../src/core/markup.ts';
import { graphemes, revealTimes, schedule } from '../src/modules/Typewriter.ts';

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

describe('Pausas y tramos lentos', () => {
    const plan = (text: string) => schedule(parseMarkup(text).runs, 10);
    it('la pausa retrasa lo que viene detrás, no lo de delante', () => {
        expect(plan('ab{p 0.5}cd').times).toEqual([10, 20, 530, 540]);
    });
    it('una pausa al final retrasa el final, y varias seguidas se suman', () => {
        expect(plan('ab{p 0.5}{p 1}')).toEqual({ times: [10, 20], end: 1520 });
        expect(plan('{p 1}').end).toBe(1000);
    });
    it('lo lento tarda más y lo siguiente recupera el paso', () => {
        const { times } = plan('a{lento}bc{/lento}d');
        expect(times[1] - times[0]).toBeGreaterThan(20);
        expect(times[3] - times[2]).toBe(10);
    });
});
