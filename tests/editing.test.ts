import { describe, expect, it } from 'vitest';
import {
    adaptEdit, backspace, beginNarration, castNews, clampToText, enter, insertCommand, outline, remove, setValues, syncCast, type Edit,
} from '../dev/editor/editing.ts';
import { COMMANDS } from '../src/core/lang/commands.ts';
import type { ProjectContent } from '../src/core/lang/content.ts';
import { titleSpan, valuesOf } from '../src/core/lang/format.ts';
import { startAt } from '../src/core/lang/startAt.ts';
import { KParser } from '../src/core/parser/Parser.ts';

const content: ProjectContent = {
    actors: [{ id: 'valeria', name: 'Valeria', poses: ['neutral', 'triste'] }, { id: 'miki', name: 'Miki', poses: ['feliz'] }],
    puzzles: [{ id: 'P01', title: 'Uno' }], scenes: ['cap01/a'], backgrounds: ['forest'], music: ['m'], sounds: ['s'],
};
/** `|` marca el cursor; dos, una selección. */
function at(marked: string) {
    const from = marked.indexOf('|');
    const to   = marked.lastIndexOf('|') === from ? from : marked.lastIndexOf('|') - 1;
    const source = marked.replaceAll('|', '');
    return { source, statements: outline(source), from, to };
}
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

describe('escribir', () => {
    it.each([
        ['escapa comillas', 'narrate "Dijo |"', '"no"', 'narrate "Dijo \\"no\\"|"'],
        ['no sale del texto', '|valeria:triste "Hola"', 'x', 'valeria:triste "x|Hola"'],
        ['ni por el final', 'valeria:triste "Hola" [001]|', 'x', 'valeria:triste "Holax|" [001]'],
        ['une dos textos', 'narrate "Ho|la"\nwait 1s\nvaleria:triste "adi|ós"', '', 'narrate "Ho|ós"'],
        ['selección de la línea entera', '|valeria:triste "Hola"|', '', 'valeria:triste "|"'],
        ['hasta el final de otra línea', 'narrate "Ho|la"\nvaleria:triste "a"|', '', 'narrate "Ho|"'],
        ['líneas completas', '|narrate "a"\n|wait 1s', '', '|wait 1s'],
        ['borra un trozo del texto', 'narrate "a|bc|d"', '', 'narrate "a|d"'],
        ['del texto a una etiqueta', 'narrate "Ho|la"\nwa|it 1s\nwait 2s', '', 'narrate "Ho|"\nwait 2s'],
        ['de una etiqueta al texto', 'wa|it 1s\nvaleria:triste "adi|ós"', '', 'valeria:triste "|ós"'],
        ['pega varios párrafos', 'valeria:triste "a|z" [001]', 'b\nc', 'valeria:triste "ab" [001]\nvaleria:triste "c|z"'],
        ['pega prosa en una línea vacía', 'wait 1s\n|', 'Uno.\nDos.', 'wait 1s\nnarrate "Uno."\nnarrate "Dos.|"'],
        ['pega Koedan tal cual', '|', 'wait 1s\nfx flash white 1s', 'wait 1s\nfx flash white 1s|'],
        ['la barra del menú no es narración', 'wait 1s\n|', '/', 'wait 1s\n/|'],
        ['pega bajo una etiqueta', 'wait 1s|\nwait 2s', 'Uno.', 'wait 1s\nnarrate "Uno.|"\nwait 2s'],
    ])('%s', (_name, before, insert, after) => {
        expect(type(before, insert)).toBe(after);
    });

    it('empieza una narración en línea vacía, dentro de un bloque o bajo una etiqueta', () => {
        expect(press(beginNarration, 'if flag.a == true\n|\nendif')).toBe('if flag.a == true\n    narrate "|"\nendif');
        expect(press(beginNarration, 'wait 1s|')).toBe('wait 1s\nnarrate "|"');
        expect(press(beginNarration, 'narrate "a|"')).toBeNull();
    });
});

describe('teclas', () => {
    it.each([
        ['repite personaje', 'valeria:triste "Hola|" [001]', 'valeria:triste "Hola" [001]\nvaleria:triste "|"'],
        ['parte el texto', 'narrate "Uno.| Dos."', 'narrate "Uno."\nnarrate "|Dos."'],
        ['tras narración, línea vacía', 'narrate "Uno.|"', 'narrate "Uno."\n|'],
        ['sale de un diálogo vacío', 'valeria:triste "|"', '|'],
        ['bajo una condición, dentro', 'if flag.a == true|\nendif', 'if flag.a == true\n    |\nendif'],
    ])('Enter %s', (_name, before, after) => expect(press(enter, before)).toBe(after));

    it.each([
        ['quita una etiqueta', 'wait 1s|\nwait 2s', '|wait 2s'],
        ['diálogo → narración', 'valeria:triste "|Hola"', 'narrate "|Hola"'],
        ['une con el anterior', 'valeria:triste "Uno"\nnarrate "|Dos"', 'valeria:triste "Uno|Dos"'],
        ['línea vacía', 'narrate "a"\n|\nwait 1s', 'narrate "a|"\nwait 1s'],
        ['vacío', 'narrate "|"', '|'],
        ['línea en blanco encima', 'wait 1s\n\nnarrate "|a"', 'wait 1s\nnarrate "|a"'],
    ])('Retroceso %s', (_name, before, after) => expect(press(backspace, before)).toBe(after));
});

