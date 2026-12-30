// dev/scenes/panel.ts — organizador: las escenas por capítulos, con su nombre, orden y estado.

import { NOVEL } from '../../src/novel.ts';
import { h } from '../../src/ui/dom.ts';
import { icon } from '../../src/ui/icons.ts';
import { ask } from '../editor/dialog.ts';
import { menuButton } from '../editor/toolbar.ts';
import { deleteScene, loadScripts, openEndings, openScene, openSceneList, openStory, openTitles, ProjectError, renameScene, saveSceneList } from '../project.ts';
import { toast } from '../shared/shell.ts';
import { recentScenes } from './picker.ts';
import { editScene, FOLDER, folderOf, groupScenes, mergeScenes, moveScene, pathFor, sceneName, sceneUses, shortName, STATUSES, statusLabel, type SceneInfo } from './rules.ts';

const CLOSED = 'dan_closed_chapters';
const RECENTS = 3;

interface Callbacks {
    /** Las escenas del proyecto, en orden. */
    scenes: () => SceneInfo[];
    /** La que está abierta, o ''. */
    current: () => string;
    onOpen: (path: string) => void;
    /** Crear una escena en ese capítulo. */
    onCreate: (folder: string) => void;
    onDuplicate: (path: string) => void;
    onSearch: () => void;
    /** False si no es buen momento; ya lo ha avisado. */
    canRename: () => boolean;
    onRenamed: () => Promise<void>;
    /** Cambiaron los datos, el orden o los archivos: hay que volver a leer el proyecto. */
    onChanged: () => Promise<void>;
    onDeleted: (path: string) => void;
}

