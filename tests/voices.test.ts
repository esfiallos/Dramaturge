import { describe, expect, it } from 'vitest';
import { outline } from '../dev/editor/editing.ts';
import { dialogueNear, matchFiles, nextVoice, numberLines, spareTakes, voiceLines, voiceSheet } from '../dev/voices/lines.ts';

const project = {
    actors: [{ id: 'val', name: 'Valeria', poses: ['n'] }, { id: 'vale', name: 'Valentín', poses: ['n'] }],
    voicePrefixes: { val: 'VAL_', vale: 'VALE_' },
    voices: ['VAL_001.mp3', 'VAL_004.webm', 'VALE_001.mp3', 'suelto.mp3'],
    voiceUses: [{ scene: 'cap02/a', actor: 'val', vo: '002' }, { scene: 'cap01/a', actor: 'val', vo: '004' }],
};
const script = 'val:n "Uno." [001]\nnarrate "Nada."\nif flag.a == true\n    val:n "Dice \\"dos\\"."\nendif\nvale:n "Tres." [007]\nval:n "Cuatro\nlíneas."';
const lines = () => voiceLines(outline(script), project);
const file = (name: string) => ({ name }) as File;

describe('voces de la escena', () => {
    it('sabe qué está grabado, qué falta y qué no tiene voz', () => {
        expect(lines().map(({ state, file: take }) => [state, take])).toEqual([
            ['ready', 'VAL_001.mp3'], ['none', undefined], ['pending', undefined], ['none', undefined]]);
    });
    it('el número siguiente no choca con otras escenas ni con lo grabado', () => {
        expect(nextVoice('val', lines(), project)).toBe('003'); // 001 aquí, 002 en otra escena, 004 grabado
        expect(nextVoice('vale', lines(), project)).toBe('002');
    });
    it('una voz nueva se pega al diálogo del cursor, o al último antes de él', () => {
        const statements = outline(script);
        const near = (text: string) => dialogueNear(statements, script.indexOf(text))?.from;
        expect(near('Uno')).toBe(0);
        expect(near('Nada')).toBe(0);
        expect(near('líneas."')).toBe(script.lastIndexOf('val:n'));
        expect(dialogueNear(outline('wait 1s\nval:n "a"'), 2)).toBeNull();
    });
    it('numera lo que falta sin tocar los textos', () => {
        const { text, count } = numberLines(script, outline(script), project)!;
        expect(count).toBe(2);
        expect(text).toBe(script.replace('\\"dos\\"."', '\\"dos\\"." [003]').replace('líneas."', 'líneas." [005]'));
        expect(numberLines(text, outline(text), project)).toBeNull();
    });
    it('empareja por nombre y, el resto, en orden', () => {
        const { matches, left } = matchFiles([file('toma10.wav'), file('toma2.wav'), file('toma11.wav'), file('vale_007.mp3')], lines(), project);
        expect(matches.map(({ file: { name }, line }) => [name, line.index])).toEqual([['toma2.wav', 1], ['vale_007.mp3', 2], ['toma10.wav', 3]]);
        expect(left.map(({ name }) => name)).toEqual(['toma11.wav']);
    });
    it('encuentra las grabaciones sin usar y de quién son', () => {
        expect(spareTakes(lines(), 'cap01/a', project)).toEqual([
            { file: 'VAL_004.webm', actor: 'val', vo: '004' }, { file: 'VALE_001.mp3', actor: 'vale', vo: '001' }, { file: 'suelto.mp3' }]);
        expect(spareTakes(lines(), 'cap09/z', project).map((take) => take.file)).not.toContain('VAL_004.webm');
    });
    it('la hoja para grabar lleva el nombre del archivo', () => {
        expect(voiceSheet(lines(), project).split('\n')[1]).toBe('"VAL_001","Valeria","n","Uno.","sí","1"');
    });
});
