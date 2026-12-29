import { expect, it } from 'vitest';
import { mapInterface } from '../src/core/texts.ts';
import { pointsText } from '../src/ui/points.ts';

it('los puntos se llaman como diga la novela', () => {
    expect([pointsText(1), pointsText(3)]).toEqual(['1 punto', '3 puntos']);
    expect([1, 3].map((count) => pointsText(count, { one: 'estrella', many: 'estrellas' }))).toEqual(['1 estrella', '3 estrellas']);
    expect([1, 3].map((count) => pointsText(count, { many: 'oro' }))).toEqual(['1 oro', '3 oro']);
});
it('su nombre también se traduce', () => {
    expect(mapInterface({ points: { one: 'a', many: 'b' } }, (text) => text.toUpperCase()).points).toEqual({ one: 'A', many: 'B' });
});
