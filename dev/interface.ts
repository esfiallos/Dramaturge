// dev/interface.ts — aspecto, menús y paneles de la novela: se guardan en public/interface.json.

import {
    arrangeMenu, type ArtName, type ColorName, type FontRole, type InterfaceData, type MenuName, type PanelBlock, type PanelData,
} from '../src/core/interface.ts';
import type { PointNames } from '../src/core/interface.ts';
import type { TitleCondition } from '../src/core/titles.ts';
import { h } from '../src/ui/dom.ts';
import { icon, type IconName } from '../src/ui/icons.ts';
import { coinsText, pointsText } from '../src/core/points.ts';
import { allColors, DEFAULT_FONTS, FONTS } from '../src/ui/theme.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import {
    colorProblems, compact, editButton, editPanel, editTheme, menusWith, moveButton, NEW_BLOCKS, panelProblems, removePanel, togglePanelButton,
} from './interface/rules.ts';
import { loadProject, openInterface, ProjectError, saveInterface, type Project, uploadUiImage } from './project.ts';
import { sceneField } from './scenes/picker.ts';
import { onChooseFiles, toName } from './shared/drop.ts';
import { toast } from './shared/shell.ts';
import { editCondition } from './title/rules.ts';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const preview = byId<HTMLIFrameElement>('title-preview');
const part = byId<HTMLSelectElement>('preview-part');

let project: Project;
let ui: InterfaceData = {};
let version: string | null = null;
/** `colors`, `art`, `menu:pause`, `css` o `panel:<id>`. */
let current = 'colors';