export function createScenePanel(container: HTMLElement, { scenes, current, onOpen, onCreate, onDuplicate, onSearch, canRename, onRenamed, onChanged, onDeleted }: Callbacks) {
    const closed = new Set<string>(JSON.parse(localStorage.getItem(CLOSED) ?? '[]'));

    /** De uno en uno, y siempre sobre lo que hay en el disco. */
    let queue: Promise<unknown> = Promise.resolve();
    function change(edit: (scenes: SceneInfo[]) => SceneInfo[], message: string): Promise<unknown> {
        return queue = queue.then(async () => {
            try {
                const file = await openSceneList();
                await saveSceneList(edit(mergeScenes(scenes().map(({ scene }) => scene), file.scenes)), file.version);
                toast(message);
            } catch (error) {
                const conflict = error instanceof ProjectError && error.status === 409;
                toast(conflict ? 'Las escenas cambiaron en otra ventana. Repite el cambio.' : (error as Error).message, true);
            }
            await onChanged().catch(() => {});
        });
    }

    async function retitle(info: SceneInfo): Promise<void> {
        const answer = await ask({
            title: 'Cambiar el título', message: `Solo se ve en el taller: el archivo sigue siendo ${info.scene}.dan. Vacío, se usa el nombre del archivo.`,
            input: { label: 'Título', value: shortName(info), validate: () => null },
            actions: [{ value: 'ok', label: 'Guardar' }],
        });
        if (answer) await change((all) => editScene(all, info.scene, { title: answer.text }), 'Título guardado');
    }

    async function usesOf(path: string): Promise<string[]> {
        const [{ scenes: scripts }, { titles }, { moments }, { endings }] = await Promise.all([loadScripts(), openTitles(), openStory(), openEndings()]);
        return sceneUses(path, { start: NOVEL.startScene, scripts, titles, moments, endings });
    }

    async function rename({ scene }: SceneInfo): Promise<void> {
        if (!canRename()) return;
        try {
            const [uses, { version }] = await Promise.all([usesOf(scene), openScene(scene)]);
            const others = scenes().map((info) => info.scene).filter((path) => path !== scene);
            const answer = await ask({
                title: 'Renombrar o mover', message: `Cambia el archivo ${scene}.dan. Las partidas guardadas en esta escena la seguirán.${uses.length ? ' También se corrige, sin que hagas nada:' : ''}`,
                list: uses.length ? uses : undefined,
                input: {
                    label: 'Nombre del archivo', value: scene.split('/').at(-1)!,
                    validate: (text, folder) => (folder && !FOLDER.test(folder) ? 'La carpeta solo admite letras sin tilde, números, _ y /. Ejemplo: cap02'
                        : !pathFor(text, folder, others) ? 'Escribe un nombre, con alguna letra o número.' : null),
                },
                folder: { label: 'Capítulo (carpeta)', value: folderOf(scene), options: [...new Set(scenes().map((info) => folderOf(info.scene)))].filter(Boolean) },
                actions: [{ value: 'ok', label: 'Cambiar' }],
            });
            const to = answer && pathFor(answer.text, answer.folder, others);
            if (!to || to === scene) return;
            // Detrás de lo que se esté guardando: comparten archivo.
            await (queue = queue.then(() => renameScene(scene, to, version)));
            toast(`Ahora es ${to}.dan`);
            await onRenamed();
        } catch (error) {
            queue = Promise.resolve();
            toast((error as Error).message, true);
        }
    }

    async function remove(info: SceneInfo): Promise<void> {
        try {
            const name = sceneName(scenes(), info.scene);
            const [uses, { version }] = await Promise.all([usesOf(info.scene), openScene(info.scene)]);
            if (uses.length) {
                await ask({ title: `${name} está en uso`, message: 'No se puede borrar mientras algo la use:', list: uses, actions: [] });
                return;
            }
            const answer = await ask({
                title: `¿Borrar ${name}?`,
                message: `Se borra ${info.scene}.dan del disco y no se puede deshacer. Nada la usa, y sus voces no se borran.${info.scene === current() ? ' Lo que tienes escrito se queda en el editor como borrador.' : ''}`,
                actions: [{ value: 'delete', label: 'Borrar', danger: true }],
            });
            if (!answer) return;
            await deleteScene(info.scene, version);
            onDeleted(info.scene);
            await change((all) => all.filter(({ scene }) => scene !== info.scene), `${name} borrada`);
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'La escena acaba de cambiar en el disco: no se ha borrado.' : (error as Error).message, true);
        }
    }

    function row(info: SceneInfo, position: number, last: number): HTMLElement {
        const name = shortName(info);
        const move = (step: -1 | 1) => () => change((all) => moveScene(all, info.scene, step), 'Orden guardado');
        const menu = menuButton('⋯', [
            { label: 'Cambiar el título…', run: () => retitle(info) },
            ...STATUSES.filter(([status]) => status !== (info.status ?? 'draft')).map(([status, label]) => ({
                label: `Marcar como «${label}»`, run: () => { void change((all) => editScene(all, info.scene, { status: status === 'draft' ? undefined : status }), `${name}: ${label.toLowerCase()}`); },
            })),
            ...(position > 0 ? [{ label: 'Subir', run: move(-1) }] : []),
            ...(position < last ? [{ label: 'Bajar', run: move(1) }] : []),
            { label: 'Renombrar o mover…', run: () => { void rename(info); } },
            { label: 'Duplicar…', run: () => onDuplicate(info.scene) },
            { label: 'Borrar…', run: () => { void remove(info); } },
        ], 'scene-row__menu');
        const button = menu.querySelector('button')!;
        button.setAttribute('aria-label', `Opciones de ${name}`);
        button.dataset.focus = `menu:${info.scene}`;
        return h('li', { class: `scene-row${info.scene === current() ? ' is-current' : ''}` }, openButton(info, name, `open:${info.scene}`), menu);
    }
    const openButton = (info: SceneInfo, name: string, focus: string) => h('button', {
        type: 'button', class: 'scene-row__open', title: `${info.scene}.dan · ${statusLabel(info.status)}`, 'data-focus': focus,
        'aria-current': info.scene === current() ? 'true' : null, on: { click: () => onOpen(info.scene) },
    }, h('span', {}, name), // Un borrador es lo normal: no hace falta decirlo en cada línea.
    info.status ? h('small', { 'data-status': info.status }, statusLabel(info.status)) : null);

    function toggle(folder: string): void {
        if (!closed.delete(folder)) closed.add(folder);
        localStorage.setItem(CLOSED, JSON.stringify([...closed]));
        render();
    }

    function render(): void {
        const focused = container.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focus : undefined;
        const scroll = container.querySelector('.scenes__list')?.scrollTop ?? 0;
        const all = scenes();
        const recent = recentScenes().filter((path) => path !== current()).flatMap((path) => all.find(({ scene }) => scene === path) ?? []).slice(0, RECENTS);
        container.replaceChildren(
            h('button', { type: 'button', class: 'scenes__search', 'data-focus': 'search', on: { click: onSearch } }, h('span', {}, 'Buscar escena'), h('kbd', {}, 'Ctrl+P')),
            h('div', { class: 'scenes__list' },
                recent.length ? h('h3', {}, 'Recientes') : null,
                recent.length ? h('ul', {}, ...recent.map((info) => h('li', { class: 'scene-row' }, openButton(info, sceneName(all, info.scene), `recent:${info.scene}`)))) : null,
                ...groupScenes(all).flatMap(({ folder, label, scenes: inside }) => {
                    const open = !closed.has(folder);
                    return [
                        h('div', { class: 'chapter' },
                            h('button', { type: 'button', class: 'chapter__name', 'aria-expanded': String(open), 'data-focus': `chapter:${folder}`, on: { click: () => toggle(folder) } },
                                h('span', { class: 'chapter__arrow', html: icon('next') }), h('span', {}, label), h('small', {}, String(inside.length))),
                            h('button', { type: 'button', class: 'chapter__add', html: icon('plus'), title: `Nueva escena en ${label}`, 'aria-label': `Nueva escena en ${label}`, 'data-focus': `add:${folder}`, on: { click: () => onCreate(folder) } })),
                        open ? h('ul', {}, ...inside.map((info, index) => row(info, index, inside.length - 1))) : null,
                    ];
                }),
                all.length ? null : h('p', { class: 'blank' }, 'Todavía no hay escenas.')));
        container.querySelector('.scenes__list')!.scrollTop = scroll;
        if (focused) container.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    }

    return { render, change };
}
