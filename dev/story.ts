// dev/story.ts — el tapiz de la historia: sus momentos se guardan en public/story.json.

import type { EmblemName, MomentPlace, MomentSize, StoryMoment } from '../src/core/story.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { loadProject, openStory, ProjectError, saveStory, type Project } from './project.ts';
import { editItem, moveItem } from './shared/list.ts';
import { sceneField } from './scenes/picker.ts';
import { toast } from './shared/shell.js';
import { momentProblems } from './story/rules.ts';
import { editCondition, whenLabel } from './title/rules.ts';

const byId = (id: string) => document.getElementById(id)!;
const preview = byId('title-preview') as HTMLIFrameElement;

const SIZES: [MomentSize, string][] = [['small', 'Pequeño: un tercio'], ['large', 'Grande: todo el ancho']];
const PLACES: [MomentPlace, string][] = [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']];
const EMBLEMS: [EmblemName, string][] = [
    ['tree', 'Árbol'], ['moon', 'Luna'], ['house', 'Casa'], ['key', 'Llave'], ['eye', 'Ojo'], ['flame', 'Llama'], ['boat', 'Barco'],
];

let project: Project;
let moments: StoryMoment[] = [];
let version: string | null = null;
let current: string | null = null;

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openStory()]);
    project = next;
    moments = file.moments;
    version = file.version;
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (moments: StoryMoment[]) => StoryMoment[], message: string, select?: string): void {
    queue = queue.then(async () => {
        const next = edit(moments);
        try {
            ({ version } = await saveStory(next, version));
            moments = next;
            if (select) current = select;
            toast(message);
            render();
            showPreview(true);
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'La historia cambió en otra ventana. Ya está al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    if (!moments.some(({ id }) => id === current)) current = moments[0]?.id ?? null;
    byId('story-count').textContent = moments.length === 1 ? '1 momento' : `${moments.length} momentos`;

    byId('title-list').replaceChildren(...(moments.length ? moments.map(row)
        : [h('p', { class: 'blank' }, 'El tapiz está vacío: el juego no enseña «Historia» hasta que haya un momento.')]));
    const selected = moments.find(({ id }) => id === current);
    byId('title-form').replaceChildren(...(selected ? fields(selected) : [h('p', { class: 'blank' }, 'Crea un momento para empezar.')]));
    if (focused) document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
    showPreview();
}

let shown: string | null = null;
/** Es el juego de verdad, con todo tejido y este momento a la vista. `again`: su contenido cambió. */
function showPreview(again = false): void {
    if (shown === current && !again) return;
    shown = current;
    const url = `/?historia=${current ?? ''}`;
    // replace: cambiar de momento no debe llenar el historial del navegador.
    if (preview.contentWindow) preview.contentWindow.location.replace(url);
    else preview.src = url;
}

function row(item: StoryMoment, index: number): HTMLElement {
    const problems = momentProblems(item, project);
    const move = (step: -1 | 1, label: string, disabled: boolean) => h('button', {
        type: 'button', html: icon(step < 0 ? 'up' : 'down'), title: label, 'aria-label': `${label} ${item.title}`, disabled, 'data-focus': `${step}:${item.id}`,
        on: { click: () => change((all) => moveItem(all, item.id, step), 'Orden guardado') },
    });
    return h('div', { class: `version${item.id === current ? ' is-current' : ''}` },
        h('button', {
            type: 'button', class: 'version__open', 'aria-current': item.id === current ? 'true' : null, 'data-focus': `open:${item.id}`,
            on: { click: () => { current = item.id; render(); } },
        },
            h('strong', {}, item.title), h('small', {}, item.when ? whenLabel(item) : 'Desde el principio'),
            problems.length ? h('small', { class: 'version__warning' }, problems.length === 1 ? '1 aviso' : `${problems.length} avisos`) : null),
        h('span', { class: 'version__order' },
            move(-1, 'Subir', index === 0), move(1, 'Bajar', index === moments.length - 1)));
}

function fields(item: StoryMoment): HTMLElement[] {
    const save = (changes: Partial<StoryMoment>) => change((all) => editItem(all, item.id, changes), 'Momento guardado');

    const title = h('input', { value: item.title, autocomplete: 'off', 'data-focus': 'title' });
    title.addEventListener('change', () => {
        const value = title.value.trim();
        if (!value) {
            title.value = item.title;
            return toast('Un momento necesita un título', true);
        }
        if (value !== item.title) save({ title: value });
    });
    const text = h('textarea', { rows: 4, 'data-focus': 'text' });
    text.value = item.text ?? '';
    text.addEventListener('change', () => save({ text: text.value.trim() }));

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
    const flags = project.flags.map(({ key, value }): [string, string] => [`${key}=${value}`, `${key} = ${value}`]);
    const problems = momentProblems(item, project);
    const { when } = item;

    return [
        ...(problems.length ? [h('ul', { class: 'title__problems' }, ...problems.map((problem) => h('li', {}, problem)))] : []),
        h('label', { class: 'field' }, 'Título', title),
        h('label', { class: 'field' }, 'Lo que se lee al abrirlo', text),
        h('h3', {}, 'Cuándo se teje'),
        sceneField('scene', 'Al llegar a la escena', project.sceneList, when?.scene ?? '', { none: 'Cualquiera' },
            (scene) => save({ when: editCondition(when, { scene: scene || undefined }) })),
        choice('flag', 'Cuando una marca del guion vale', 'Ninguna', flags, when?.flag ? `${when.flag.key}=${when.flag.value}` : '',
            (picked) => {
                const [key, value] = picked.split('=');
                save({ when: editCondition(when, { flag: picked ? { key, value } : undefined }) });
            }),
        h('p', { class: 'muted' }, 'Mientras no se vive, el jugador ve hilo sin color: ni título ni imagen. Cuenta lo vivido en cualquier partida.'),
        h('h3', {}, 'En el tapiz'),
        choice('image', 'Imagen', 'Un emblema', same(project.images.filter((image) => /^(bg|cg)\//.test(image))), item.image ?? '', (image) => save({ image })),
        choice('emblem', 'Emblema mientras no hay imagen', 'Estrella', EMBLEMS, item.emblem ?? '', (emblem) => save({ emblem: emblem as EmblemName })),
        choice('size', 'Tamaño', 'Mediano: medio ancho', SIZES, item.size ?? '', (size) => save({ size: size as MomentSize })),
        ...(item.size === 'large' ? [] : [
            choice('place', 'Sitio', 'A continuación del anterior', PLACES, item.place ?? '', (place) => save({ place: place as MomentPlace })),
        ]),
        h('button', { type: 'button', class: 'btn btn--danger', html: `${icon('trash')}Eliminar momento`, on: { click: () => remove(item) } }),
    ];
}

// ─── Crear y eliminar ─────────────────────────────────────────────────────────

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nuevo momento', message: 'Irá al final del tapiz. Después elige cuándo se teje y cómo es.',
        input: { label: 'Título', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un título, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear momento' }],
    });
    if (!answer) return;
    const title = answer.text.trim();
    const id = idFrom(title, moments.map((item) => item.id));
    change((all) => [...all, { id, title }], `${title} creado`, id);
}

async function remove({ id, title }: StoryMoment): Promise<void> {
    const answer = await ask({
        title: `¿Eliminar ${title}?`, message: 'Su imagen no se borra.',
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (answer) change((all) => all.filter((item) => item.id !== id), `${title} eliminado`);
}

byId('btn-new').addEventListener('click', create);
// Al volver, por si hay escenas o imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement?.matches('input, textarea') || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