describe('comandos', () => {
    it('quitar una condición conserva lo de dentro', () => {
        const source = 'if flag.a == true\n    wait 1s\nelse\n    wait 2s\nendif\nwait 3s';
        const statements = outline(source);
        expect(show(source, remove(source, statements, statements[0]))).toBe('|    wait 1s\n    wait 2s\nwait 3s');
    });

    it.each(COMMANDS.filter(({ hidden }) => !hidden).map((command) => ({ id: command.id, command })))(
        '$id se inserta sin errores en cualquier sitio', ({ command }) => {
            for (const place of ['|', 'narrate "a|"\nwait 1s', 'if flag.a == true\n|\nendif', 'wait 1s\n/zo|']) {
                const { source, statements, from } = at(place);
                const result = show(source, insertCommand(source, statements, from, command, content))!.replace('|', '').replace('""', '"a"');
                expect(new KParser().analyze(result).diagnostics, result).toEqual([]);
            }
        });

    it('cambiar un dato no toca el texto ni el resto', () => {
        const source = '# nota\nvaleria:triste   "Di \\"a\\"\n   y b" [001]\nwait   1s';
        const statement = outline(source)[1];
        const edit = setValues(source, statement, { ...valuesOf(statement.instruction), actor: 'miki', pose: 'feliz' });
        expect(show(source, edit)!.replace('|', '')).toBe('# nota\nmiki:feliz "Di \\"a\\"\n   y b" [001]\nwait   1s');
    });

    it('mantiene el reparto', () => {
        const sync = (source: string) => {
            const edit = syncCast(source, outline(source), content);
            return edit && show(source, edit)!.replace('|', '');
        };
        expect(sync('# nota\nshow miki:feliz at left')).toBe('# nota\npawn miki\nshow miki:feliz at left');
        expect(sync('pawn valeria\nmiki:feliz "a"')).toBe('pawn valeria, miki\nmiki:feliz "a"');
        expect(sync('pawn miki\nmiki:feliz "a"\nnadie:x "b"')).toBeNull();
    });
});

describe('notas y títulos', () => {
    const cut = (note: string) => { const span = titleSpan(note); return span && note.slice(span.from, span.to); };

    it('un título va entre rayas; una raya suelta o un guion no lo son', () => {
        expect(['── La llegada ──', '=== Uno ===', '── Sin cierre', '──  ──'].map(cut)).toEqual(['La llegada', 'Uno', 'Sin cierre', '']);
        expect(['una nota', '- lista', '──────', '───'].map(cut)).toEqual([null, null, null, null]);
    });
    it('se inserta con el cursor entre las rayas', () => {
        const title = COMMANDS.find(({ id }) => id === 'title')!;
        expect(show('wait 1s', insertCommand('wait 1s', outline('wait 1s'), 7, title, content))).toBe('wait 1s\n# ── | ──');
    });
    it('el cursor no entra en las rayas y pegar varias líneas no lo rompe', () => {
        const source = '# ── Uno ──';
        const statements = outline(source);
        expect([0, 6, 11].map((pos) => clampToText(source, statements, pos))).toEqual([5, 6, 8]);
        expect(show(source, adaptEdit(source, statements, 8, 8, ' y\ndos'))).toBe('# ── Uno y dos| ──');
    });
    it('retroceso quita el título vacío y respeta el escrito', () => {
        expect(show('# ──  ──', backspace('# ──  ──', outline('# ──  ──'), 5))).toBe('|');
        expect(show('# ── a ──', backspace('# ── a ──', outline('# ── a ──'), 5))).toBe('# ── |a ──');
    });
    it('una nota nueva lleva su espacio', () => {
        const note = COMMANDS.find(({ id }) => id === 'note')!;
        expect(show('wait 1s', insertCommand('wait 1s', outline('wait 1s'), 7, note, content))).toBe('wait 1s\n# |');
    });
});

it('cuenta los cambios del reparto', () => {
    expect(castNews([], [], 2)).toBeNull();
    expect(castNews(['Miki'], [], 3)).toBe('Miki entra en el reparto. Ahora son 3 personajes.');
    expect(castNews(['Ana', 'Eva'], ['Miki'], 1)).toBe('Ana y Eva entran en el reparto; Miki sale del reparto. Ahora es 1 personaje.');
    expect(castNews([], ['Miki'], 0)).toBe('Miki sale del reparto. Ya no queda nadie.');
});

describe('probar desde aquí', () => {
    const from = (source: string, line: number) => startAt(outline(source), line);

    it('prepara fondo, personajes con su última pose y datos', () => {
        const { prologue, line } = from('pawn valeria\nbg.set forest\nshow valeria:neutral at left\nvaleria:triste "a"\nwait 1s\nset flag.a = true\nnarrate "b"', 6);
        expect(prologue).toBe('pawn valeria\nbg.set forest\nshow valeria:triste at left\nset flag.a = true');
        expect(line).toBe(6);
    });
    it('elige la rama que lleva al destino', () => {
        const source = 'if flag.a == true\nbg.set uno\nelse\nbg.set dos\nnarrate "x"\nendif\nnarrate "y"';
        expect(from(source, 4).prologue).toBe('bg.set dos');
        expect(from(source, 6).prologue).toBe('bg.set uno');
    });
    it('dentro de «a la vez» empieza por el bloque', () => {
        expect(from('wait 1s\nparallel\nwait 1s\nend', 2).line).toBe(1);
    });
});
