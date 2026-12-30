// DRM-025 — una partida sigue donde estaba aunque el guion cambie.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { marksOf, relocate } from '../src/core/anchor.ts';
import { currentFile } from '../src/core/moved.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { ReadProgress } from '../src/core/ReadProgress.ts';
import { parseSaveFile } from '../src/core/SaveManager.ts';
import { GameState, SAVE_VERSION } from '../src/core/State.ts';

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });

const parser = new KParser();
const marks = (script: string) => marksOf(parser.parse(script));
const BEFORE = 'narrate "Uno."\nwait 1s\nnarrate "Dos."\nwait 1s\nnarrate "Tres."';
/** Dónde queda la instrucción `index` de BEFORE. */
const after = (script: string, index: number) => relocate(marks(BEFORE), marks(script), index);

describe('situar una partida en un guion cambiado', () => {
    it('sin cambios, sigue en su sitio', () => {
        expect(after(BEFORE, 2)).toEqual({ index: 2, exact: true });
    });

    it('con líneas nuevas arriba, sigue en la misma frase', () => {
        expect(after(`# nota\nwait 1s\nnarrate "Cero."\n${BEFORE}`, 2)).toEqual({ index: 4, exact: true });
    });

    it('con líneas quitadas arriba, también', () => {
        expect(after('narrate "Dos."\nwait 1s\nnarrate "Tres."', 2)).toEqual({ index: 0, exact: true });
    });

    it('una frase corregida, con voz o con otra pose sigue siendo la suya', () => {
        expect(after(BEFORE.replace('"Dos."', '"Dos, corregido."'), 2)).toEqual({ index: 2, exact: true });
        const said = marks('ana:feliz "Hola." [001]\nwait 1s');
        expect(relocate(said, marks('wait 2s\nana:triste "Hola." [002]\nwait 1s'), 0)).toEqual({ index: 1, exact: true });
    });

    it('si la frase ya no está, sigue por lo que venía después y lo avisa', () => {
        expect(after('narrate "Uno."\nwait 1s\nnarrate "Tres."', 2)).toEqual({ index: 2, exact: false });
        expect(after('narrate "Otra cosa."', 4).exact).toBe(false);
        expect(after('', 4)).toEqual({ index: 0, exact: false });
    });

    it('al final del guion, sigue por lo añadido', () => {
        expect(after(`${BEFORE}\nnarrate "Cuatro."`, 5)).toEqual({ index: 5, exact: true });
    });

    it('las posiciones de una condición o una elección no cuentan', () => {
        const choice = 'choice\noption "Sí"\nnarrate "Va."\noption "No"\nnarrate "No va."\nendchoice\nnarrate "Fin."';
        const grown = choice.replace('narrate "Va."', 'narrate "Va."\nnarrate "Y va."');
        const old = parser.parse(choice), now = parser.parse(grown);
        const place = relocate(marksOf(old), marksOf(now), 0);
        expect(place).toEqual({ index: 0, exact: true });
        const end = relocate(marksOf(old), marksOf(now), old.length - 1);
        expect(end).toEqual({ index: now.length - 1, exact: true });
    });

    it('una partida antigua sigue por su índice, sin salirse del guion', () => {
        expect(relocate(null, marks(BEFORE), 3)).toEqual({ index: 3, exact: true });
        expect(relocate(undefined, marks(BEFORE), 30)).toEqual({ index: 5, exact: false });
    });

    it('en escenas muy largas y distintas no se queda pensando', () => {
        const long = (word: string) => Array.from({ length: 1500 }, (_, index) => `NARRATE.${word}${index}`).join(' ');
        const start = performance.now();
        expect(relocate(long('a'), long('b'), 700).exact).toBe(true); // mismas líneas, todas corregidas
        expect(performance.now() - start).toBeLessThan(1000);
    });
});

describe('formato de las partidas', () => {
    it('lleva su versión y rechaza las de un juego más nuevo', () => {
        const save = new GameState({ script: 'a b' }).toJSON();
        expect(save).toMatchObject({ saveVersion: SAVE_VERSION, script: 'a b' });
        expect(() => parseSaveFile(JSON.stringify({ ...save, saveVersion: SAVE_VERSION + 1 }))).toThrow(/más nueva/);
        expect(GameState.fromJSON(parseSaveFile('{"currentFile": "a.dan", "currentIndex": 3}')).script).toBeNull();
    });
});

describe('escenas que cambiaron de nombre', () => {
    it('la partida y lo leído siguen a la escena', () => {
        const moved = { 'cap01/scene_01': 'cap01/bosque' };
        expect(currentFile(moved, 'cap01/scene_01.dan')).toBe('cap01/bosque.dan');
        expect(currentFile(moved, 'cap02/scene_01.dan')).toBe('cap02/scene_01.dan');
        expect(currentFile(moved, 'constructor.dan')).toBe('constructor.dan');

        const read = new ReadProgress(null);
        read.add('cap01/scene_01.dan', ['a']);
        read.follow(moved);
        expect([read.has('cap01/bosque.dan', 'a'), read.hasScene('cap01/scene_01.dan')]).toEqual([true, false]);
    });
});
