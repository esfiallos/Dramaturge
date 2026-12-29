// src/ui/components/sheet.ts
// Estructura común de las pantallas secundarias: rótulo, marco y botón Volver.

import { t } from '../../core/i18n.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';

export function createSheet(title: string, content: HTMLElement, onBack: () => void) {
    const heading = h('h1', { class: 'plaque sheet__title' }, title);
    const back = h('button', { class: 'btn sheet__back', type: 'button', on: { click: onBack } });
    back.innerHTML = `${icon('back')}<span>${t('Volver')}</span>`;
    const root = h('section', { class: 'sheet stitched' },
        heading, h('div', { class: 'sheet__frame frame' }, content), back);
    return { root, heading };
}

/** Botón con icono y texto. */
export function iconButton(
    iconName: Parameters<typeof icon>[0], label: string, onClick: () => void, className = 'btn',
): HTMLButtonElement {
    const button = h('button', { class: className, type: 'button', on: { click: onClick } });
    button.innerHTML = icon(iconName);
    button.append(h('span', {}, label));
    return button;
}
