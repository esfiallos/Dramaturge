import { describe, expect, it } from 'vitest';
import { playTimeLabel, sceneLabel } from '../src/ui/sceneLabel.ts';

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
