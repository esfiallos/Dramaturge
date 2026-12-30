// Lo que lleva el jugador: a la izquierda todo, a la derecha lo que está mirando.

import './inventory.css';
import { t } from '../../../core/i18n.ts';
import type { ItemData } from '../../../core/items.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { itemPicture } from '../../itemPicture.ts';
import type { Screen } from '../../ScreenManager.ts';

export class InventoryScreen implements Screen {
    readonly name = 'inventory';
    readonly root: HTMLElement;
    readonly #body = h('div', { class: 'inventory__body' });
    /** El que se estaba mirando: al volver a abrir, sigue ahí. */
    #selected = '';

    constructor(actions: { onBack(): void }) {
        this.root = createSheet(t('Objetos'), this.#body, actions.onBack).root;
    }

    render(items: ItemData[]): void {
        if (!items.length) {
            this.#body.replaceChildren(h('p', { class: 'empty' }, t('Todavía no llevas nada. Aquí verás lo que encuentres en la historia.')));
            return;
        }
        const detail = h('article', { class: 'inventory__detail', 'aria-live': 'polite' });
        const buttons = items.map((item) => h('button', { type: 'button', class: 'inventory__item', on: { click: () => select(item) } },
            itemPicture(item), h('span', {}, item.name)));
        const select = (item: ItemData) => {
            this.#selected = item.id;
            buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(items[i] === item)));
            detail.replaceChildren(itemPicture(item), h('h2', {}, item.name), item.text ? h('p', {}, item.text) : '');
            detail.scrollTop = 0;
        };
        this.#body.replaceChildren(h('div', { class: 'inventory__items', role: 'group', 'aria-label': t('Lo que llevas') }, ...buttons), detail);
        // Lo último que se consiguió es lo que más interesa.
        select(items.find(({ id }) => id === this.#selected) ?? items.at(-1)!);
    }
}
