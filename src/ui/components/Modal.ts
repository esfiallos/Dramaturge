// src/ui/components/Modal.ts — pregunta con dos respuestas. Devuelve una Promise.

import { t } from '../../core/i18n.ts';
import { h } from '../dom.ts';

export interface ModalOptions {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
}

export class Modal {
    readonly root: HTMLDialogElement;
    readonly #title   = h('h2', { class: 'modal__title' });
    readonly #message = h('p', { class: 'modal__message' });
    readonly #confirm = h('button', { class: 'btn btn--primary', type: 'button' });
    readonly #cancel  = h('button', { class: 'btn', type: 'button' });
    #resolve: ((confirmed: boolean) => void) | null = null;

    constructor() {
        this.root = h('dialog', { class: 'modal frame' },
            this.#title, this.#message,
            h('div', { class: 'modal__actions' }, this.#cancel, this.#confirm));
        this.#confirm.addEventListener('click', () => this.#finish(true));
        this.#cancel.addEventListener('click', () => this.#finish(false));
        // Escape nativo de <dialog>: cuenta como cancelar.
        this.root.addEventListener('cancel', (event) => {
            event.preventDefault();
            this.#finish(false);
        });
    }

    get isOpen(): boolean {
        return this.root.open;
    }

    ask({ title, message, confirmLabel, cancelLabel = t('Cancelar') }: ModalOptions): Promise<boolean> {
        this.#finish(false);
        this.#title.textContent   = title;
        this.#message.textContent = message;
        this.#confirm.textContent = confirmLabel;
        this.#cancel.textContent  = cancelLabel;
        this.root.showModal();
        return new Promise((resolve) => { this.#resolve = resolve; });
    }

    #finish(confirmed: boolean): void {
        if (this.root.open) this.root.close();
        this.#resolve?.(confirmed);
        this.#resolve = null;
    }
}
