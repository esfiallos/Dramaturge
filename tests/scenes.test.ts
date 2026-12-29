import { describe, expect, it } from 'vitest';
import { addMove, editScene, findScenes, groupScenes, mergeScenes, moveScene, pathFor, renameInScript, sceneName, sceneUses, type SceneInfo } from '../dev/scenes/rules.ts';

const paths = (scenes: SceneInfo[]) => scenes.map(({ scene }) => scene);
const scenes: SceneInfo[] = [
    { scene: 'cap01/b', title: 'El bosque', status: 'ready' }, { scene: 'cap01/a' }, { scene: 'cap02/scene_01', title: 'El árbol' },
];

describe('organizador de escenas', () => {
    it('ordena como se guardó, añade las nuevas y olvida las que ya no están', () => {
        const merged = mergeScenes(['cap01/a', 'cap01/b', 'cap01/nueva', 'cap10/x', 'cap2/x', 'suelta'],
            [{ scene: 'cap01/b', title: 'B' }, { scene: 'cap01/borrada' }, { scene: 'cap01/a' }, { scene: 'cap01/b' }]);
        expect(paths(merged)).toEqual(['cap01/b', 'cap01/a', 'cap01/nueva', 'cap2/x', 'cap10/x', 'suelta']);
        expect(merged[0].title).toBe('B');
        expect(groupScenes(merged).map(({ label }) => label)).toEqual(['Capítulo 1', 'Capítulo 2', 'Capítulo 10', 'Sin capítulo']);
    });

    it('dice el nombre con su capítulo, y el del archivo si no tiene', () => {
        expect(sceneName(scenes, 'cap01/b')).toBe('Capítulo 1 · El bosque');
        expect(sceneName(scenes, 'cap02/otra')).toBe('Capítulo 2 · Otra');
    });

    it('busca sin tildes, por nombre, capítulo o archivo', () => {
        expect(paths(findScenes(scenes, 'arbol'))).toEqual(['cap02/scene_01']);
        expect(paths(findScenes(scenes, 'capitulo 1 bosque'))).toEqual(['cap01/b']);
        expect(paths(findScenes(scenes, 'scene_01'))).toEqual(['cap02/scene_01']);
        expect(findScenes(scenes, 'zzz')).toEqual([]);
        expect(findScenes(scenes, ' ')).toEqual(scenes);
    });

    it('mueve dentro del capítulo y no pasa a otro', () => {
        expect(paths(moveScene(scenes, 'cap01/b', 1))).toEqual(['cap01/a', 'cap01/b', 'cap02/scene_01']);
        expect(moveScene(scenes, 'cap01/a', 1)).toBe(scenes);
        expect(moveScene(scenes, 'nada', 1)).toBe(scenes);
    });

    it('cambia los datos sin guardar campos vacíos', () => {
        expect(editScene(scenes, 'cap01/b', { title: '', status: undefined })[0]).toEqual({ scene: 'cap01/b' });
    });

    it('encuentra todo lo que usa una escena', () => {
        const uses = sceneUses('cap01/b', {
            start: 'cap01/b',
            scripts: [
                { scene: 'cap01/a', text: '# goto cap01/b\nwait 1s\ngoto cap01/b fade:black' },
                { scene: 'cap01/b', text: 'goto cap01/b' }, { scene: 'cap01/c', text: 'goto cap01/bb' },
            ],
            titles: [{ name: 'Noche', when: { scene: 'cap01/b' } }], moments: [{ title: 'Llegada', when: { scene: 'cap01/b' } }],
            endings: [{ name: 'Luz', scene: 'cap01/b' }, { name: 'Sombra', scene: 'cap01/a' }],
        });
        expect(uses).toEqual(['Es la primera escena de la novela', 'Se llega desde cap01/a, línea 3', 'Cuenta el final «Luz»',
            'La portada «Noche» sale al llegar a ella', 'El momento «Llegada» se teje al llegar a ella']);
    });

    it('da un nombre de archivo que un `goto` entiende, sin pisar otro', () => {
        expect(pathFor('El Árbol caído', 'cap01', ['cap02/el_arbol_caido'])).toBe('cap01/el_arbol_caido');
        expect(pathFor('A', 'cap01', ['cap01/a'])).toBe('cap01/a_2');
        expect(pathFor('B', '', [])).toBe('b');
        expect(pathFor('¿?', 'cap01', [])).toBe('');
    });

    it('cambia solo los `goto` de verdad y respeta el resto del archivo', () => {
        const text = '# goto cap01/a\r\nnarrate "ve a cap01/a"\r\n  goto cap01/a fade:black\r\ngoto cap01/ab\r\ngoto cap01/a # cap01/a';
        expect(renameInScript(text, 'cap01/a', 'cap02/z')).toBe('# goto cap01/a\r\nnarrate "ve a cap01/a"\r\n  goto cap02/z fade:black\r\ngoto cap01/ab\r\ngoto cap02/z # cap01/a');
    });

    it('los nombres antiguos llevan siempre al último, también al volver atrás', () => {
        const once = addMove({}, 'a', 'b');
        expect(addMove(once, 'b', 'c')).toEqual({ a: 'c', b: 'c' });
        expect(addMove(once, 'b', 'a')).toEqual({ b: 'a' });
    });
});
