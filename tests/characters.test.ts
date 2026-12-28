import { describe, expect, it } from 'vitest';
import { aliasFor, derive, dossierOf, idFrom, imagesIn, ownerOf, problemsOf, styleName, styleOf, styleProblem, stylesIn } from '../dev/characters/rules.ts';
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
    it('ID de un dato o un lugar, sin repetir', () => {
        expect(idFrom('Su niñez', [])).toBe('su_ninez');
        expect(idFrom('La mansión', ['la_mansion'])).toBe('la_mansion_2');
        expect(idFrom('¿?', [])).toBe('');
    });
    it('la ficha vacía no se guarda', () => {
        expect(dossierOf(' ', '', [])).toEqual({});
        expect(dossierOf('Guía', '', [{ id: 'a', label: ' A ', text: 'b', secret: false }])).toEqual({ role: 'Guía', facts: [{ id: 'a', label: 'A', text: 'b' }] });
    });
    it('las imágenes de una subcarpeta también sirven de pose', () => {
        expect(imagesIn('ana', ['ana/feliz', 'ana/gala/feliz', 'anabel/x'])).toEqual(['feliz', 'gala/feliz']);
        expect(aliasFor('gala/feliz', 'ana', [])).toBe('gala_feliz');
    });
    it('los estilos son las carpetas de dentro de la suya', () => {
        expect(stylesIn('ana', ['ana', 'ana/gala', 'anabel', 'anabel/gala', 'v'])).toEqual(['gala']);
        expect(['feliz', 'gala/feliz'].map(styleOf)).toEqual(['', 'gala']);
        expect(styleName('De Gálá')).toBe('de_gala');
        expect(styleProblem('Gala', ['gala'])).toContain('Ya tiene');
        expect(styleProblem('../', [])).toContain('Escribe');
        expect(styleProblem('Invierno', ['gala'])).toBeNull();
    });
    it('una carpeta tiene un solo dueño, también sus subcarpetas', () => {
        expect(['v', 'V/gala'].map((folder) => ownerOf(folder, [valeria])?.id)).toEqual(['valeria', 'valeria']);
        expect(ownerOf('va', [valeria])).toBeUndefined();
    });
});

describe('revisión de un personaje', () => {
    it('acepta uno correcto, nuevo o ya guardado', () => {
        expect(fields(ana)).toEqual([]);
        expect(fields(valeria, valeria)).toEqual([]);
    });
    it('señala los datos a medio escribir', () => {
        expect(fields({ ...ana, facts: [{ id: 'a', label: 'A', text: 'b' }, { id: '', label: '', text: 'b' }, { id: 'c', label: 'C', text: '' }] })).toEqual(['facts.1', 'facts.2']);
    });
    it('no deja repetir ID ni prefijo, aunque cambien las mayúsculas', () => {
        expect(fields({ ...ana, id: 'Valeria', voicePrefix: 'val_' })).toEqual(['id', 'voicePrefix']);
    });
    it('no deja que uno nuevo se quede con la carpeta de otro', () => {
        expect(fields({ ...ana, id: 'v', basePath: '/assets/sprites/v/', poses: [{ alias: 'a', file: 'v_idle' }] })).toEqual(['id']);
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
