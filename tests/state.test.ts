// tests/state.test.ts
//
// Tests unitarios de GameState y Character (DRM-011).

import { describe, it, expect } from 'vitest';
import { GameState, type GameStateSnapshot } from '../src/core/State.ts';
import { Character, type CharacterData } from '../src/core/models/Character.ts';

describe('GameState', () => {

    it('una partida nueva tiene los valores por defecto', () => {
        const state = new GameState();
        expect(state.currentFile).toBe('inicio.dan');
        expect(state.currentIndex).toBe(0);
        expect(state.highWaterMark).toBe(0);
        expect(state.flags).toEqual({});
        expect(state.inventory).toEqual([]);
        expect(state.audioSettings).toEqual({ bgmVolume: 0.5, sfxVolume: 0.8, voiceVolume: 1.0 });
        expect(state.visualState).toEqual({ bg: null, sprites: {}, mode: null, bgm: null });
        expect(state.savedAt).toBeNull();
        expect(state.playTime).toBe(0);
    });

    it('setFlag convierte el texto del parser a su tipo nativo', () => {
        const state = new GameState();
        state.setFlag('a', 'true');
        state.setFlag('b', 'false');
        state.setFlag('c', '3');
        state.setFlag('d', '1.5');
        state.setFlag('e', 'aldric');
        expect(state.flags).toEqual({ a: true, b: false, c: 3, d: 1.5, e: 'aldric' });
    });

    it('getFlag devuelve el fallback solo si el flag no existe', () => {
        const state = new GameState({ flags: { cero: 0, falso: false } });
        expect(state.getFlag('cero', 99)).toBe(0);
        expect(state.getFlag('falso', true)).toBe(false);
        expect(state.getFlag('nada')).toBeNull();
        expect(state.getFlag('nada', 'x')).toBe('x');
    });

    it('el inventario no admite duplicados', () => {
        const state = new GameState();
        state.addItem('llave');
        state.addItem('llave');
        expect(state.inventory).toEqual(['llave']);
        expect(state.hasItem('llave')).toBe(true);
        state.removeItem('llave');
        expect(state.hasItem('llave')).toBe(false);
    });

    it('toJSON → fromJSON conserva toda la partida', () => {
        const state = new GameState();
        state.currentFile = 'cap02/scene_01';
        state.currentIndex = 12;
        state.highWaterMark = 10;
        state.setFlag('miki_confio', 'true');
        state.addItem('llave_maestra');
        state.visualState.bg = 'mansion';
        state.visualState.sprites.left = { actorId: 'valeria', path: '/assets/sprites/v/v_idle' };
        state.visualState.bgm = { track: 'track_01', vol: 0.4 };
        state.playTime = 321;

        const snapshot: GameStateSnapshot = JSON.parse(JSON.stringify(state.toJSON()));
        expect(GameState.fromJSON(snapshot).toJSON()).toEqual(state.toJSON());
    });

    it('toJSON devuelve copias: modificar el snapshot no altera el estado', () => {
        const state = new GameState({ flags: { a: 1 }, inventory: ['x'] });
        const snapshot = state.toJSON();
        snapshot.flags.a = 2;
        snapshot.inventory.push('y');
        expect(state.flags.a).toBe(1);
        expect(state.inventory).toEqual(['x']);
    });

    it('un save antiguo con campos faltantes se completa con los valores por defecto', () => {
        const state = GameState.fromJSON({
            currentFile: 'cap01/scene_01',
            currentIndex: 4,
            audioSettings: { bgmVolume: 0.2 },
            visualState: { bg: 'forest' },
        });
        expect(state.highWaterMark).toBe(0);
        expect(state.audioSettings).toEqual({ bgmVolume: 0.2, sfxVolume: 0.8, voiceVolume: 1.0 });
        expect(state.visualState).toEqual({ bg: 'forest', sprites: {}, mode: null, bgm: null });
    });

    it('reset borra la partida pero conserva los ajustes de audio', () => {
        const state = new GameState({ audioSettings: { bgmVolume: 0.1, sfxVolume: 0.2, voiceVolume: 0.3 } });
        state.setFlag('x', 'true');
        state.addItem('llave');
        state.currentIndex = 9;
        state.reset();
        expect(state.flags).toEqual({});
        expect(state.inventory).toEqual([]);
        expect(state.currentIndex).toBe(0);
        expect(state.audioSettings).toEqual({ bgmVolume: 0.1, sfxVolume: 0.2, voiceVolume: 0.3 });
    });
});

describe('Character', () => {

    const valeria: CharacterData = {
        id: 'valeria',
        name: 'Valeria',
        basePath: '/assets/sprites/v/',
        voicePrefix: 'VAL_',
        poses: [{ alias: 'neutral', file: 'v_idle' }, { alias: 'triste', file: 'v_sad' }],
    };

    it('resuelve la ruta del sprite por alias de pose', () => {
        const character = new Character(valeria);
        expect(character.getSprite('neutral')).toBe('/assets/sprites/v/v_idle');
        expect(character.getSprite('triste')).toBe('/assets/sprites/v/v_sad');
    });

    it('una pose inexistente lanza un error con el nombre del personaje', () => {
        const character = new Character(valeria);
        expect(() => character.getSprite('feliz')).toThrow(/feliz.*valeria/);
    });

    it('tolera poses vacías o nulas', () => {
        const character = new Character({ ...valeria, poses: [null, { alias: 'neutral', file: 'v_idle' }] });
        expect(character.getSprite('neutral')).toBe('/assets/sprites/v/v_idle');
    });
});
