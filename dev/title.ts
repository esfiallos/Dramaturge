// dev/title.ts — portadas de la novela y cuándo sale cada una: se guardan en public/title.json.

import type { TitleVersion } from '../src/core/titles.ts';
import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { loadProject, openTitles, ProjectError, saveTitles, type Project } from './project.ts';
import { editItem, moveItem } from './shared/list.ts';
import { sceneField } from './scenes/picker.ts';
import { toast } from './shared/shell.ts';
import { editCondition, titleProblems, whenLabel } from './title/rules.ts';

const list = document.getElementById('title-list')!;
const form = document.getElementById('title-form')!;
const preview = document.getElementById('title-preview') as HTMLIFrameElement;

let project: Project;
let titles: TitleVersion[] = [];
let version: string | null = null;
let current: string | null = null;

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openTitles()]);
    project = next;
    titles = file.titles;
    version = file.version;
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (titles: TitleVersion[]) => TitleVersion[], message: string, select?: string): void {
    queue = queue.then(async () => {
        const next = edit(titles);
        try {
            ({ version } = await saveTitles(next, version));
            titles = next;
            if (select) current = select;
            toast(message);
            render();
            showPreview(true);
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'Las portadas cambiaron en otra ventana. Ya están al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    if (!titles.some(({ id }) => id === current)) current = titles[0]?.id ?? null;
    document.getElementById('title-count')!.textContent = titles.length === 1 ? '1 portada' : `${titles.length} portadas`;

    list.replaceChildren(...(titles.length ? titles.map(row) : [h('p', { class: 'blank' }, 'Sin portadas: se ve la del motor, con el título de src/novel.ts.')]));
    const selected = titles.find(({ id }) => id === current);
    form.replaceChildren(...(selected ? fields(selected) : [h('p', { class: 'blank' }, 'Crea una portada para empezar.')]));
    if (focused) document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
    showPreview();
}

let shown: string | null = null;
/** Es el juego de verdad, con la portada fijada. `again`: su contenido cambió. */
function showPreview(again = false): void {
    if (shown === current && !again) return;
    shown = current;
    const url = `/?portada=${current ?? ''}`;
    // replace: cambiar de portada no debe llenar el historial del navegador.
    if (preview.contentWindow) preview.contentWindow.location.replace(url);
    else preview.src = url;
}

function row(item: TitleVersion, index: number): HTMLElement {
    const problems = titleProblems(titles, item.id, project);
    const move = (step: -1 | 1, label: string, disabled: boolean) => h('button', {
        type: 'button', html: icon(step < 0 ? 'up' : 'down'), title: label, 'aria-label': `${label} ${item.name}`, disabled, 'data-focus': `${step}:${item.id}`,
        on: { click: () => change((all) => moveItem(all, item.id, step), 'Orden guardado') },
    });
    return h('div', { class: `version${item.id === current ? ' is-current' : ''}` },
        h('button', {
            type: 'button', class: 'version__open', 'aria-current': item.id === current ? 'true' : null, 'data-focus': `open:${item.id}`,
            on: { click: () => { current = item.id; render(); } },
        },
            h('strong', {}, item.name), h('small', {}, whenLabel(item)),
            problems.length ? h('small', { class: 'version__warning' }, problems.length === 1 ? '1 aviso' : `${problems.length} avisos`) : null),
        h('span', { class: 'version__order' },
            move(-1, 'Subir', index === 0), move(1, 'Bajar', index === titles.length - 1)));
}

function fields(item: TitleVersion): HTMLElement[] {
    const save = (changes: Partial<TitleVersion>) => change((all) => editItem(all, item.id, changes), 'Portada guardada');

    const text = (key: 'name' | 'title' | 'subtitle', label: string, placeholder = '') => {
        const input = h('input', { value: item[key] ?? '', placeholder, autocomplete: 'off', 'data-focus': key });
        input.addEventListener('change', () => {
            const value = input.value.trim();
            if (key === 'name' && !value) {
                input.value = item.name;
                return toast('Una portada necesita un nombre', true);
            }
            if (value !== (item[key] ?? '')) save({ [key]: value });
        });
        return h('label', { class: 'field' }, label, input);
    };
    /** `value` aunque ya no exista: se enseña y se avisa, no se pierde. */
    const choice = (key: string, label: string, none: string, options: [value: string, label: string][], value: string, pick: (value: string) => void) => {
        const missing = value && !options.some(([option]) => option === value);
        const select = h('select', { 'data-focus': key },
            h('option', { value: '' }, none),
            ...(missing ? [h('option', { value }, `${value} (no existe)`)] : []),
            ...options.map(([option, name]) => h('option', { value: option }, name)));
        select.value = value;
        select.addEventListener('change', () => pick(select.value));
        return h('label', { class: 'field' }, label, select);
    };
    const same = (values: string[]) => values.map((value): [string, string] => [value, value]);

    const problems = titleProblems(titles, item.id, project);
    const { sprite, when } = item;
    const poses = project.actors.flatMap((actor) => actor.poses.map((pose): [string, string] => [`${actor.id}:${pose}`, `${actor.name} · ${pose}`]));
    const flags = project.flags.map(({ key, value }): [string, string] => [`${key}=${value}`, `${key} = ${value}`]);

    return [
        ...(problems.length ? [h('ul', { class: 'title__problems' }, ...problems.map((problem) => h('li', {}, problem)))] : []),
        text('name', 'Nombre en el taller'),
        h('h3', {}, 'Cuándo sale'),
        sceneField('scene', 'Al llegar a la escena', project.sceneList, when?.scene ?? '', { none: 'Cualquiera' },
            (scene) => save({ when: editCondition(when, { scene: scene || undefined }) })),
        choice('flag', 'Cuando una marca del guion vale', 'Ninguna', flags, when?.flag ? `${when.flag.key}=${when.flag.value}` : '',
            (picked) => {
                const [key, value] = picked.split('=');
                save({ when: editCondition(when, { flag: picked ? { key, value } : undefined }) });
            }),
        h('p', { class: 'muted' }, 'Cuenta lo vivido en cualquier partida: empezar de nuevo no la hace retroceder.'),
        h('h3', {}, 'Cómo es'),
        text('title', 'Título', NOVEL.title),
        text('subtitle', 'Subtítulo', NOVEL.subtitle),
        choice('image', 'Fondo', 'El dibujo del motor', same(project.images.filter((image) => /^(bg|cg)\//.test(image))), item.image ?? '',
            (image) => save({ image })),
        choice('sprite', 'Personaje', 'Nadie', poses, sprite ? `${sprite.character}:${sprite.pose}` : '',
            (picked) => {
                const [character, pose] = picked.split(':');
                save({ sprite: picked ? { character, pose } : undefined });
            }),
        choice('music', 'Música', 'Sin música', same(project.music), item.music ?? '', (music) => save({ music })),
        h('button', { type: 'button', class: 'btn btn--danger', html: `${icon('trash')}Eliminar portada`, on: { click: () => remove(item) } }),
    ];
}

// ─── Crear y eliminar ─────────────────────────────────────────────────────────

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nueva portada', message: 'Irá al final de la lista. Después elige cuándo sale y cómo es.',
        input: { label: 'Nombre', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un nombre, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear portada' }],
    });
    if (!answer) return;
    const name = answer.text.trim();
    const id = idFrom(name, titles.map((item) => item.id));
    change((all) => [...all, { id, name }], `${name} creada`, id);
}

async function remove({ id, name }: TitleVersion): Promise<void> {
    const answer = await ask({
        title: `¿Eliminar ${name}?`, message: 'Sus imágenes y su música no se borran.',
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (answer) change((all) => all.filter((item) => item.id !== id), `${name} eliminada`);
}

document.getElementById('btn-new')!.addEventListener('click', create);
// Al volver, por si hay escenas o imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
