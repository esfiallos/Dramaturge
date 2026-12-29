// dev/interface/rules.ts — cambios y avisos de la página «Interfaz». Puro: sin DOM ni red.

import { arrangeMenu, type ColorName, type InterfaceData, type MenuItem, type MenuName, MENUS, panelButton, type PanelBlock, type PanelData, type Theme } from '../../src/core/interface.ts';
import { allColors, contrast } from '../../src/ui/theme.ts';
import type { Project } from '../project.ts';
import { conditionProblems } from '../title/rules.ts';

/** Sin claves vacías: el archivo solo dice lo que cambia respecto al motor. */
export function compact<T extends object>(data: T): T {
    return Object.fromEntries(Object.entries(data).filter(([, value]) =>
        value !== undefined && value !== '' && !(typeof value === 'object' && value !== null && Object.keys(value).length === 0))) as T;
}

/** Cambia una parte del aspecto: `''` o undefined vuelve a lo del motor. */
export function editTheme<K extends keyof Theme>(ui: InterfaceData, part: K, changes: Partial<NonNullable<Theme[K]>>): InterfaceData {
    const theme = compact({ ...ui.theme, [part]: compact({ ...ui.theme?.[part], ...changes }) });
    return compact({ ...ui, theme });
}

/** El menú entero como lista, para poder moverlo y cambiarlo. */
const listMenu = (ui: InterfaceData, name: MenuName): MenuItem[] => arrangeMenu(name, ui).map(({ id }) => {
    const written = ui.menus?.[name]?.find((item) => item.id === id);
    return compact({ id, label: written?.label, hidden: written?.hidden || undefined });
});
const withMenu = (ui: InterfaceData, name: MenuName, items: MenuItem[]): InterfaceData => {
    const isDefault = items.length === MENUS[name].length && items.every((item, i) => item.id === MENUS[name][i].id && !item.label && !item.hidden);
    return compact({ ...ui, menus: compact({ ...ui.menus, [name]: isDefault ? undefined : items }) });
};

export function moveButton(ui: InterfaceData, name: MenuName, id: string, step: -1 | 1): InterfaceData {
    const items = listMenu(ui, name);
    const from = items.findIndex((item) => item.id === id);
    const to = from + step;
    if (from < 0 || !items[to]) return ui;
    [items[from], items[to]] = [items[to], items[from]];
    return withMenu(ui, name, items);
}
export const editButton = (ui: InterfaceData, name: MenuName, id: string, changes: Partial<MenuItem>): InterfaceData =>
    withMenu(ui, name, listMenu(ui, name).map((item) => (item.id === id ? compact({ ...item, ...changes }) : item)));

/** Pone o quita el botón que abre un panel. En la portada y la pausa entra antes de «Ajustes». */
export function togglePanelButton(ui: InterfaceData, name: MenuName, panel: string, isOn: boolean): InterfaceData {
    const items = listMenu(ui, name).filter(({ id }) => id !== panelButton(panel));
    if (isOn) {
        const before = items.findIndex(({ id }) => id === (name === 'hud' ? 'pause' : 'settings'));
        items.splice(before < 0 ? items.length : before, 0, { id: panelButton(panel) });
    }
    return withMenu(ui, name, items);
}
/** Menús desde los que se abre. */
export const menusWith = (ui: InterfaceData, panel: string): MenuName[] =>
    (Object.keys(MENUS) as MenuName[]).filter((name) => ui.menus?.[name]?.some(({ id }) => id === panelButton(panel)));

export const editPanel = (ui: InterfaceData, id: string, changes: Partial<PanelData>): InterfaceData =>
    ({ ...ui, panels: ui.panels?.map((panel) => (panel.id === id ? { ...compact({ ...panel, ...changes }), blocks: changes.blocks ?? panel.blocks } : panel)) });

/** Quita el panel y todo lo que lleva a él. */
export function removePanel(ui: InterfaceData, id: string): InterfaceData {
    const clean = (Object.keys(MENUS) as MenuName[]).reduce((next, name) => (menusWith(next, id).includes(name) ? togglePanelButton(next, name, id, false) : next), ui);
    return compact({
        ...clean,
        panels: clean.panels?.filter((panel) => panel.id !== id)
            .map((panel) => ({ ...panel, blocks: panel.blocks.filter((block) => block.type !== 'link' || block.panel !== id) })),
    });
}

export const NEW_BLOCKS: Record<PanelBlock['type'], (panels: PanelData[], images: string[]) => PanelBlock> = {
    heading: () => ({ type: 'heading', text: '' }),
    text:    () => ({ type: 'text', text: '' }),
    image:   (_panels, images) => ({ type: 'image', image: images[0] ?? '' }),
    link:    (panels) => ({ type: 'link', panel: panels[0]?.id ?? '' }),
};

/** Combinaciones de texto y fondo que cuesta leer. */
export function colorProblems(colors: Partial<Record<ColorName, string>> = {}): string[] {
    const c = allColors(colors);
    const pairs: [ColorName, string][] = [['ink', 'El texto'], ['red', 'El rojo'], ['blue', 'El azul'], ['gold', 'El dorado']];
    return pairs.filter(([name]) => contrast(c[name], c.paper) < 4.5).map(([, label]) => `${label} se lee mal sobre el papel: separa más los dos tonos.`);
}

/** Lo que falla o no se verá nunca en un panel. */
export function panelProblems(ui: InterfaceData, panel: PanelData, known: Pick<Project, 'scenes' | 'flags' | 'images'>): string[] {
    const problems = conditionProblems(panel.when, known);
    const linked = ui.panels?.some(({ blocks }) => blocks.some((block) => block.type === 'link' && block.panel === panel.id));
    if (!menusWith(ui, panel.id).length && !linked) problems.push('Ningún botón lo abre: elige en qué menú sale.');
    if (!panel.blocks.length) problems.push('Está vacío.');
    for (const block of panel.blocks) {
        problems.push(...conditionProblems(block.when, known));
        if (block.type === 'image' && !known.images.includes(block.image)) problems.push(`Falta la imagen ${block.image || 'de una parte'}.`);
        if (block.type === 'link' && !ui.panels?.some(({ id }) => id === block.panel)) problems.push('Un botón lleva a un panel que ya no existe.');
    }
    return [...new Set(problems)];
}

