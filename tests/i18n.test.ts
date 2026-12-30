// tests/i18n.test.ts — traducciones: qué se traduce, qué no cambia y qué falta.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dramaturge } from '../src/core/Engine.ts';
import { t, useLanguage } from '../src/core/i18n.ts';
import { KParser } from '../src/core/parser/Parser.ts';
import { GameState } from '../src/core/State.ts';
import { MENUS } from '../src/core/interface.ts';
import { mapCharacter } from '../src/core/texts.ts';
import { isCorrect } from '../src/modules/puzzle/answers.ts';
import { mapPuzzle } from '../src/modules/puzzle/texts.ts';
import type { PuzzleFile } from '../src/modules/puzzle/types.ts';
import { pickLanguage } from '../src/ui/language.ts';
import EN from '../src/ui/lang/en.ts';

afterEach(() => useLanguage('es'));

/** Todo el código del juego, como texto. */
const SOURCES = Object.values(import.meta.glob('../src/**/*.{ts,js}', { query: '?raw', import: 'default', eager: true })) as string[];

describe('Textos de la interfaz', () => {
    /** Los que no van como `t('…')`: salen de una tabla. */
    const FROM_TABLES = ['Música', 'Efectos', 'Voces', 'Lenta', 'Normal', 'Rápida', 'Al instante', 'Grande', 'Muy grande', 'El doble', 'Sin límite'];

    it('el inglés del motor los tiene todos, y ninguno de más', () => {
        const used = new Set([...FROM_TABLES, ...Object.values(MENUS).flatMap((buttons) => buttons.map(({ label }) => label))]);
        for (const text of SOURCES) for (const [, key] of text.matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) used.add(key);
        const known = new Set(Object.keys(EN));
        expect([...used].filter((key) => !known.has(key))).toEqual([]);
        expect([...known].filter((key) => !used.has(key))).toEqual([]);
    });

    it('cada traducción conserva los huecos', () => {
        const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
        for (const [key, text] of Object.entries(EN)) expect(holes(text), key).toEqual(holes(key));
    });
});

describe('t()', () => {
    it('sin traducción se ve el original, y los estilos no son huecos', () => {
        useLanguage('en', { 'Hola, {name}': 'Hi, {name}', 'Vacío': '', 'Un {rojo}no{/rojo}': 'A {rojo}no{/rojo}' });
        expect(t('Hola, {name}', { name: 'Miki' })).toBe('Hi, Miki');
        expect(t('Vacío')).toBe('Vacío');
        expect(t('constructor')).toBe('constructor');
        expect(t('Un {rojo}no{/rojo}')).toBe('A {rojo}no{/rojo}');
    });
});

describe('Idioma inicial', () => {
    const LANGUAGES = { source: { id: 'es', name: 'Español' }, languages: [{ id: 'en', name: 'English' }, { id: 'pt-BR', name: 'Português' }] };
    it.each([
        ['el elegido', 'en', ['es'], 'en'],
        ['uno elegido que ya no está', 'fr', ['en-US'], 'en'],
        ['el primero del navegador que haya', null, ['fr', 'pt-PT', 'en'], 'pt-BR'],
        ['ninguno conocido', null, ['ja'], 'es'],
    ])('%s', (_name, chosen, preferred, expected) => {
        expect(pickLanguage(LANGUAGES, chosen, preferred)).toBe(expected);
    });
});

describe('La historia', () => {
    it('se lee traducida, y la partida guarda el original', async () => {
        useLanguage('en', { 'Uno.': 'One.', 'Dos.': 'Two.', 'Sí': 'Yes' });
        const shown: string[] = [];
        const renderer = {
            isSkipLocked: false, hideTextBox: async () => {}, uncover: async () => {},
            typewriter: async (_name: string, text: string, done: () => void) => { shown.push(text); done(); },
            typeOnPage: async (lines: { text: string }[], done: () => void) => { shown.push(lines.map(({ text }) => text).join(' ')); done(); },
        };
        const engine = new Dramaturge({} as never, renderer as never, { stopVoice: vi.fn(), preloadVoice: vi.fn() } as never, new GameState());
        engine.choiceResolver = async ({ options }) => { shown.push(options.join('/')); return 0; };
        await engine.loadScript(new KParser().parse('narrate "Uno."\nchoice\noption "Sí"\noption "No"\nendchoice\nmode nvl\nnarrate "Dos."\nnarrate "Tres."'));
        for (let i = 0; i < 3; i++) await engine.next();
        expect(shown).toEqual(['One.', 'Yes/No', 'Two.', 'Two. Tres.']);
        expect(engine.backlog.map(({ text }) => text)).toEqual(['One.', 'Yes', 'Two.', 'Tres.']);
        expect(engine.state.toJSON().visualState.page!.map(({ text }) => text)).toEqual(['Dos.', 'Tres.']);
    });

    it('de un personaje se traduce lo que se lee, no lo que nombra el guion', () => {
        const map = (text: string) => `«${text}»`;
        const character = { id: 'v', name: 'Valeria', basePath: '/s/', poses: [{ alias: 'neutral', file: 'v' }], facts: [{ id: 'edad', label: 'Edad', text: '19' }] };
        expect(mapCharacter(character as never, map)).toEqual({ ...character, name: '«Valeria»', facts: [{ id: 'edad', label: '«Edad»', text: '«19»' }] });
    });

    it('un acertijo traducido acepta la respuesta en los dos idiomas', () => {
        const english: Record<string, string> = { roble: 'oak', 'La llave': 'The key', '¿Dónde?': 'Where?' };
        const map = (text: string) => english[text] ?? text;
        const puzzle: PuzzleFile = { title: '', text: '¿Dónde?', pieces: [{ type: 'cipher', message: 'La llave', method: 'caesar', key: '5' }], answer: { type: 'text', accept: ['roble'] } };
        const translated = mapPuzzle(puzzle, map);
        expect(translated).toMatchObject({ text: 'Where?', pieces: [{ message: 'The key', method: 'caesar', key: '5' }] });
        expect(isCorrect(translated.answer, 'oak')).toBe(true);
        expect(isCorrect(translated.answer, 'roble')).toBe(true);
    });
});
