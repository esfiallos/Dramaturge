import { describe, expect, it } from 'vitest';
import { addEntrance, insertCommand, outline, setCast } from '../dev/editor/editing.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import { checkContent, type ProjectContent } from '../src/core/lang/content.ts';
import { stageBefore } from '../src/core/lang/stage.ts';

const content: ProjectContent = {
    actors: ['ana', 'leo', 'eva'].map((id) => ({ id, name: id.toUpperCase(), poses: ['neutral'] })),
    puzzles: [], scenes: [], backgrounds: [], music: [], sounds: [],
};
const apply = (source: string, edit: { from: number; to: number; insert: string } | null) =>
    edit && source.slice(0, edit.from) + edit.insert + source.slice(edit.to);

describe('quién está en escena', () => {
    const atEnd = (source: string, carried?: string[]) => [...stageBefore(outline(source), carried).at(-1)!].sort();

    it('entra y sale', () => {
        expect(atEnd('show ana:neutral at left\nshow leo:neutral at right\nhide ana')).toEqual(['leo']);
        expect(atEnd('hide ana', ['ana', 'leo'])).toEqual(['leo']);
    });
    it('tras una condición, quien pudo entrar por algún camino', () => {
        expect(atEnd('if flag.a == true\nshow ana:neutral at left\nelse\nshow leo:neutral at left\nendif')).toEqual(['ana', 'leo']);
        expect(atEnd('show ana:neutral at left\nif flag.a == true\nhide ana\nendif')).toEqual(['ana']);
        expect(atEnd('show ana:neutral at left\nif flag.a == true\nhide ana\nelse\nhide ana\nendif')).toEqual([]);
    });
    it('una rama no ve a quien entró en la otra', () => {
        expect(stageBefore(outline('if flag.a == true\nshow ana:neutral at left\nelse\nmove ana flip\nendif'))[3].size).toBe(0);
    });
});

describe('avisos de orden', () => {
    const check = (source: string, carried?: string[]) =>
        checkContent(source, outline(source), { ...content, carried }).map(({ line, absent }) => [line, absent]);

    it('señala a quien actúa sin haber entrado', () => {
        expect(check('move ana flip\nhide leo\ncamera zoom 1.3 at eva 1s')).toEqual([[1, 'ana'], [2, 'leo'], [3, 'eva']]);
    });
    it('deja hablar y mover la cámara sin estar a la vista', () => {
        expect(check('ana:neutral "Hola."\ncamera zoom 1.3 at left 1s\ncamera pan to 0.3 0.5 1s')).toEqual([]);
    });
    it('no avisa si pudo venir de la escena anterior', () => {
        expect(check('move ana flip', ['ana'])).toEqual([]);
        expect(check('hide ana\nmove ana flip', ['ana'])).toEqual([[2, 'ana']]);
    });
});

describe('editor', () => {
    const insert = (source: string, id: string, carried?: string[]) =>
        apply(source, insertCommand(source, outline(source), source.length, COMMANDS.find((command) => command.id === id)!, { ...content, carried }))!.split('\n').at(-1);

    it('propone a quien puede actuar', () => {
        const source = 'show ana:neutral at left\nshow leo:neutral at right\nhide leo';
        expect(insert(source, 'move')).toMatch(/^move ana /);
        expect(insert(source, 'show')).toMatch(/^show leo:/);
        expect(insert('narrate "a"', 'move', ['eva'])).toMatch(/^move eva /);
    });
    it('añade la entrada antes, con su sangría o fuera de «a la vez»', () => {
        const enter = (source: string, index: number) => {
            const statements = outline(source);
            return apply(source, addEntrance(source, statements, statements[index], 'ana', content));
        };
        expect(enter('if flag.a == true\n    move ana flip\nendif', 1))
            .toBe('if flag.a == true\n    show ana:neutral at center\n    move ana flip\nendif');
        expect(enter('parallel\n    move ana flip\nend', 1)).toBe('show ana:neutral at center\nparallel\n    move ana flip\nend');
    });
    it('escribe el reparto elegido', () => {
        const cast = (source: string, names: string[]) => apply(source, setCast(source, outline(source), names));
        expect(cast('pawn ana\nwait 1s', ['ana', 'leo'])).toBe('pawn ana, leo\nwait 1s');
        expect(cast('pawn ana, leo\nwait 1s', ['leo'])).toBe('pawn leo\nwait 1s');
        expect(cast('pawn ana, leo', ['leo', 'ana'])).toBeNull();
        expect(cast('wait 1s\npawn ana\nwait 2s', [])).toBe('wait 1s\nwait 2s');
        expect(cast('pawn ana\nwait 1s\npawn leo\nwait 2s', ['leo', 'eva'])).toBe('pawn leo, eva\nwait 1s\nwait 2s');
        expect(cast('# nota\nwait 1s', ['ana'])).toBe('# nota\npawn ana\nwait 1s');
        expect(cast('# nota', ['ana'])).toBe('# nota\npawn ana\n');
        expect(cast('', ['ana'])).toBe('pawn ana\n');
    });
    it('los guiones del proyecto respetan el orden', () => {
        const scripts = import.meta.glob<string>('../public/scripts/**/*.dan', { query: '?raw', import: 'default', eager: true });
        for (const [path, source] of Object.entries(scripts)) {
            const ids = ['valeria', 'miki', 'detective'].map((id) => ({ id, name: id, poses: [] }));
            expect(checkContent(source, outline(source), { ...content, actors: ids }).filter(({ absent }) => absent), path).toEqual([]);
        }
    });
});
