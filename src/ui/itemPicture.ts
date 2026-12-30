// src/ui/itemPicture.ts — la imagen de un objeto, o un icono si no tiene.

import type { ItemData } from '../core/items.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';

export function itemPicture({ id, image }: ItemData): HTMLElement {
    const frame = h('span', { class: 'item-picture', 'aria-hidden': 'true' });
    const symbol = () => { frame.innerHTML = icon(/llave/.test(id) ? 'key' : 'bag'); };
    if (image) frame.append(h('img', { src: `${import.meta.env.BASE_URL}assets/${image}`, alt: '', draggable: 'false', on: { error: symbol } }));
    else symbol();
    return frame;
}
