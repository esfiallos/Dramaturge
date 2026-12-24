// src/ui/components/Loading.ts — velo de carga entre pantallas.

import { h } from '../dom.ts';

export class Loading {
    readonly #message = h('p');
    readonly root = h('div', { class: 'loading', role: 'status' },
        h('span', { class: 'loading__moon', 'aria-hidden': 'true' }), this.#message);

    get isOpen(): boolean {
        return this.root.classList.contains('loading--visible');
    }

    show(message: string): void {
        this.#message.textContent = message;
        this.root.classList.add('loading--visible');
    }

    hide(): void {
        this.root.classList.remove('loading--visible');
    }
}
