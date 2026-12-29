import { describe, expect, it } from 'vitest';
import { adaptEdit, applyStyle, backspace, enter, outline, type Edit } from '../dev/editor/editing.ts';
import { parseMarkup, plainText, sliceMarkup, toggleStyle } from '../src/core/markup.ts';
import { KParser } from '../src/core/parser/Parser.ts';

const runs = (source: string) => parseMarkup(source).runs.map(({ text, style }) => [text, style]);
const kinds = (source: string) => parseMarkup(source).problems.map(({ kind }) => kind);

describe('marcado de texto', () => {
    it('separa los tramos y combina estilos, también cruzados', () => {
        expect(runs('Eso {rojo}no{/rojo}.')).toEqual([['Eso ', {}], ['no', { color: 'rojo' }], ['.', {}]]);
        expect(runs('{b}a{color #A04040}b{/b}c{/color}')).toEqual([['a', { bold: true }], ['b', { bold: true, color: '#a04040' }], ['c', { color: '#a04040' }]]);
        expect(kinds('{b}a{i}b{/b}c{/i}')).toEqual([]);
    });
    it('una llave escapada o una etiqueta que no existe se ven tal cual', () => {
        expect(plainText('\\{b} y {foo} y { suelta')).toBe('{b} y {foo} y { suelta');
        expect(kinds('\\{b} {foo} { suelta')).toEqual(['unknown']);
        expect(kinds('{color rojo}a')).toEqual(['unknown']);
    });
    it('sin cerrar llega al final; cerrar de más no hace nada', () => {
        expect(runs('a{b}b')).toEqual([['a', {}], ['b', { bold: true }]]);
        expect(kinds('a{b}b')).toEqual(['unclosed']);
        expect(kinds('a{/b}b')).toEqual(['unopened']);
        expect(plainText('a{/b}b')).toBe('ab');
    });
    it('corta sin dejar etiquetas sueltas', () => {
        expect(sliceMarkup('{rojo}hola{/rojo} tú', 8)).toBe('{rojo}la{/rojo} tú');
        expect(sliceMarkup('{rojo}hola{/rojo} tú', 0, 8)).toBe('{rojo}ho{/rojo}');
    });
    it('pone un estilo, lo quita y cambia de color', () => {
        const red = toggleStyle('hola tú', 0, 4, { color: 'rojo' });
        expect(red).toEqual({ text: '{rojo}hola{/rojo} tú', from: 6, to: 10 });
        expect(toggleStyle(red.text, 6, 10, { color: 'rojo' }).text).toBe('hola tú');
        expect(toggleStyle(red.text, 6, 10, { color: 'azul' }).text).toBe('{azul}hola{/azul} tú');
        expect(toggleStyle(red.text, 8, 20, { bold: true }).text).toBe('{rojo}ho{b}la{/b}{/rojo}{b} tú{/b}');
        expect(toggleStyle('{rojo}{b}a{/b}{/rojo}', 0, 21, null).text).toBe('a');
    });
    it('avisa en el guion, en su sitio', () => {
        const [problem] = new KParser().analyze('narrate "Uno {rjo}dos{/rjo}."').diagnostics;
        expect(problem).toMatchObject({ line: 1, column: 14, severity: 'warning' });
        expect(problem.suggestion).toContain('{rojo}');
        expect(new KParser().analyze('narrate "{rojo}a{/rojo}"').diagnostics).toEqual([]);
        expect(new KParser().analyze('puzzle P1 pass:"{b}a" fail:"b"').diagnostics).toHaveLength(1);
    });
});

describe('escribir con estilos', () => {
    const at = (marked: string) => {
        const from = marked.indexOf('|');
        const to = marked.lastIndexOf('|') === from ? from : marked.lastIndexOf('|') - 1;
        const source = marked.replaceAll('|', '');
        return { source, statements: outline(source), from, to };
    };
    const show = (source: string, edit: Edit | null) => {
        if (!edit) return null;
        const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
        return `${result.slice(0, edit.cursor)}|${result.slice(edit.cursor)}`;
    };
    const type = (marked: string, insert: string) => {
        const { source, statements, from, to } = at(marked);
        return show(source, adaptEdit(source, statements, from, to, insert));
    };
    const press = (action: typeof enter, marked: string) => {
        const { source, statements, from } = at(marked);
        return show(source, action(source, statements, from));
    };

    it.each([
        ['borrar el final de un estilo', 'narrate "{b}ho|la{/b} t|ú"', '', 'narrate "{b}ho|{/b}ú"'],
        ['borrar el principio', 'narrate "a|b{b}ho|la{/b}"', '', 'narrate "a|{b}la{/b}"'],
        ['borrarlo entero', 'narrate "a|{b}b{/b}|c"', '', 'narrate "a|c"'],
        ['cambiar la palabra conserva el estilo', 'narrate "{b}|hola|{/b}"', 'x', 'narrate "{b}x|{/b}"'],
        ['unir dos textos', 'narrate "{b}ho|la{/b}"\nnarrate "{i}ad|iós{/i}"', '', 'narrate "{b}ho{/b}|{i}iós{/i}"'],
        ['pegar párrafos en medio', 'narrate "{b}ho|la{/b}"', 'x\ny', 'narrate "{b}ho{/b}x"\nnarrate "y|{b}la{/b}"'],
    ])('%s', (_name, before, insert, after) => expect(type(before, insert)).toBe(after));

    it('Enter parte el estilo en dos', () => {
        expect(press(enter, 'narrate "{b}ho|la{/b}"')).toBe('narrate "{b}ho{/b}"\nnarrate "|{b}la{/b}"');
        expect(press(enter, 'valeria:triste "{b}hola|{/b}"')).toBe('valeria:triste "{b}hola{/b}"\nvaleria:triste "|"');
    });
    it('Retroceso salta las etiquetas y borra lo que se ve', () => {
        expect(press(backspace, 'narrate "{b}hola{/b}|"')).toBe('narrate "{b}hol|{/b}"');
        expect(press(backspace, 'narrate "a{b}|b{/b}"')).toBe('narrate "|{b}b{/b}"');
        expect(press(backspace, 'narrate "{b}a{/b}|"')).toBe('narrate "|"');
        expect(press(backspace, 'narrate "hola|"')).toBeNull();
        expect(press(backspace, 'valeria:triste "{b}|a{/b}"')).toBe('narrate "|{b}a{/b}"');
    });
    it('aplica el estilo a cada texto de la selección', () => {
        const { source, statements, from, to } = at('narrate "ho|la"\nwait 1s\nnarrate "a|diós"');
        const edit = applyStyle(source, statements, from, to, { bold: true })!;
        const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
        expect(result).toBe('narrate "ho{b}la{/b}"\nwait 1s\nnarrate "{b}a{/b}diós"');
        expect(result.slice(edit.anchor, edit.head)).toBe('la{/b}"\nwait 1s\nnarrate "{b}a');
        expect(applyStyle('wait 1s', outline('wait 1s'), 0, 4, { bold: true })).toBeNull();
    });
});