async function reload(): Promise<void> {
    const [next, file] = await Promise.all([loadProject(), openInterface()]);
    project = next;
    ({ ui, version } = file);
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (ui: InterfaceData) => InterfaceData, message = 'Guardado', select?: string): void {
    queue = queue.then(async () => {
        const next = edit(ui);
        try {
            ({ version } = await saveInterface(next, version));
            ui = next;
            if (select) current = select;
            toast(message);
            render();
            showPreview();
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'La interfaz cambió en otra ventana. Ya está al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

// ─── Partes ───────────────────────────────────────────────────────────────────

const MENU_NAMES: Record<MenuName, string> = { title: 'Menú de la portada', pause: 'Menú de pausa', hud: 'Barra del juego' };
/** Qué pantalla enseña cada parte. */
const PREVIEWS: [value: string, label: string][] = [['', 'Portada'], ['pause', 'Pausa'], ['game', 'Diálogo'], ['settings', 'Ajustes']];
const PREVIEW_OF: Record<string, string> = { colors: 'game', art: 'game', css: '', points: 'game', 'menu:title': '', 'menu:pause': 'pause', 'menu:hud': 'game' };
const panels = () => ui.panels ?? [];
const currentPanel = () => panels().find(({ id }) => `panel:${id}` === current);

function open(id: string): void {
    current = id;
    render();
    part.value = PREVIEW_OF[id] ?? id;
    showPreview();
}

function showPreview(): void {
    const url = part.value ? `/?interfaz=${encodeURIComponent(part.value)}` : '/?portada=';
    // replace: cambiar de parte no debe llenar el historial del navegador.
    if (preview.contentWindow) preview.contentWindow.location.replace(url);
    else preview.src = url;
}
part.addEventListener('change', showPreview);

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    if (current.startsWith('panel:') && !currentPanel()) current = 'colors';

    const row = (id: string, name: string, warnings = 0) => h('div', { class: `version${id === current ? ' is-current' : ''}` },
        h('button', { type: 'button', class: 'version__open', 'aria-current': id === current ? 'true' : null, 'data-focus': `open:${id}`, on: { click: () => open(id) } },
            h('strong', {}, name),
            warnings ? h('small', { class: 'version__warning' }, warnings === 1 ? '1 aviso' : `${warnings} avisos`) : null));
    byId('title-list').replaceChildren(
        h('h3', {}, 'Aspecto'), row('colors', 'Colores y letras', colorProblems(ui.theme?.colors).length), row('art', 'Marcos'), row('css', 'CSS propio'), row('points', 'Puntos y monedas'),
        h('h3', {}, 'Menús'), ...(Object.keys(MENU_NAMES) as MenuName[]).map((name) => row(`menu:${name}`, MENU_NAMES[name])),
        h('h3', {}, 'Paneles propios'),
        ...(panels().length ? panels().map((panel) => row(`panel:${panel.id}`, panel.title, panelProblems(ui, panel, project).length))
            : [h('p', { class: 'blank' }, 'Un glosario, un mapa, el diario de alguien… Crea el primero.')]));

    const chosen = part.value;
    part.replaceChildren(...[...PREVIEWS, ...panels().map(({ id, title }): [string, string] => [`panel:${id}`, title])].map(([value, label]) => h('option', { value }, label)));
    part.value = chosen;
    if (part.selectedIndex < 0) part.value = PREVIEW_OF[current] ?? current;

    const panel = currentPanel();
    byId('title-form').replaceChildren(...(
        panel ? panelFields(panel)
        : current === 'art' ? artFields()
        : current === 'points' ? pointFields()
        : current === 'css' ? cssFields()
        : current.startsWith('menu:') ? menuFields(current.slice('menu:'.length) as MenuName)
        : themeFields()));
    if (focused) document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
}

const warnings = (problems: string[]) => (problems.length ? [h('ul', { class: 'title__problems' }, ...problems.map((problem) => h('li', {}, problem)))] : []);
const iconBtn = (name: IconName, label: string, key: string, disabled: boolean, run: () => void) =>
    h('button', { type: 'button', class: 'icon-btn', html: icon(name), title: label, 'aria-label': label, disabled, 'data-focus': key, on: { click: run } });

/** `value` aunque ya no exista: se enseña y se avisa, no se pierde. */
function choice(key: string, label: string, none: string | null, options: [value: string, label: string][], value: string, pick: (value: string) => void): HTMLElement {
    const missing = value && !options.some(([option]) => option === value);
    const select = h('select', { 'data-focus': key },
        ...(none === null ? [] : [h('option', { value: '' }, none)]),
        ...(missing ? [h('option', { value }, `${value} (no existe)`)] : []),
        ...options.map(([option, name]) => h('option', { value: option }, name)));
    select.value = value;
    select.addEventListener('change', () => pick(select.value));
    return h('label', { class: 'field' }, label, select);
}
function textField(key: string, label: string, value: string, save: (value: string) => void, { rows = 0, placeholder = '', required = false } = {}): HTMLElement {
    const input = rows ? h('textarea', { rows, placeholder, 'data-focus': key }) : h('input', { placeholder, autocomplete: 'off', 'data-focus': key });
    input.value = value;
    input.addEventListener('change', () => {
        const next = input.value.trim();
        if (required && !next) { input.value = value; return toast('No puede quedar vacío', true); }
        if (next !== value) save(next);
    });
    return h('label', { class: 'field' }, label, input);
}
const same = (values: string[]) => values.map((value): [string, string] => [value, value]);

// ─── Puntos ───────────────────────────────────────────────────────────────────

function pointFields(): HTMLElement[] {
    const names = (key: 'points' | 'coins', one: string, many: string) => {
        const save = (changes: PointNames) => change((all) => compact({ ...all, [key]: compact({ ...all[key], ...changes }) }), 'Nombre guardado');
        return [
            textField(`${key}:one`, 'Cuando es uno', ui[key]?.one ?? '', (value) => save({ one: value }), { placeholder: one }),
            textField(`${key}:many`, 'Cuando son varios', ui[key]?.many ?? '', (value) => save({ many: value }), { placeholder: many }),
        ];
    };
    return [
        h('h3', {}, 'Puntos'),
        h('p', { class: 'muted' }, 'Cómo se llaman los puntos que dan los acertijos. Cuánto vale cada uno se elige en su ficha, en Acertijos.'),
        ...names('points', 'estrella', 'estrellas'),
        h('p', { class: 'muted' }, `El jugador leerá «Ganas ${pointsText(20, ui.points)}» y «Ganas ${pointsText(1, ui.points)}».`),
        h('h3', {}, 'Monedas'),
        h('p', { class: 'muted' }, 'Se consiguen en la historia con «Dar monedas» y se gastan en abrir pistas.'),
        ...names('coins', 'moneda', 'monedas'),
        h('p', { class: 'muted' }, `El jugador leerá «Consigues ${coinsText(1, ui.coins)}» y «Tienes ${coinsText(3, ui.coins)}».`),
    ];
}

// ─── Aspecto ──────────────────────────────────────────────────────────────────

const COLORS: [name: ColorName, label: string, help: string][] = [
    ['paper', 'Papel', 'Fondo de los cuadros y los menús'],
    ['ink', 'Tinta', 'El texto'],
    ['wood', 'Botones y marcos', 'También el rótulo con el nombre'],
    ['trim', 'Filetes', 'Líneas finas de marcos y botones'],
    ['primary', 'Botón principal', '«Continuar» y los mandos de volumen'],
    ['accent', 'Acento', 'Lo elegido, los avisos y la flecha de avanzar'],
    ['night', 'Fondo', 'Detrás de los menús y alrededor del juego'],
    ['slate', 'Pizarra', 'Fondo de los acertijos'],
    ['red', '{rojo}', 'Palabras en rojo del guion'],
    ['blue', '{azul}', 'Palabras en azul del guion'],
    ['gold', '{dorado}', 'Palabras en dorado del guion'],
];
const FONT_ROLES: [role: FontRole, label: string][] = [['display', 'Títulos y nombres'], ['body', 'Diálogos y textos'], ['ui', 'Botones y avisos']];

function themeFields(): HTMLElement[] {
    const { colors = {}, fonts = {} } = ui.theme ?? {};
    return [
        ...warnings(colorProblems(colors)),
        h('h3', {}, 'Colores'),
        ...COLORS.map(([name, label, help]) => {
            const input = h('input', { type: 'color', value: allColors(colors)[name], id: `color-${name}`, 'data-focus': name });
            input.addEventListener('change', () => change((all) => editTheme(all, 'colors', { [name]: input.value })));
            return h('div', { class: 'swatch' }, input, h('label', { for: `color-${name}` }, label), h('small', {}, help),
                colors[name] ? h('button', { type: 'button', class: 'link', on: { click: () => change((all) => editTheme(all, 'colors', { [name]: undefined })) } }, 'El del motor') : null);
        }),
        h('h3', {}, 'Letras'),
        ...FONT_ROLES.map(([role, label]) => {
            const chosen = fonts[role] ?? '';
            const own = chosen && !FONTS.includes(chosen) ? [chosen] : [];
            return choice(`font-${role}`, label, `La del motor (${DEFAULT_FONTS[role]})`, same([...FONTS.filter((name) => name !== DEFAULT_FONTS[role]), ...own]), chosen,
                (font) => change((all) => editTheme(all, 'fonts', { [role]: font })));
        }),
    ];
}

const ARTS: [name: ArtName, label: string, help: string][] = [
    ['box', 'Cuadro de diálogo', 'Si no, usa el marco general.'],
    ['frame', 'Marco general', 'Menús, ajustes, fichas y paneles.'],
    ['plaque', 'Rótulo', 'El nombre de quien habla y los títulos de cada pantalla.'],
];

function artFields(): HTMLElement[] {
    const { art = {} } = ui.theme ?? {};
    const images = project.images.filter((image) => image.startsWith('ui/'));
    const drop = h('label', { class: 'drop' }, 'Suelta aquí tus imágenes, o pulsa para elegirlas', h('input', { type: 'file', accept: 'image/png,image/webp,image/jpeg', multiple: true }));
    onChooseFiles(drop, upload);
    return [
        h('p', { class: 'muted' }, 'Una imagen con fondo transparente. Las esquinas se quedan como están y el centro se estira hasta el tamaño del cuadro.'),
        drop,
        ...ARTS.flatMap(([name, label, help]) => [
            h('h3', {}, label), h('p', { class: 'muted' }, help),
            choice(`art-${name}`, 'Imagen', 'El dibujo del motor', same(images), art[name]?.image ?? '',
                (image) => change((all) => editTheme(all, 'art', { [name]: image ? { image, slice: art[name]?.slice ?? 40 } : undefined }))),
            ...(art[name] ? [sliceField(name, art[name].slice, (slice) => change((all) => editTheme(all, 'art', { [name]: { ...art[name]!, slice } })))] : []),
        ]),
    ];
}
function sliceField(name: string, value: number, save: (slice: number) => void): HTMLElement {
    const input = h('input', { type: 'number', min: 1, max: 1000, value, 'data-focus': `slice-${name}` });
    input.addEventListener('change', () => {
        const slice = Math.round(Number(input.value));
        if (slice >= 1 && slice <= 1000) save(slice);
        else input.value = String(value);
    });
    return h('label', { class: 'field' }, 'Tamaño de las esquinas en la imagen, en píxeles', input);
}
async function upload(files: File[]): Promise<void> {
    try {
        for (const file of files) {
            const [, base, extension] = /^(.*)\.(\w+)$/.exec(file.name) ?? [];
            await uploadUiImage(`${toName(base ?? '', /[^\w-]/g)}.${extension?.toLowerCase()}`, file);
        }
        toast(files.length === 1 ? 'Imagen subida' : `${files.length} imágenes subidas`);
    } catch (error) {
        toast((error as Error).message, true);
    }
    queue = queue.then(reload).catch(() => {});
}

function cssFields(): HTMLElement[] {
    const input = h('textarea', { rows: 22, class: 'code', spellcheck: 'false', 'data-focus': 'css', placeholder: '.screen--title .title__menu { … }' });
    input.value = ui.css ?? '';
    input.addEventListener('change', () => change((all) => compact({ ...all, css: input.value.trim() })));
    return [
        h('p', { class: 'muted' }, 'Para quien sepa CSS: llega a donde no llegan los demás ajustes. Va el último, así que manda sobre todo.'),
        h('label', { class: 'field' }, 'CSS', input),
        h('p', { class: 'muted' }, 'Cada pantalla empieza por .screen--title, .screen--pause, .screen--game… El cuadro de diálogo es #text-box.'),
    ];
}

// ─── Menús ────────────────────────────────────────────────────────────────────

function menuFields(name: MenuName): HTMLElement[] {
    const buttons = arrangeMenu(name, ui);
    return [
        h('p', { class: 'muted' }, 'Ordena los botones, cámbiales el texto u oculta los que no uses. Los que hacen falta para jugar no se pueden ocultar.'),
        ...buttons.map(({ id, label, icon: iconName, renamed, hidden, required }, index) => {
            const isPanel = id.startsWith('panel:');
            const own = ui.menus?.[name]?.find((item) => item.id === id)?.label ?? '';
            const text = h('input', { type: 'text', value: own, placeholder: renamed && own ? '' : label, 'aria-label': `Texto de ${label}`, 'data-focus': `label:${id}`, autocomplete: 'off' });
            text.addEventListener('change', () => change((all) => editButton(all, name, id, { label: text.value.trim() || undefined })));
            const visible = h('input', { type: 'checkbox', checked: !hidden, disabled: Boolean(required), 'data-focus': `show:${id}` });
            visible.addEventListener('change', () => change((all) => (isPanel && !visible.checked
                ? togglePanelButton(all, name, id.slice('panel:'.length), false)
                : editButton(all, name, id, { hidden: !visible.checked || undefined }))));
            return h('div', { class: `menu-row${hidden ? ' is-hidden' : ''}` }, h('span', { html: icon(iconName) }), text,
                h('label', { title: required ? 'Hace falta para jugar' : null }, visible, 'Se ve'),
                h('span', {},
                    iconBtn('up', `Subir ${label}`, `up:${id}`, index === 0, () => change((all) => moveButton(all, name, id, -1), 'Orden guardado')),
                    iconBtn('down', `Bajar ${label}`, `down:${id}`, index === buttons.length - 1, () => change((all) => moveButton(all, name, id, 1), 'Orden guardado'))));
        }),
        h('p', { class: 'muted' }, 'Para añadir un botón, crea un panel y elige en qué menús sale.'),
    ];
}

// ─── Paneles ──────────────────────────────────────────────────────────────────

const ICONS: [IconName, string][] = [['book', 'Libro'], ['image', 'Imagen'], ['people', 'Personas'], ['key', 'Llave'], ['bag', 'Bolsa'], ['star', 'Estrella'],
    ['flag', 'Bandera'], ['pen', 'Pluma'], ['globe', 'Mundo'], ['puzzle', 'Pieza'], ['tapestry', 'Tapiz']];
const BLOCK_NAMES: Record<PanelBlock['type'], string> = { heading: 'Título', text: 'Texto', image: 'Imagen', link: 'Botón a otro panel' };

function conditionFields(key: string, when: TitleCondition | undefined, save: (when?: TitleCondition) => void): HTMLElement[] {
    const flags = project.flags.map(({ key: flag, value }): [string, string] => [`${flag}=${value}`, `${flag} = ${value}`]);
    return [
        sceneField(`${key}-scene`, 'Al llegar a la escena', project.sceneList, when?.scene ?? '', { none: 'Cualquiera' },
            (scene) => save(editCondition(when, { scene: scene || undefined }))),
        choice(`${key}-flag`, 'Cuando una marca del guion vale', 'Ninguna', flags, when?.flag ? `${when.flag.key}=${when.flag.value}` : '', (picked) => {
            const [flag, value] = picked.split('=');
            save(editCondition(when, { flag: picked ? { key: flag, value } : undefined }));
        }),
    ];
}

function panelFields(panel: PanelData): HTMLElement[] {
    const { id, title, blocks } = panel;
    const save = (changes: Partial<PanelData>) => change((all) => editPanel(all, id, changes), 'Panel guardado');
    const others = panels().filter((other) => other.id !== id);
    const shownIn = menusWith(ui, id);
    return [
        ...warnings(panelProblems(ui, panel, project)),
        textField('title', 'Título', title, (value) => save({ title: value }), { required: true }),
        choice('icon', 'Icono del botón', null, ICONS, panel.icon ?? 'book', (picked) => save({ icon: picked as IconName })),
        h('h3', {}, 'Desde dónde se abre'),
        h('div', { class: 'checks' }, ...(Object.keys(MENU_NAMES) as MenuName[]).map((name) => {
            const input = h('input', { type: 'checkbox', checked: shownIn.includes(name), 'data-focus': `in:${name}` });
            input.addEventListener('change', () => change((all) => togglePanelButton(all, name, id, input.checked)));
            return h('label', {}, input, MENU_NAMES[name]);
        })),
        h('h3', {}, 'Cuándo aparece su botón'),
        ...conditionFields('panel', panel.when, (when) => save({ when })),
        h('p', { class: 'muted' }, 'Cuenta lo vivido en cualquier partida.'),
        h('h3', {}, 'Contenido'),
        ...blocks.map((block, index) => blockFields(block, index, blocks, others, save)),
        h('div', { class: 'add-block' }, ...(Object.keys(BLOCK_NAMES) as PanelBlock['type'][])
            .filter((type) => type !== 'link' || others.length)
            .map((type) => h('button', { type: 'button', class: 'btn', html: `${icon('plus')}${BLOCK_NAMES[type]}`, 'data-focus': `add:${type}`,
                on: { click: () => save({ blocks: [...blocks, NEW_BLOCKS[type](others, project.images)] }) } }))),
        h('button', { type: 'button', class: 'btn btn--danger', html: `${icon('trash')}Eliminar panel`, on: { click: () => remove(panel) } }),
    ];
}

function blockFields(block: PanelBlock, index: number, blocks: PanelBlock[], others: PanelData[], save: (changes: Partial<PanelData>) => void): HTMLElement {
    const key = `block-${index}`;
    const name = BLOCK_NAMES[block.type];
    const edit = (changes: Partial<Record<'text' | 'image' | 'alt' | 'panel', string>> | { when?: TitleCondition }) =>
        save({ blocks: blocks.map((other, i) => (i === index ? { ...other, ...changes } as PanelBlock : other)) });
    const move = (step: -1 | 1) => {
        const next = [...blocks];
        [next[index], next[index + step]] = [next[index + step], next[index]];
        save({ blocks: next });
    };
    const fields = {
        heading: () => [textField(key, 'Título', (block as { text: string }).text, (text) => edit({ text }))],
        text:    () => [textField(key, 'Texto', (block as { text: string }).text, (text) => edit({ text }), { rows: 5, placeholder: 'Vale {rojo}, {b}… como en el guion' })],
        image:   () => [
            choice(key, 'Imagen', null, same(project.images), (block as { image: string }).image, (image) => edit({ image })),
            textField(`${key}-alt`, 'Qué se ve, para quien no puede verla', (block as { alt?: string }).alt ?? '', (alt) => edit({ alt })),
        ],
        link:    () => [
            choice(key, 'Panel que abre', null, others.map(({ id, title }): [string, string] => [id, title]), (block as { panel: string }).panel, (panel) => edit({ panel })),
            textField(`${key}-text`, 'Texto del botón', (block as { text?: string }).text ?? '', (text) => edit({ text }), { placeholder: 'El título del panel' }),
        ],
    }[block.type]();
    return h('section', { class: 'block', 'aria-label': `${name} ${index + 1}` },
        h('div', { class: 'block__head' }, h('strong', {}, name),
            iconBtn('up', 'Subir', `${key}-up`, index === 0, () => move(-1)),
            iconBtn('down', 'Bajar', `${key}-down`, index === blocks.length - 1, () => move(1)),
            iconBtn('trash', 'Quitar', `${key}-remove`, false, () => save({ blocks: blocks.filter((_, i) => i !== index) }))),
        ...fields,
        h('details', { open: Boolean(block.when) }, h('summary', {}, block.when ? 'Aparece más tarde' : 'Que aparezca más tarde…'),
            ...conditionFields(key, block.when, (when) => edit({ when }))));
}

byId('btn-new').addEventListener('click', async () => {
    const answer = await ask({
        title: 'Nuevo panel', message: 'Una pantalla tuya: glosario, mapa, diario… Su botón saldrá en el menú de pausa; después puedes cambiarlo.',
        input: { label: 'Título', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un título, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear panel' }],
    });
    if (!answer) return;
    const title = answer.text.trim();
    const id = idFrom(title, panels().map((panel) => panel.id));
    part.value = '';
    change((all) => togglePanelButton({ ...all, panels: [...(all.panels ?? []), { id, title, blocks: [{ type: 'text', text: 'Escribe aquí.' }] }] }, 'pause', id, true), `${title} creado`, `panel:${id}`);
    queue = queue.then(() => open(`panel:${id}`));
});

async function remove({ id, title }: PanelData): Promise<void> {
    const answer = await ask({
        title: `¿Eliminar ${title}?`, message: 'Se quitan también los botones que lo abren. Sus imágenes no se borran.',
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (!answer) return;
    change((all) => removePanel(all, id), `${title} eliminado`, 'colors');
}

// Al volver, por si hay escenas o imágenes nuevas. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement?.matches('input, textarea, select') || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().then(() => open(current)).catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
