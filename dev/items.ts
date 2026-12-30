// dev/items.ts — objetos que el jugador puede llevar: se guardan en public/items.json.

import type { ItemData } from '../src/core/items.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { itemUses, loadProject, openItems, type Project, ProjectError, saveItems, uploadItem } from './project.ts';
import { onChooseFiles, toName } from './shared/drop.ts';
import { editItem } from './shared/list.ts';
import { toast } from './shared/shell.ts';

const list = document.getElementById('item-list')!;

let project: Project;
let items: ItemData[] = [];
let version: string | null = null;

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openItems()]);
    project = next;
    items = file.items;
    version = file.version;
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (items: ItemData[]) => ItemData[], message: string, then?: () => void): void {
    queue = queue.then(async () => {
        const next = edit(items);
        try {
            ({ version } = await saveItems(next, version));
            items = next;
            toast(message);
            render();
            then?.();
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'Los objetos cambiaron en otra ventana. Ya están al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}
const save = (id: string, changes: Partial<ItemData>) => change((all) => editItem(all, id, changes), 'Objeto guardado');

// ─── Dibujo ───────────────────────────────────────────────────────────────────

const focusOn = (key: string) => list.querySelector<HTMLElement>(`[data-focus="${CSS.escape(key)}"]`)?.focus();

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    document.getElementById('item-count')!.textContent = items.length === 1 ? '1 objeto' : `${items.length} objetos`;
    list.replaceChildren(...(items.length ? items.map(card)
        : [h('p', { class: 'blank' }, 'Todavía no hay ninguno. Crea el primero y dáselo al jugador con «Dar objeto» en el guion.')]));
    if (focused) focusOn(focused);
}

function card(item: ItemData): HTMLElement {
    const name = h('input', { class: 'item__name', value: item.name, autocomplete: 'off', 'data-focus': `name:${item.id}` });
    name.addEventListener('change', () => {
        const value = name.value.trim();
        if (!value) {
            name.value = item.name;
            return toast('Un objeto necesita un nombre', true);
        }
        if (value !== item.name) save(item.id, { name: value });
    });
    const text = h('textarea', { rows: 3, placeholder: 'Pesa más de lo que parece. Tiene una A grabada.', 'data-focus': `text:${item.id}` });
    text.value = item.text ?? '';
    text.addEventListener('change', () => { if (text.value.trim() !== (item.text ?? '')) save(item.id, { text: text.value.trim() }); });

    const picture = h('label', { class: 'item__picture', title: 'Elegir o soltar una imagen' },
        item.image ? h('img', { src: `/assets/${item.image}`, alt: '' }) : 'Elige o suelta una imagen',
        h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp', 'aria-label': `Imagen de ${item.name}`, 'data-focus': `image:${item.id}` }));
    onChooseFiles(picture, ([file]) => void upload(item, file));
    const known = project.images.filter((image) => image.startsWith('items/'));
    if (item.image && !known.includes(item.image)) known.unshift(item.image);
    const select = h('select', { 'aria-label': `Imagen de ${item.name}, de las que ya hay`, 'data-focus': `select:${item.id}`, on: { change: () => save(item.id, { image: select.value }) } },
        h('option', { value: '' }, 'Sin imagen'), ...known.map((image) => h('option', { value: image, selected: image === item.image }, image.replace(/^items\//, ''))));

    return h('section', { class: 'panel item' },
        h('div', { class: 'item__side' }, picture, select),
        h('div', { class: 'item__fields' }, h('label', {}, 'Nombre', name), h('label', {}, 'Lo que se lee al mirarlo (opcional)', text)),
        h('div', { class: 'item__foot' },
            h('code', { title: 'Así se da en el guion' }, `set inventory.add ${item.id}`),
            h('button', { type: 'button', class: 'btn btn--icon btn--danger', html: icon('trash'), title: 'Eliminar objeto', 'aria-label': `Eliminar ${item.name}`, on: { click: () => remove(item) } })));
}

// ─── Crear, subir y eliminar ──────────────────────────────────────────────────

async function upload({ id }: ItemData, file: File): Promise<void> {
    const dot = file.name.lastIndexOf('.');
    const name = `${toName(file.name.slice(0, Math.max(dot, 0)), /[^\w-]/g).toLowerCase() || id}${file.name.slice(dot).toLowerCase()}`;
    try {
        const image = await uploadItem(name, file);
        project = await loadProject();
        save(id, { image });
    } catch (error) {
        toast((error as Error).message, true);
    }
}

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nuevo objeto', message: 'Después podrás ponerle su imagen y lo que se lee al mirarlo.',
        input: { label: 'Nombre', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un nombre, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear objeto' }],
    });
    if (!answer) return;
    const name = answer.text.trim();
    const id = idFrom(name, items.map((item) => item.id));
    change((all) => [...all, { id, name }], `${name} creado`, () => focusOn(`text:${id}`));
}

async function remove({ id, name }: ItemData): Promise<void> {
    const uses = await itemUses(id).catch(() => null);
    if (!uses) return toast('No se pudo comprobar dónde se usa. Inténtalo de nuevo.', true);
    const where = [...uses.scenes, ...uses.puzzles.map((puzzle) => `Acertijo ${puzzle}`)];
    const answer = await ask({
        title: `¿Eliminar ${name}?`,
        message: `Su imagen no se borra. ${where.length ? 'Aquí se usa, y se seguirá viendo sin imagen ni descripción:' : 'No se usa en ninguna escena ni acertijo.'}`,
        ...(where.length && { list: where }),
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (answer) change((all) => all.filter((item) => item.id !== id), `${name} eliminado`);
}

document.getElementById('btn-new')!.addEventListener('click', create);
// Al volver, por si hay imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement?.matches('input:not([type="file"]), textarea') || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

try {
    await reload();
    const query = new URLSearchParams(location.search);
    if (location.search) history.replaceState(null, '', location.pathname);
    if (query.has('new')) await create();
    else if (query.has('id')) focusOn(`name:${query.get('id')}`);
} catch (error) {
    toast(`No se pudo leer el proyecto: ${(error as Error).message}`, true);
}
