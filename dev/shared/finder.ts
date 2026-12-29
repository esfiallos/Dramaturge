// dev/shared/finder.ts — buscador del taller: se escribe, se baja con las flechas y se elige con Enter.

import { h } from '../../src/ui/dom.ts';
import { icon, type IconName } from '../../src/ui/icons.ts';

export interface FinderItem {
    id: string;
    label: string;
    help?: string;
    icon?: IconName;
    /** Color del icono: un `data-group`. */
    tint?: string;
    /** Título bajo el que aparece. */
    group?: string;
    /** Dato corto a la derecha. */
    note?: string;
    /** Va marcado: es lo que hay ahora. */
    current?: boolean;
    /** Botón junto al elemento. No elige ni cierra. */
    action?: { label: string; icon: IconName; pressed: boolean; run: () => void };
}

interface Options {
    title: string;
    placeholder: string;
    /** Se vuelve a pedir con cada letra y tras cada `action`. */
    items: (query: string) => FinderItem[];
    none: string;
}

/** Resuelve con el ID elegido, o null si se cierra sin elegir. */
export function openFinder({ title, placeholder, items, none }: Options): Promise<string | null> {
    const input = h('input', {
        type: 'search', placeholder, 'aria-label': title, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'finder-list',
        'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false',
    });
    const list = h('div', { class: 'finder__list', id: 'finder-list', role: 'listbox', 'aria-label': title });
    const dialog = h('dialog', { class: 'finder', 'aria-label': title }, input, list,
        h('p', { class: 'finder__keys', html: '<span><kbd>↑</kbd> <kbd>↓</kbd> moverse</span><span><kbd>Enter</kbd> elegir</span><span><kbd>Esc</kbd> cerrar</span>' }));
    let shown: FinderItem[] = [];
    let active = 0;
    let chosen: string | null = null;

    const choose = (id: string) => { chosen = id; dialog.close(); };
    const mark = (index: number, scroll = true) => {
        active = index;
        list.querySelectorAll('[role="option"]').forEach((option, at) => {
            option.setAttribute('aria-selected', String(at === index));
            if (at === index && scroll) option.scrollIntoView({ block: 'nearest' });
        });
        if (shown.length) input.setAttribute('aria-activedescendant', `finder-${index}`);
        else input.removeAttribute('aria-activedescendant');
    };
    const draw = (index: number) => {
        shown = items(input.value);
        list.replaceChildren(...(shown.length ? shown.flatMap((item, at) => [
            ...(item.group && item.group !== shown[at - 1]?.group ? [h('h3', {}, item.group)] : []), row(item, at),
        ]) : [h('p', { class: 'blank' }, none)]));
        mark(Math.max(0, Math.min(index, shown.length - 1)));
    };
    const row = ({ id, label, help, icon: name, tint, note, current, action }: FinderItem, index: number) => h('div', { class: 'finder__row', role: 'presentation' },
        h('div', { class: 'finder__item', role: 'option', id: `finder-${index}`, on: { click: () => choose(id), pointermove: () => { if (active !== index) mark(index, false); } } },
            name ? h('span', { class: 'finder__icon', 'data-group': tint, html: icon(name) }) : null,
            h('span', { class: 'finder__text' }, label, help ? h('small', {}, help) : null),
            note || current ? h('small', {}, [current ? 'Actual' : '', note].filter(Boolean).join(' · ')) : null),
        action ? h('button', {
            type: 'button', class: 'finder__action', html: icon(action.icon), title: action.label, 'aria-label': `${action.label}: ${label}`, 'aria-pressed': String(action.pressed),
            on: { click: () => { action.run(); draw(index); input.focus(); } },
        }) : null);

    input.addEventListener('input', () => draw(0));
    input.addEventListener('keydown', (event) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step && shown.length) mark((active + step + shown.length) % shown.length);
        else if (event.key === 'Enter' && shown[active]) choose(shown[active].id);
        else return;
        event.preventDefault();
    });
    // Un clic fuera la cierra. Escape ya lo hace el navegador.
    dialog.addEventListener('pointerdown', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', (event) => event.stopPropagation());

    document.body.append(dialog);
    draw(0);
    const start = shown.findIndex(({ current }) => current);
    dialog.showModal();
    if (start > 0) mark(start);
    return new Promise((resolve) => dialog.addEventListener('close', () => { dialog.remove(); resolve(chosen); }));
}
