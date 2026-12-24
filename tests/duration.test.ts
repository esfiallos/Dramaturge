// tests/duration.test.ts
//
// DRM-131 — Duraciones unificadas.

import { describe, it, expect, vi } from 'vitest';
import { parseDuration } from '../src/core/duration.ts';
import { KParser } from '../src/core/parser/Parser.ts';

describe('DRM-131 — parseDuration', () => {

    it.each([
        ['2s',     2000],
        ['1.5s',   1500],
        ['0.3s',   300],
        ['500ms',  500],
        ['2',      2000],   // sin unidad: segundos
        [' 1s ',   1000],
        [250,      250],    // número: ya en ms
    ])('parseDuration(%j) = %i ms', (value, expected) => {
        expect(parseDuration(value)).toBe(expected);
    });

    it.each([
        [undefined, 1000],
        [null,      1000],
        ['',        1000],
        ['rápido',  1000],
        [NaN,       1000],
    ])('un valor inválido (%j) devuelve el valor por defecto', (value, fallback) => {
        expect(parseDuration(value, fallback)).toBe(fallback);
    });
});

describe('DRM-131 — bg.set con milisegundos', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const parse = (line: string) => new KParser().parse(line)[0] as { type: string; time?: string; effect?: string };

    it('bg.set void fade 500ms conserva la unidad (antes quedaba "500" = 500 s)', () => {
        const instruction = parse('bg.set void fade 500ms');
        expect(instruction).toMatchObject({ type: 'BG_CHANGE', effect: 'fade', time: '500ms' });
        expect(parseDuration(instruction.time)).toBe(500);
    });

    it.each([
        ['bg.set forest fade 2s',    '2s'],
        ['bg.set forest fade:1.5s',  '1.5s'],
        ['bg.set forest fade 2',     '2'],
        ['bg.set forest fade:300ms', '300ms'],
    ])('%s → time %s', (line, time) => {
        expect(parse(line).time).toBe(time);
    });
});
