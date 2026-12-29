// dev/editor/toolbar.ts — botones para insertar comandos y menús desplegables.

import { COMMANDS, type Command, type Group } from '../../src/core/lang/commands.ts';
import { TEXT_COLORS, type TextStyle } from '../../src/core/markup.ts';
import { richAttributes } from '../../src/modules/richText.ts';
import { h } from '../../src/ui/dom.ts';
import { icon, type IconName } from '../../src/ui/icons.ts';

export const GROUPS: { id: Group; label: string; icon: IconName }[] = [
    { id: 'text',   label: 'Texto',     icon: 'pen' },
    { id: 'actor',  label: 'Personaje', icon: 'people' },
    { id: 'scene',  label: 'Escena',    icon: 'image' },
    { id: 'camera', label: 'Cámara',    icon: 'expand' },
    { id: 'audio',  label: 'Sonido',    icon: 'mic' },
    { id: 'puzzle', label: 'Acertijo',  icon: 'key' },
    { id: 'logic',  label: 'Historia',  icon: 'book' },
    { id: 'note',   label: 'Nota',      icon: 'copy' },
];
export const groupIcon = (group: Group) => GROUPS.find(({ id }) => id === group)!.icon;

export const commandIcon = ({ id, group }: Command): IconName => (id === 'title' ? 'title' : id === 'choice' ? 'choice' : id === 'option' ? 'next' : groupIcon(group));

/** Comandos que se ofrecen, en orden. */
export const OFFERED = COMMANDS.filter(({ hidden }) => !hidden);

interface MenuItem { label: string | Node; help?: string; run: () => void }

/** Bajo su botón, o encima si no cabe. Fijo: ningún panel con desplazamiento lo recorta. */
function place(button: HTMLElement, list: HTMLElement): void {
    const { left, top, bottom } = button.getBoundingClientRect();
    const below = innerHeight - bottom - 12;
    const up = list.scrollHeight > below && top > below;
    list.style.maxHeight = `${Math.min(innerHeight * .7, up ? top - 12 : below)}px`;
    list.style.left = `${Math.max(8, Math.min(left, innerWidth - list.offsetWidth - 8))}px`;
    list.style.top = up ? `${top - list.offsetHeight - 4}px` : `${bottom + 4}px`;
}

/** Botón con un menú: flechas para moverse, Escape para cerrar. */
export function menuButton(content: string, items: MenuItem[], className = ''): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'menu';
    wrapper.innerHTML = `<button type="button" class="${className}" aria-haspopup="menu" aria-expanded="false">${content}</button>
        <div class="menu__list" role="menu" hidden></div>`;
    const button = wrapper.querySelector('button')!;
    const list = wrapper.querySelector<HTMLElement>('.menu__list')!;

    // Al desplazar lo de detrás se separaría de su botón.
    const onScroll = (event: Event) => { if (!list.contains(event.target as Node)) toggle(false); };
    const toggle = (open: boolean) => {
        list.hidden = !open;
        if (open) place(button, list);
        window[open ? 'addEventListener' : 'removeEventListener']('scroll', onScroll, { capture: true });
        button.setAttribute('aria-expanded', String(open));
    };
    for (const { label, help, run } of items) {
        const item = document.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.append(label);
        if (help) item.append(Object.assign(document.createElement('small'), { textContent: help }));
        item.addEventListener('click', () => { toggle(false); button.focus(); run(); });
        list.append(item);
    }
    button.addEventListener('click', () => {
        toggle(list.hidden);
        if (!list.hidden) list.querySelector('button')?.focus();
    });
    wrapper.addEventListener('keydown', (event) => {
        if (list.hidden) return;
        const options = [...list.querySelectorAll('button')];
        const index = options.indexOf(document.activeElement as HTMLButtonElement);
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) options[(index + step + options.length) % options.length].focus();
        else if (event.key === 'Escape') { toggle(false); button.focus(); }
        else return;
        event.preventDefault();
    });
    wrapper.addEventListener('focusout', (event) => {
        if (!wrapper.contains(event.relatedTarget as Node)) toggle(false);
    });
    return wrapper;
}

/** Menú de estilos del texto. */
function styleMenu(onStyle: (style: TextStyle | null) => void): HTMLElement {
    const picker = h('input', { type: 'color', value: '#a04040', class: 'menu__color', tabindex: -1, 'aria-hidden': 'true' });
    picker.addEventListener('change', () => onStyle({ color: picker.value }));
    const sample = (label: string, style: TextStyle) => h('span', richAttributes(style), label);
    const menu = menuButton(`${icon('style')}Estilo ▾`, [
        ...TEXT_COLORS.map((color) => ({ label: sample(color[0].toUpperCase() + color.slice(1), { color }), run: () => onStyle({ color }) })),
        { label: 'Otro color…', run: () => picker.click() },
        { label: sample('Negrita', { bold: true }), help: 'Ctrl+B', run: () => onStyle({ bold: true }) },
        { label: sample('Cursiva', { italic: true }), help: 'Ctrl+I', run: () => onStyle({ italic: true }) },
        { label: 'Quitar estilos', run: () => onStyle(null) },
    ]);
    menu.querySelector('button')!.title = 'Color, negrita o cursiva para el texto seleccionado.';
    menu.append(picker);
    return menu;
}

export function mountInsertBar(container: HTMLElement, { onInsert, onCast, onVoice, onStyle }: {
    onInsert: (command: Command) => void; onCast: () => void; onVoice: () => void; onStyle: (style: TextStyle | null) => void;
}): void {
    const button = (label: string, help: string, name: IconName, run: () => void): HTMLElement => {
        const element = document.createElement('button');
        element.type = 'button';
        element.title = help;
        element.innerHTML = `${icon(name)}${label}`;
        element.addEventListener('click', run);
        return element;
    };
    for (const group of GROUPS) {
        const commands = OFFERED.filter((command) => command.group === group.id);
        const elements = group.id === 'text' || group.id === 'note' || commands.length === 1
            ? commands.map((command) => button(command.label, command.help, commandIcon(command), () => onInsert(command)))
            : [menuButton(`${icon(group.icon)}${group.label} ▾`,
                commands.map((command) => ({ label: command.label, help: command.help, run: () => onInsert(command) })))];
        if (group.id === 'actor') elements.unshift(button('Reparto', 'Elegir quién participa en la escena.', group.icon, onCast));
        if (group.id === 'text') elements.push(styleMenu(onStyle), button('Voz', 'Poner voz al diálogo del cursor, o al último antes de él.', 'mic', onVoice));
        elements.forEach((element) => { element.dataset.group = group.id; });
        container.append(...elements);
    }
}
