// dev/gallery.ts — ilustraciones que se pueden conseguir: se guardan en public/gallery.json.

import type { CgData } from '../src/core/gallery.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { cgProblems, imageOf, looseImages, scenesOf, titleFrom, unlisted } from './gallery/rules.ts';
import { loadProject, openGallery, ProjectError, saveGallery, uploadCg, type Project } from './project.ts';
import { onChooseFiles, toName } from './shared/drop.ts';
import { editItem, moveItem } from './shared/list.ts';
import { toast } from './shared/shell.ts';

const byId = (id: string) => document.getElementById(id)!;

let project: Project;
let cgs: CgData[] = [];
let version: string | null = null;
let current: string | null = null;

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openGallery()]);
    project = next;
    cgs = file.cgs;
    version = file.version;
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (cgs: CgData[]) => CgData[], message: string, select?: () => string | undefined): void {
    queue = queue.then(async () => {
        const next = edit(cgs);
        try {
            ({ version } = await saveGallery(next, version));
            cgs = next;
            current = select?.() ?? current;
            toast(message);
            render();
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'La galería cambió en otra ventana. Ya está al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

/** Añade ilustraciones al final y deja elegida la primera. */
function add(items: { name: string; id?: string; image?: string }[], message: string): void {
    let first: string | undefined;
    change((all) => items.reduce((list, { name, id, image }) => {
        const newId = id ?? idFrom(name, list.map((item) => item.id));
        first ??= newId;
        return [...list, { id: newId, title: name, ...(image && { image }) }];
    }, all), message, () => first);
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    if (!cgs.some(({ id }) => id === current)) current = cgs[0]?.id ?? null;
    const ready = cgs.filter((cg) => !cgProblems(cg, project).length).length;
    byId('cg-count').textContent = `${cgs.length === 1 ? '1 ilustración' : `${cgs.length} ilustraciones`}${cgs.length ? ` · ${ready} ${ready === 1 ? 'lista' : 'listas'}` : ''}`;

    byId('cg-list').replaceChildren(...(cgs.length ? cgs.map(card)
        : [h('p', { class: 'blank' }, 'La galería está vacía. Suelta arriba las imágenes que el jugador podrá conseguir.')]));
    byId('cg-loose').replaceChildren(...loose());
    const selected = cgs.find(({ id }) => id === current);
    byId('cg-form').replaceChildren(...(selected ? fields(selected) : [h('p', { class: 'blank' }, 'Elige una ilustración para ver sus datos.')]));
    if (focused) document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
}

const picture = (image: string | null) => (image
    ? h('img', { class: 'cg__image', src: `/assets/${image}`, alt: '', loading: 'lazy' })
    : h('span', { class: 'cg__image' }, 'Sin imagen'));

function card(cg: CgData, index: number): HTMLElement {
    const scenes = scenesOf(cg.id, project.unlocks);
    const move = (step: -1 | 1, label: string, disabled: boolean) => h('button', {
        type: 'button', html: icon(step < 0 ? 'prev' : 'next'), title: label, 'aria-label': `${label}: ${cg.title}`, disabled, 'data-focus': `${step}:${cg.id}`,
        on: { click: () => change((all) => moveItem(all, cg.id, step), 'Orden guardado') },
    });
    return h('article', { class: `cg${cg.id === current ? ' is-current' : ''}` },
        h('button', {
            type: 'button', class: 'cg__open', 'aria-current': cg.id === current ? 'true' : null, 'data-focus': `open:${cg.id}`,
            on: { click: () => { current = cg.id; render(); } },
        },
            picture(imageOf(cg, project.images)), h('strong', {}, cg.title),
            scenes.length ? h('small', {}, `Se consigue en ${scenes.join(', ')}`)
                : h('small', { class: 'is-problem' }, 'Ninguna escena la desbloquea')),
        h('div', { class: 'cg__foot' }, h('span', {}, String(index + 1)),
            move(-1, 'Mover antes', index === 0), move(1, 'Mover después', index === cgs.length - 1)));
}

/** Lo que existe a medias: imágenes sin añadir, y desbloqueos del guion que la galería no conoce. */
function loose(): HTMLElement[] {
    const tile = (preview: HTMLElement, name: string, detail: string, run: () => void) => h('article', { class: 'cg cg--loose' },
        preview, h('strong', {}, name), h('small', {}, detail),
        h('button', { type: 'button', class: 'btn', html: `${icon('plus')}Añadir`, 'aria-label': `Añadir ${name}`, on: { click: run } }));
    const tiles = [
        ...unlisted(cgs, project.unlocks).map((id) => tile(picture(imageOf({ id, title: '' }, project.images)), id,
            `El guion la desbloquea en ${scenesOf(id, project.unlocks).join(', ')}`,
            () => add([{ name: titleFrom(id), id }], `${id} añadida a la galería`))),
        ...looseImages(cgs, project.images).filter((image) => !unlisted(cgs, project.unlocks).includes(image.replace(/^cg\/|\.\w+$/g, '')))
            .map((image) => tile(picture(image), image.slice(3), 'Imagen de assets/cg',
                () => add([{ name: titleFrom(image), image }], `${titleFrom(image)} añadida a la galería`))),
    ];
    return tiles.length ? [h('h2', {}, 'Sin añadir'), h('p', { class: 'muted' }, 'Existen en el proyecto, pero la galería aún no las cuenta.'), h('div', { class: 'cgs' }, ...tiles)] : [];
}

function fields(cg: CgData): HTMLElement[] {
    const save = (changes: Partial<CgData>) => change((all) => editItem(all, cg.id, changes), 'Ilustración guardada');
    const text = (key: 'title' | 'hint' | 'note', label: string, placeholder = '') => {
        const input = h('input', { value: cg[key] ?? '', placeholder, autocomplete: 'off', 'data-focus': key });
        input.addEventListener('change', () => {
            const value = input.value.trim();
            if (key === 'title' && !value) {
                input.value = cg.title;
                return toast('Una ilustración necesita un título', true);
            }
            if (value !== (cg[key] ?? '')) save({ [key]: value });
        });
        return h('label', { class: 'field' }, label, input);
    };

    const about = h('textarea', { rows: 4, 'data-focus': 'text' });
    about.value = cg.text ?? '';
    about.addEventListener('change', () => save({ text: about.value.trim() }));

    const shown = imageOf(cg, project.images);
    const images = project.images.filter((image) => /^(cg|bg)\//.test(image));
    const select = h('select', { 'data-focus': 'image' },
        shown && !cg.image ? null : h('option', { value: '' }, 'Sin imagen'),
        cg.image && !shown ? h('option', { value: cg.image }, `${cg.image} (no existe)`) : null,
        ...images.map((image) => h('option', { value: image }, image)));
    select.value = cg.image ?? shown ?? '';
    select.addEventListener('change', () => save({ image: select.value }));

    const problems = cgProblems(cg, project);
    const scenes = scenesOf(cg.id, project.unlocks);
    return [
        picture(shown),
        ...(problems.length ? [h('ul', { class: 'cg__problems' }, ...problems.map((problem) => h('li', {}, problem)))] : []),
        text('title', 'Título'),
        h('label', { class: 'field' }, 'Descripción, al verla', about),
        text('note', 'Texto aparte', 'Una frase, una fecha, quién la dibujó…'),
        text('hint', 'Lo que se lee en su caja cerrada', 'Por descubrir'),
        h('label', { class: 'field' }, 'Imagen', select),
        h('h3', {}, 'Dónde se consigue'),
        scenes.length ? h('ul', {}, ...scenes.map((scene) => h('li', {}, scene)))
            : h('p', { class: 'muted' }, 'En el Guion, inserta Escena → Desbloquear ilustración y elígela.'),
        h('p', { class: 'muted' }, 'En código: ', h('code', {}, `unlock ${cg.id}`)),
        h('button', { type: 'button', class: 'btn btn--danger', html: `${icon('trash')}Quitar de la galería`, on: { click: () => remove(cg) } }),
    ];
}

// ─── Añadir y quitar ──────────────────────────────────────────────────────────

async function upload(files: File[]): Promise<void> {
    const added: { name: string; image: string }[] = [];
    const failed: string[] = [];
    for (const file of files) {
        const dot = file.name.lastIndexOf('.');
        const name = `${toName(file.name.slice(0, Math.max(dot, 0)), /[^\w-]/g).toLowerCase()}${file.name.slice(dot).toLowerCase()}`;
        try {
            const image = await uploadCg(name, file);
            added.push({ name: titleFrom(file.name), image });
        } catch (error) {
            failed.push(`${file.name}: ${(error as Error).message}`);
        }
    }
    if (added.length) {
        project = await loadProject();
        add(added, added.length === 1 ? `${added[0].name} añadida a la galería` : `${added.length} ilustraciones añadidas`);
    }
    if (failed.length) void ask({ title: 'Algunas imágenes no se subieron', message: 'El resto ya está en la galería.', list: failed, actions: [] });
}

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nueva ilustración', message: 'Sirve para reservar su sitio aunque el dibujo no esté terminado.',
        input: { label: 'Título', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un título, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear ilustración' }],
    });
    if (answer) add([{ name: answer.text.trim() }], `${answer.text.trim()} creada`);
}

async function remove({ id, title }: CgData): Promise<void> {
    const scenes = scenesOf(id, project.unlocks);
    const answer = await ask({
        title: `¿Quitar ${title}?`,
        message: `La imagen no se borra.${scenes.length ? ' Estas escenas la siguen desbloqueando:' : ''}`,
        ...(scenes.length && { list: scenes }),
        actions: [{ value: 'delete', label: 'Quitar', danger: true }],
    });
    if (answer) change((all) => all.filter((cg) => cg.id !== id), `${title} ya no está en la galería`);
}

byId('btn-new').addEventListener('click', create);
onChooseFiles(byId('cg-drop'), (files) => void upload(files));
// Al volver, por si hay escenas o imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type !== 'file' || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
