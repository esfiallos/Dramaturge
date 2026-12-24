// src/ui/components/Toast.ts — aviso breve que desaparece solo.

import { h } from '../dom.ts';

const VISIBLE_MS = 2600;

export class Toast {
    readonly root = h('div', { class: 'toast', role: 'status' });
    #timer: ReturnType<typeof setTimeout> | undefined;

    show(message: string): void {
        this.root.textContent = message;
        this.root.classList.add('toast--visible');
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => this.root.classList.remove('toast--visible'), VISIBLE_MS);
    }
}
