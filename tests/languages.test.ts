// tests/languages.test.ts — página «Idiomas»: qué textos encuentra y cómo cuenta lo que falta.

import { expect, it } from 'vitest';
import { collectTexts, progress, sceneTexts, sortTexts, textProblem, type TextSources, unusedTexts } from '../dev/languages/rules.ts';

const SOURCES: TextSources = {
    scenes: [{ scene: 'cap01/scene_01', name: 'Capítulo 1', text: 'act "La llegada"\nvaleria:feliz "Hola."\nnarrate "…"' }, { scene: 'extras/epilogo', name: 'Epílogo', text: 'narrate "Hola."\nnarrate "Adiós."' }],
    puzzles: [{ id: 'P01', text: JSON.stringify({ title: 'Reloj', text: '¿Qué hora es?', pieces: [], answer: { type: 'lock', wheels: 'digits', code: '12' }, hints: ['Mira la sombra.'] }) }, { id: 'P02', text: '{roto' }],
    characters: [{ id: 'valeria', name: 'Valeria', role: 'Cartógrafa', basePath: '/', poses: [] }] as never,
    places: [], items: [{ id: 'farol', name: 'Farol viejo', text: 'Aún arde.' }], titles: [], cgs: [], moments: [], endings: [{ id: 'fin', name: 'Buen final' }], ui: { menus: { title: [{ id: 'load', label: 'Recuerdos' }] }, panels: [{ id: 'g', title: 'Glosario', blocks: [{ type: 'text', text: 'Aldenmoor: el bosque.' }] }] }, novel: ['Dramaturge'], engine: ['Continuar'],
};

it('saca los textos de un guion con quien los dice', () => {
    const script = 'miki:neutral "Uno." [001]\n# "nota"\nchoice "¿Entras?"\n    option "Sí"\n        set flag.a = true\nendchoice\npuzzle P01 pass:"Bien" fail:"Mal"\ngive llave_maestra';
    const texts = sceneTexts(script, { miki: 'Miki' });
    expect(texts.slice(0, 2)).toEqual([{ text: 'Uno.', note: 'Miki' }, { text: 'Sí', note: 'Opción' }]);
    expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['Bien', 'Mal']));
    // El nombre de un objeto del catálogo se traduce allí.
    expect(sceneTexts('set inventory.add farol\nset inventory.add gran_vela', {}, SOURCES.items)).toEqual([{ text: 'Gran vela', note: 'Objeto' }]);
});

it('reúne cada texto una sola vez y salta lo que no tiene letras', () => {
    const groups = collectTexts(SOURCES);
    const all = groups.flatMap(({ entries }) => entries.map(({ text }) => text));
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(['La llegada', 'Hola.', 'Adiós.', 'Reloj', '¿Qué hora es?', 'Mira la sombra.', 'Valeria', 'Cartógrafa', 'Farol viejo', 'Aún arde.', 'Dramaturge', 'Buen final', 'Recuerdos', 'Glosario', 'Aldenmoor: el bosque.', 'Extras', 'Epilogo', 'Continuar']);
});

it('cuenta lo hecho, aparta lo que ya no se usa y guarda en orden', () => {
    const groups = collectTexts(SOURCES);
    const texts = { 'Viejo.': 'Old.', 'Adiós.': 'Bye.', 'Hola.': 'Hi.', 'Reloj': '' };
    expect(progress(groups.flatMap(({ entries }) => entries), texts, { Continuar: 'Continue' })).toEqual({ done: 3, total: 18 });
    expect(unusedTexts(groups, texts)).toEqual(['Viejo.']);
    expect(Object.keys(sortTexts(groups, texts))).toEqual(['Hola.', 'Adiós.', 'Viejo.']);
});

it('avisa si se pierde un estilo o un hueco', () => {
    expect(textProblem('Un {rojo}no{/rojo}', 'A {rojo}no{/rojo}')).toBeNull();
    expect(textProblem('Un {rojo}no{/rojo}', '')).toBeNull();
    expect(textProblem('Un {rojo}no{/rojo}', 'A {red}no{/red}')).toContain('Falta {rojo} {/rojo}');
    expect(textProblem('Hola', '{name}')).toContain('Sobra {name}');
});
