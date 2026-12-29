import { describe, expect, it } from 'vitest';
import { formatInstruction, valuesOf } from '../src/core/lang/format.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { burnEdge, irisRadius, reachOf } from '../src/modules/stage/curtain.ts';

const SIZE = { width: 1600, height: 900 };

describe('telón', () => {
    it('el iris parte de fuera de la pantalla, se detiene y se cierra del todo', () => {
        const at = { x: 0.2, y: 0.3 };
        const reach = reachOf(at, SIZE);
        expect(reach).toBeCloseTo(Math.hypot(0.8 * 1600, 0.7 * 900));
        const closing = (t: number) => irisRadius(t, true, reach, 900);
        expect(closing(0)).toBe(reach);
        expect(closing(0.5)).toBeCloseTo(closing(0.8));
        expect(closing(0.65)).toBeGreaterThan(100);
        expect(closing(1)).toBe(0);
        expect([irisRadius(1, false, reach, 900), irisRadius(0, false, reach, 900)]).toEqual([0, reach]);
    });
    it('la película se consume entera, desde cualquier punto', () => {
        for (const at of [{ x: 0.5, y: 0.5 }, { x: 0, y: 0.4 }, { x: 0.9, y: 1 }]) {
            const reach = reachOf(at, SIZE);
            const nearest = Math.min(...burnEdge(1, at, SIZE).map(({ x, y }) => Math.hypot(x - at.x * 1600, y - at.y * 900)));
            expect(nearest).toBeGreaterThan(reach);
            expect(burnEdge(0, at, SIZE).every(({ x, y }) => x === at.x * 1600 && y === at.y * 900)).toBe(true);
        }
    });
    it('se escribe como se lee, y solo con lo que cada efecto usa', () => {
        for (const line of ['goto a/b', 'goto a/b fade:black', 'goto a/b fade:white 2s', 'goto a/b iris at valeria 1.2s', 'goto a/b wipe up', 'goto a/b clock 2s', 'bg.set x burn at 0.3', 'bg.set x iris nowait']) {
            const { instruction } = new KParser().outline(line)[0];
            expect(formatInstruction(instruction.type as 'GOTO', valuesOf(instruction))).toBe(line);
        }
        expect(formatInstruction('GOTO', { target: 'a/b', effect: 'clock', side: 'left', at: 'miki' })).toBe('goto a/b clock');
    });
    it('una transición que no existe se señala', () => {
        expect(new KParser().analyze('goto a/b spiral').diagnostics).toHaveLength(1);
        expect(new KParser().analyze('goto a/b iris at valeria 1s').diagnostics).toEqual([]);
    });
});
