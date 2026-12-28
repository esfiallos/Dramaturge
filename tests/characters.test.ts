import { describe, expect, it } from 'vitest';
import { aliasFor, derive, folderProblem, imagesIn, problemsOf } from '../dev/characters/rules.ts';
import type { CharacterData } from '../src/core/models/Character.ts';

const valeria: CharacterData = {
    id: 'valeria', name: 'Valeria', basePath: '/assets/sprites/v/', voicePrefix: 'VAL_', poses: [{ alias: 'neutral', file: 'v_idle' }],
};
const project = { characters: [valeria], sprites: ['v/v_idle', 'v/v_sad', 'ana/feliz'], voices: ['VAL_001.mp3', 'VAL_002.webm'] };
const ana: CharacterData = { id: 'ana', name: 'Ana', basePath: '/assets/sprites/ana/', voicePrefix: 'ANA_', poses: [{ alias: 'feliz', file: 'feliz' }] };
const fields = (draft: CharacterData, original: CharacterData | null = null) => problemsOf(draft, original, project).map(({ field }) => field);

describe('datos que se deducen', () => {
    it('ID sin tildes y prefijo que no choca con otro', () => {
        expect(derive('El Guardián', [])).toEqual({ id: 'el_guardian', voicePrefix: 'ELG_' });
        expect(derive('Valentín', [valeria])).toEqual({ id: 'valentin', voicePrefix: 'VALE_' });
        expect(derive('Val', [valeria]).voicePrefix).toBe('VAL2_');
        expect(derive('', [])).toEqual({ id: '', voicePrefix: '' });
    });
    it('nombre de pose desde el archivo, sin repetir', () => {
        expect(aliasFor('v_sad', 'valeria', [])).toBe('sad');
        expect(aliasFor('valeria-Feliz.png', 'valeria', [])).toBe('feliz');
        expect(aliasFor('feliz', 'ana', ['feliz'])).toBe('feliz_2');
    });
    it('las imágenes de una subcarpeta también sirven de pose', () => {
        expect(imagesIn('ana', ['ana/feliz', 'ana/gala/feliz', 'anabel/x'])).toEqual(['feliz', 'gala/feliz']);
        expect(aliasFor('gala/feliz', 'ana', [])).toBe('gala_feliz');
    });
    it('carpetas nuevas: nombre válido y sin repetir', () => {
        expect(folderProblem('ana/gala', ['ana'])).toBeNull();
        expect(folderProblem('Ana', ['ana'])).toContain('Ya existe');
        for (const path of ['', '/ana', 'ana/', '../x', 'mi ropa']) expect(folderProblem(path, [])).toContain('Usa letras');
    });
});

describe('revisión de un personaje', () => {
    it('acepta uno correcto, nuevo o ya guardado', () => {
        expect(fields(ana)).toEqual([]);
        expect(fields(valeria, valeria)).toEqual([]);
    });
    it('no deja repetir ID ni prefijo, aunque cambien las mayúsculas', () => {
        expect(fields({ ...ana, id: 'Valeria', voicePrefix: 'val_' })).toEqual(['id', 'voicePrefix']);
    });
    it('no deja usar como ID un sitio del escenario', () => expect(fields({ ...ana, id: 'left' })).toEqual(['id']));
    it('no deja cambiar el prefijo si ya hay grabaciones', () => {
        expect(fields({ ...valeria, voicePrefix: 'VLR_' }, valeria)).toEqual(['voicePrefix']);
    });
    it('señala la pose repetida, sin nombre o sin imagen', () => {
        const poses = [{ alias: 'feliz', file: 'feliz' }, { alias: 'feliz', file: 'feliz' }, { alias: '', file: 'feliz' }, { alias: 'triste', file: 'llora' }];
        expect(fields({ ...ana, poses })).toEqual(['poses.1', 'poses.2', 'poses.3']);
        expect(fields({ ...ana, poses: [] })).toEqual(['poses']);
    });
});
