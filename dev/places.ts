// dev/places.ts — lugares de la historia y los fondos de cada uno: se guardan en public/places.json.

import type { PlaceData } from '../src/core/content.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { groupBackgrounds, moveBackground, type BackgroundGroup } from './places/rules.ts';
import { loadProject, openPlaces, placeUses, ProjectError, savePlaces, type Project } from './project.ts';
import { toast } from './shared/shell.js';

const list = document.getElementById('place-list')!;
const DRAG = 'text/x-dramaturge-bg';

let project: Project;
let places: PlaceData[] = [];
let version: string | null = null;

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openPlaces()]);
    project = next;
    places = file.places;
    version = file.version;
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (places: PlaceData[]) => PlaceData[], message: string): void {
    queue = queue.then(async () => {
        const next = edit(places);
        try {
            ({ version } = await savePlaces(next, version));
            places = next;
            toast(message);
            render();
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'Los lugares cambiaron en otra ventana. Ya están al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

const nameOf = (id: string | null) => places.find((place) => place.id === id)?.name;
const move = (name: string, target: string | null) =>
    change((all) => moveBackground(all, name, target), target ? `${name} está en ${nameOf(target)}` : `${name} se queda sin lugar`);

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    document.getElementById('place-count')!.textContent = places.length === 1 ? '1 lugar' : `${places.length} lugares`;
    const groups = groupBackgrounds(places, project.backgrounds);
    list.replaceChildren(...groups.map(section));
    if (focused) list.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
}

function section({ place, backgrounds }: BackgroundGroup): HTMLElement {
    const id = place?.id ?? null;
    const empty = place ? 'Arrastra aquí los fondos de este lugar.'
        : project.backgrounds.length ? 'Todos los fondos tienen su lugar.' : 'No hay fondos: pon las imágenes en public/assets/bg/.';
    const element = h('section', { class: 'panel place', 'data-place': id ?? '' },
        place ? header(place) : h('div', { class: 'place__head' }, h('h2', {}, 'Sin lugar')),
        h('div', { class: 'place__backgrounds' }, ...(backgrounds.length ? backgrounds.map((background) => tile(background, id)) : [h('p', { class: 'blank' }, empty)])));

    const accepts = (event: DragEvent) => event.dataTransfer?.types.includes(DRAG);
    element.addEventListener('dragover', (event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        element.classList.add('is-over');
    });
    element.addEventListener('dragleave', (event) => {
        if (!element.contains(event.relatedTarget as Node | null)) element.classList.remove('is-over');
    });
    element.addEventListener('drop', (event) => {
        element.classList.remove('is-over');
        if (!accepts(event)) return;
        event.preventDefault();
        const { name, from } = JSON.parse(event.dataTransfer!.getData(DRAG)) as { name: string; from: string | null };
        if (from !== id) move(name, id);
    });
    return element;
}

function header(place: PlaceData): HTMLElement {
    const field = (key: 'name' | 'caption', label: string, placeholder: string) => {
        const input = h('input', { class: `place__${key}`, value: place[key] ?? '', placeholder, autocomplete: 'off', 'data-focus': `${key}:${place.id}` });
        input.addEventListener('change', () => {
            const value = input.value.trim();
            if (key === 'name' && !value) {
                input.value = place.name;
                return toast('Un lugar necesita un nombre', true);
            }
            if (value === (place[key] ?? '')) return;
            change((all) => all.map((item) => {
                if (item.id !== place.id) return item;
                const { [key]: _old, ...rest } = item;
                return { id: item.id, name: item.name, ...rest, ...(value && { [key]: value }) } as PlaceData;
            }), 'Lugar guardado');
        });
        return h('label', {}, label, input);
    };
    return h('div', { class: 'place__head' },
        field('name', 'Nombre', 'La mansión Aldric'),
        field('caption', 'Frase de su tarjeta', 'Donde nadie apaga las velas'),
        h('code', { title: 'Así se presenta en el guion' }, `card place ${place.id}`),
        h('button', { type: 'button', class: 'btn btn--icon btn--danger', html: icon('trash'), title: 'Eliminar lugar', 'aria-label': `Eliminar ${place.name}`, on: { click: () => remove(place) } }));
}

function tile({ name, missing }: BackgroundGroup['backgrounds'][number], from: string | null): HTMLElement {
    const file = project.images.find((image) => image.replace(/\.\w+$/, '') === `bg/${name}`);
    const select = h('select', { 'aria-label': `Lugar de ${name}`, 'data-focus': `bg:${name}` },
        h('option', { value: '' }, 'Sin lugar'), ...places.map((place) => h('option', { value: place.id }, place.name)));
    select.value = from ?? '';
    select.addEventListener('change', () => move(name, select.value || null));
    const element = h('article', { class: 'bg', draggable: 'true' },
        missing || !file ? h('span', { class: 'bg__missing' }, 'Falta la imagen') : h('img', { src: `/assets/${file}`, alt: '', loading: 'lazy', draggable: 'false' }),
        h('strong', {}, name), select);
    element.addEventListener('dragstart', (event) => {
        event.dataTransfer!.setData(DRAG, JSON.stringify({ name, from }));
        event.dataTransfer!.effectAllowed = 'move';
        element.classList.add('is-dragging');
    });
    element.addEventListener('dragend', () => element.classList.remove('is-dragging'));
    return element;
}

// ─── Crear y eliminar ─────────────────────────────────────────────────────────

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nuevo lugar', message: 'Después podrás añadirle sus fondos y la frase de su tarjeta.',
        input: { label: 'Nombre', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un nombre, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear lugar' }],
    });
    if (!answer) return;
    const name = answer.text.trim();
    change((all) => [...all, { id: idFrom(name, all.map(({ id }) => id)), name }], `${name} creado`);
}

async function remove({ id, name }: PlaceData): Promise<void> {
    const scenes = await placeUses(id).catch(() => null);
    if (!scenes) return toast('No se pudo comprobar dónde se usa. Inténtalo de nuevo.', true);
    const answer = await ask({
        title: `¿Eliminar ${name}?`,
        message: `Sus fondos no se borran: pasan a «Sin lugar». ${scenes.length ? 'Estas escenas lo presentan, y ahí dejará de verse su tarjeta:' : 'Ninguna escena lo presenta.'}`,
        ...(scenes.length && { list: scenes }),
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (answer) change((all) => all.filter((place) => place.id !== id), `${name} eliminado`);
}

document.getElementById('btn-new')!.addEventListener('click', create);
// Al volver, por si hay imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
