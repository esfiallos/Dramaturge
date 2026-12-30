import { beforeEach, describe, expect, it, vi } from 'vitest';
import { favorites, findTools, mostUsed, toggleFavorite, TOOLS, toolOf, usedIn } from '../dev/editor/tools.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { KParser } from '../src/core/parser/Parser.ts';

const ids = (query: string, used?: Map<string, number>) => findTools(query, used).map(({ id }) => id);

describe('herramientas del editor', () => {
    it('ofrece todos los comandos que se pueden insertar, una vez', () => {
        const all = TOOLS.map(({ id }) => id);
        expect(new Set(all).size).toBe(all.length);
        expect(COMMANDS.filter(({ hidden }) => !hidden).every(({ id }) => all.includes(id))).toBe(true);
        expect(all).toEqual(expect.arrayContaining(['voice', 'cast']));
    });
    it('busca por nombre, por lo que hace y por sus opciones, sin tildes', () => {
        expect(ids('dialogo')[0]).toBe('dialogue');
        expect(ids('zoo')[0]).toBe('zoom');
        expect(ids('decision')).toEqual(['choice']);
        expect(ids('iris')).toEqual(['background', 'picture', 'picture-hide', 'goto']);
        expect(ids('pantalla color')).toContain('flash');
        expect(ids('voz')[0]).toBe('voice');
        expect(ids('xyz')).toEqual([]);
    });
    it('a igualdad, antes lo que ya usa la escena', () => {
        const [first, second] = ids('inventario');
        expect(ids('inventario', new Map([[second, 3]])).slice(0, 2)).toEqual([second, first]);
    });
    it('cuenta lo que usa una escena, sin lo que no se puede insertar', () => {
        const used = usedIn(new KParser().outline('pawn miki\nnarrate "A"\nnarrate "B"\naudio.bgm play[x]\nwait 1s\nwait 1s\nwait 1s'));
        expect(mostUsed(used).map(({ id }) => id)).toEqual(['wait', 'narrate', 'music']);
    });
});

describe('favoritos', () => {
    let saved: string | null;
    beforeEach(() => {
        saved = null;
        vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value; } });
    });
    it('se ponen y se quitan, y sobreviven a datos dañados o a comandos que ya no existen', () => {
        toggleFavorite('shake');
        expect(favorites()).toContain(toolOf('shake'));
        toggleFavorite('shake');
        expect(favorites()).not.toContain(toolOf('shake'));
        saved = '["wait","antiguo"]';
        expect(favorites()).toEqual([toolOf('wait')]);
        saved = '[]';
        expect(favorites()).toEqual([]);
        saved = '{mal';
        expect(favorites().length).toBeGreaterThan(5);
    });
});
