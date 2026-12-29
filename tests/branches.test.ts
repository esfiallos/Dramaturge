import { describe, expect, it } from 'vitest';
import { buildMap, editorLink, type Sources } from '../dev/branches/map.ts';

const build = (scenes: Record<string, string>, more: Partial<Sources> = {}) => buildMap({
    start: 'a', scenes: Object.entries(scenes).map(([scene, text]) => ({ scene, text })), puzzles: [], titles: [], moments: [], endings: [], ...more,
});
const texts = (map: ReturnType<typeof build>) => map.warnings.map(({ scene, line, text }) => `${scene}:${line} ${text}`);

describe('mapa de ramas', () => {
    it('reparte las escenas por distancia y aparta las sueltas', () => {
        const map = build({ a: 'goto b\r\n', b: 'goto a', suelta: 'goto suelta2', suelta2: 'goto suelta', c: 'goto b' });
        expect(map.main).toEqual([['a'], ['b']]);
        expect(map.loose).toEqual([['c', 'suelta'], ['suelta2']]);
        // De un círculo se avisa una vez, no por cada escena.
        expect(map.warnings.map(({ scene }) => scene).sort()).toEqual(['c', 'suelta']);
    });
    it('cada opción dice qué cambia, a dónde va y qué pide', () => {
        const { nodes } = build({
            a: 'choice\n  option "El {azul}río{/azul}"\n    set flag.camino = rio\n    set inventory.add piedra\n    goto b\n  option "Volver" if inventory.has piedra\n    if flag.camino == rio\n      goto c\n    endif\nendchoice',
            b: '', c: '',
        });
        const { decisions, exits } = nodes.get('a')!;
        expect(decisions[0]).toMatchObject({ kind: 'choice', line: 1, paths: [
            { label: 'El río', line: 2, condition: null, goesTo: ['b'], changes: [{ fact: 'flag:camino', text: 'camino = rio', line: 3 }, { fact: 'item:piedra', line: 4 }] },
            { label: 'Volver', condition: 'lleva piedra', goesTo: ['c'] },
        ] });
        expect(exits.map(({ label }) => label)).toEqual(['Si elige «El río»', 'Si elige «Volver» · Si camino = rio']);
    });
    it('avisa si unas pistas cuestan monedas y ninguna escena las da', () => {
        const puzzles = [{ id: 'P01', text: '{"hintCoins":1}' }, { id: 'P02', text: '{}' }];
        const a = 'puzzle P01 pass:"a" fail:"b"\npuzzle P02 pass:"a" fail:"b"';
        expect(texts(build({ a }, { puzzles })).filter((text) => text.includes('monedas'))).toEqual([expect.stringMatching(/^a:1 .*P01/)]);
        expect(texts(build({ a: `coins +1\n${a}` }, { puzzles })).filter((text) => text.includes('monedas'))).toEqual([]);
    });
    it('el lado contrario de una condición es otro camino', () => {
        const { nodes } = build({ a: 'puzzle P01 pass:"a" fail:"b"\nif flag.P01_result == true\nset flag.x = 1.0\nelse\ngoto b\nendif\nif flag.x >= 1\nendif', b: '' });
        const [puzzle, result] = nodes.get('a')!.decisions;
        expect(puzzle).toMatchObject({ kind: 'puzzle', fact: 'flag:P01_result' });
        expect(result).toMatchObject({ title: 'Si acierta P01', paths: [{ label: 'Se cumple', goesTo: [] }, { label: 'Si no', goesTo: ['b'] }] });
        expect(nodes.get('a')!.exits[0].label).toBe('Si no: acierta P01');
        expect(nodes.get('a')!.warnings).toEqual([]);
    });
    it('avisa de saltos rotos, datos sin uso y condiciones imposibles', () => {
        const map = build({ a: [
            'set flag.nadie = true', 'set inventory.add carta', 'set flag.fin = malo', 'set flag.n = 3',
            'if flag.fin == bueno', 'endif', 'if inventory.has llave', 'endif', 'if flag.n > 5', 'endif', 'if flag.jamas == 1', 'endif', 'if score >= 10', 'endif', 'goto no/existe',
        ].join('\n') });
        expect(texts(map)).toEqual([
            'a:1 Nadie usa nadie: se recuerda, pero no cambia nada.',
            'a:2 Nadie usa carta: se consigue, pero nada lo pide.',
            'a:5 Nunca se cumple: fin solo vale malo.',
            'a:7 Nunca se cumple: ninguna escena da llave.',
            'a:9 Nunca se cumple: n solo vale 3.',
            'a:11 Nunca se cumple: ninguna escena pone jamas.',
            'a:13 Nunca se cumple: ninguna escena tiene acertijos que den puntos.',
            'a:15 Va a no/existe, que no existe.',
        ]);
        expect(map.main).toEqual([['a'], ['no/existe']]);
        expect(map.nodes.get('no/existe')!.missing).toBe(true);
    });
    it('no avisa de lo que sí puede pasar', () => {
        const map = build({ a: 'if flag.sin_poner != true\nendif\nif flag.sin_poner < 3\nendif\nif flag.puzzles_solved >= 2\nendif\nif score < 5\nendif' });
        expect(map.warnings).toEqual([]);
    });
    it('cuenta los usos fuera de los guiones: portadas, tapiz y acertijos', () => {
        const map = build({ a: 'set flag.x = si\nset flag.y = si\nset inventory.add lupa' }, {
            titles: [{ name: 'Final', when: { flag: { key: 'x', value: 'si' } } }],
            moments: [{ title: 'La carta', when: { flag: { key: 'y', value: 'si' } } }],
            puzzles: [{ id: 'P1', text: '{"item": "lupa"}' }],
        });
        expect(map.warnings).toEqual([]);
        expect(map.facts.flatMap(({ uses }) => uses.map(({ label }) => label))).toEqual(['Portada «Final»', 'Momento «La carta»', 'Acertijo P1']);
    });
    it('enlaza con la línea del guion', () => {
        expect(editorLink('cap01/a', 7)).toBe('/dev/editor.html?escena=cap01%2Fa&linea=7');
    });
});
