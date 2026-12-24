import { describe, expect, it } from 'vitest';
import { KParser } from '../src/core/parser/Parser.ts';
import { playTimeLabel, sceneLabel } from '../src/ui/sceneLabel.ts';
// @ts-ignore — dev/ aún no entra en el typecheck (DRM-018)
import { SNIPPETS } from '../dev/snippets.js';

describe('etiquetas de la interfaz', () => {
    it('nombra capítulos y escenas', () => {
        expect(sceneLabel('cap01/scene_02.dan')).toBe('Capítulo 1 · Escena 2');
        expect(sceneLabel('cap10/scene_02_pass.dan')).toBe('Capítulo 10 · Scene 02 pass');
        expect(sceneLabel(null)).toBe('');
    });
    it('formatea el tiempo jugado', () => {
        expect(playTimeLabel(65)).toBe('01:05');
        expect(playTimeLabel(3725)).toBe('1:02:05');
    });
});

describe('bloques del editor', () => {
    it.each(SNIPPETS as { label: string; code: string }[])('"$label" es Koedan válido', ({ code }) => {
        expect(new KParser().analyze(code).diagnostics).toEqual([]);
    });
});
