// Las opciones de una elección, sobre la escena. Lo usan el juego y la vista previa de /dev.

import './choice.css';
import { t } from '../../../core/i18n.ts';
import type { ChoiceQuestion } from '../../../core/EngineHooks.ts';
import { richText } from '../../../modules/richText.ts';
import { h } from '../../dom.ts';

/** Quien pasa texto a clics rápidos no debe elegir sin querer. */
const GUARD_MS = 350;

export class ChoicePanel {
    readonly root = h('div', { class: 'choice', role: 'group', 'aria-label': t('Elige una opción'), hidden: true });
    #answer: ((index: number) => void) | null = null;
    #shownAt = 0;

    get active(): boolean {
        return this.#answer !== null;
    }

    ask({ prompt, options }: ChoiceQuestion): Promise<number> {
        this.root.replaceChildren(
            ...(prompt === null ? [] : [h('p', { class: 'choice__prompt' }, ...richText(prompt))]),
            ...options.map((text, index) => h('button', { class: 'choice__option', type: 'button', on: { click: () => this.#pick(index) } },
                h('span', {}, ...richText(text)))));
        this.root.classList.toggle('choice--centered', prompt !== null);
        this.root.hidden = false;
        this.#shownAt = performance.now();
        return new Promise((resolve) => { this.#answer = resolve; });
    }

    /** Se abandona la partida: nadie espera ya la respuesta. */
    cancel(): void {
        this.#answer = null;
        this.root.hidden = true;
        this.root.replaceChildren();
    }

    /** Flechas para recorrer las opciones y números para elegirlas. @returns true si la tecla era suya */
    onKey(event: KeyboardEvent): boolean {
        if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return false;
        const buttons = [...this.root.querySelectorAll('button')];
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) {
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = current === -1 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
            buttons[next].focus();
        } else if (/^[1-9]$/.test(event.key) && buttons[Number(event.key) - 1]) {
            this.#pick(Number(event.key) - 1);
        } else return false;
        event.preventDefault();
        return true;
    }

    #pick(index: number): void {
        const answer = this.#answer;
        if (!answer || performance.now() - this.#shownAt < GUARD_MS) return;
        this.cancel();
        answer(index);
    }
}
