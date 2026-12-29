// dev/scenes/picker.ts — elegir una escena con el buscador, en cualquier página del taller.

import { h } from '../../src/ui/dom.ts';
import { openFinder, type FinderItem } from '../shared/finder.ts';
import { findScenes, folderLabel, folderOf, sceneName, shortName, statusLabel, type SceneInfo } from './rules.ts';

const RECENT = 'dan_recent';
const RECENTS = 5;
export const recentScenes = (): string[] => {
    try { return (JSON.parse(localStorage.getItem(RECENT) ?? '[]') as unknown[]).filter((path) => typeof path === 'string') as string[]; } catch { return []; }
};
export const rememberScene = (path: string) =>
    localStorage.setItem(RECENT, JSON.stringify([path, ...recentScenes().filter((other) => other !== path)].slice(0, RECENTS + 1)));

/** `none`: cómo se llama no elegir ninguna. Resuelve con la ruta, '' para ninguna o null si se cierra. */
export function pickScene(scenes: SceneInfo[], { current = '', none, recent = false }: { current?: string; none?: string; recent?: boolean } = {}): Promise<string | null> {
    return openFinder({
        title: recent ? 'Ir a una escena' : 'Elegir escena', placeholder: 'Nombre, capítulo o archivo', none: 'Ninguna escena se llama así.',
        items(query) {
            const item = (info: SceneInfo, group: string): FinderItem => ({
                id: info.scene, label: shortName(info), help: info.scene, note: statusLabel(info.status), icon: 'pen', group, current: info.scene === current,
            });
            const found = findScenes(scenes, query);
            if (query.trim()) return found.map((info) => ({ ...item(info, ''), label: sceneName(scenes, info.scene) }));
            const last = recent ? recentScenes().filter((path) => path !== current).flatMap((path) => scenes.find(({ scene }) => scene === path) ?? []).slice(0, RECENTS) : [];
            return [
                ...(none === undefined ? [] : [{ id: '', label: none, current: !current }]),
                ...last.map((info) => ({ ...item(info, 'Recientes'), label: sceneName(scenes, info.scene) })),
                ...found.map((info) => item(info, folderLabel(folderOf(info.scene)))),
            ];
        },
    });
}

/** Lo que se lee en un campo: la escena, «no existe» o que no hay ninguna. */
export const pickedLabel = (scenes: SceneInfo[], path: string, none: string) =>
    (!path ? none : scenes.some(({ scene }) => scene === path) ? sceneName(scenes, path) : `${path} (no existe)`);

/** Campo de formulario. `none`: se puede dejar sin escena. */
export function sceneField(key: string, label: string, scenes: SceneInfo[], value: string, { none, empty = none ?? 'Elige una escena' }: { none?: string; empty?: string }, pick: (path: string) => void): HTMLElement {
    const id = `escena-${key}`;
    return h('div', { class: 'field' }, h('span', { id }, label), h('button', {
        type: 'button', class: 'picker', id: `${id}-boton`, 'aria-labelledby': `${id} ${id}-boton`, 'aria-haspopup': 'dialog', 'data-focus': key,
        on: { click: async () => { const path = await pickScene(scenes, { current: value, none }); if (path !== null && path !== value) pick(path); } },
    }, pickedLabel(scenes, value, empty)));
}
