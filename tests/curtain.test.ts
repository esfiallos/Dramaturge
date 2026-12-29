import { describe, expect, it } from 'vitest';
import { formatInstruction, valuesOf } from '../src/core/lang/format.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { isScreenEffect, TRANSITIONS } from '../src/core/parser/transitions.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { CUTS, linesHole, shardsOf, slashGap, whipTravel } from '../src/modules/stage/cuts.ts';
import { burnEdge, eyesOpen, irisRadius, isPicture, reachOf } from '../src/modules/stage/curtain.ts';
import { TIMING } from '../src/modules/stage/presets.ts';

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
        for (const line of ['goto a/b', 'goto a/b fade:black', 'goto a/b fade:white 2s', 'goto a/b iris at valeria 1.2s', 'goto a/b wipe up', 'goto a/b clock 2s', 'bg.set x burn at 0.3', 'bg.set x iris nowait',
            'goto a/b slash', 'goto a/b shards at miki 2s', 'goto a/b lines at 0.3', 'goto a/b eyes 1.5s', 'bg.set x whip right 0.5s nowait']) {
            const { instruction } = new KParser().outline(line)[0];
            expect(formatInstruction(instruction.type as 'GOTO', valuesOf(instruction))).toBe(line);
        }
        expect(formatInstruction('GOTO', { target: 'a/b', effect: 'clock', side: 'left', at: 'miki' })).toBe('goto a/b clock');
    });
    it('los párpados y las líneas parten de abierto y acaban cerrados, sin saltos', () => {
        expect([eyesOpen(0, true), eyesOpen(1, true), eyesOpen(1, false), eyesOpen(0, false)]).toEqual([1, 0, 0, 1]);
        expect(linesHole(0)).toBeGreaterThan(1);
        expect(linesHole(1)).toBe(0);
        const curves = [(t: number) => eyesOpen(t, true), (t: number) => eyesOpen(t, false), linesHole];
        for (const curve of curves) for (let t = 0; t < 1; t += 0.01) expect(Math.abs(curve(t + 0.01) - curve(t))).toBeLessThan(0.1);
    });
    it('el tajo y el latigazo se llevan la imagen fuera de la pantalla', () => {
        expect(slashGap(0.2, SIZE)).toBe(0);
        expect(slashGap(1, SIZE)).toBeGreaterThan(Math.hypot(1600, 900) / 2);
        expect([whipTravel(0), whipTravel(1)]).toEqual([0, 3]);
    });
    it('los trozos de cristal tapan la pantalla entera, se rompa por donde se rompa', () => {
        const inside = (x: number, y: number, points: { x: number; y: number }[]) => points.reduce((odd, a, index) => {
            const b = points[(index + 1) % points.length];
            return (a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x ? !odd : odd;
        }, false);
        for (const at of [{ x: 800, y: 450 }, { x: 10, y: 300 }, { x: 1500, y: 890 }]) {
            const shards = shardsOf(at, SIZE);
            for (let x = 1.3; x < 1600; x += 79) for (let y = 1.7; y < 900; y += 61) expect(shards.some(({ points }) => inside(x, y, points)), `${at.x},${at.y}: ${x},${y}`).toBe(true);
        }
    });
    it('cada transición tiene dibujo, duración y sitio en el editor', () => {
        const offered = (id: string) => COMMANDS.find((command) => command.id === id)!.fields.find(({ kind }) => kind === 'transition')!.options!.map(({ value }) => value);
        for (const effect of Object.keys(TRANSITIONS)) {
            if (!isScreenEffect(effect)) throw new Error(effect);
            expect(TIMING[effect]).toBeGreaterThan(0);
            expect(isPicture(effect) || effect === 'iris' || effect === 'eyes' || effect in CUTS).toBe(true);
            expect(offered('background')).toContain(effect);
            expect(offered('goto')).toContain(effect);
        }
    });
    it('una transición que no existe se señala', () => {
        expect(new KParser().analyze('goto a/b spiral').diagnostics).toHaveLength(1);
        expect(new KParser().analyze('goto a/b iris at valeria 1s').diagnostics).toEqual([]);
    });
});
