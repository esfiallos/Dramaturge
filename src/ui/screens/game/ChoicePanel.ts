// Lo que se le pregunta al jugador, sobre la escena: elegir una opción o escribir un texto. Lo usan el juego y la vista previa de /dev.

import './choice.css';
import { t } from '../../../core/i18n.ts';
import type { ChoiceQuestion, TextQuestion } from '../../../core/EngineHooks.ts';
import { plainText } from '../../../core/markup.ts';
import { richText } from '../../../modules/richText.ts';
import { h } from '../../dom.ts';

/** Quien pasa texto a clics rápidos no debe elegir sin querer. */
const GUARD_MS = 350;
/** Un nombre largo cabe; un párrafo rompería los textos donde se muestra. */
const MAX_TEXT = 40;

export class ChoicePanel {
    readonly root = h('div', { class: 'choice', role: 'group', 'aria-label': t('Elige una opción'), hidden: true });
    #answer: ((answer: number | string) => void) | null = null;
    /** Se está escribiendo: las teclas son del campo. */
    #writing = false;
    #shownAt = 0;

    get active(): boolean {
        return this.#answer !== null;
    }

    ask({ prompt, options }: ChoiceQuestion): Promise<number> {
        this.root.replaceChildren(
            ...(prompt === null ? [] : [h('p', { class: 'choice__prompt' }, ...richText(prompt))]),
            ...options.map((text, index) => h('button', { class: 'choice__option', type: 'button', on: { click: () => this.#reply(index) } },
                h('span', {}, ...richText(text, true)))));
        this.root.classList.toggle('choice--centered', prompt !== null);
        return this.#open<number>();
    }

    /** Pide un texto. Vacío solo vale si hay respuesta por defecto. */
    askText({ prompt, fallback }: TextQuestion): Promise<string> {
        const input = h('input', { type: 'text', class: 'choice__input', maxlength: String(MAX_TEXT), placeholder: fallback, 'aria-label': plainText(prompt), autocomplete: 'off', spellcheck: 'false' });
        const submit = (event: Event) => {
            event.preventDefault();
            const text = input.value.trim() || fallback;
            if (text) this.#reply(text);
            else input.focus();
        };
        this.root.replaceChildren(h('form', { class: 'choice__form', on: { submit } },
            h('p', { class: 'choice__prompt' }, ...richText(prompt)), input,
            h('button', { class: 'choice__option', type: 'submit' }, t('Aceptar'))));
        this.root.classList.add('choice--centered');
        this.#writing = true;
        const answer = this.#open<string>();
        input.focus();
        return answer;
    }

    #open<T extends number | string>(): Promise<T> {
        this.root.hidden = false;
        this.#shownAt = performance.now();
        return new Promise((resolve) => { this.#answer = resolve as (answer: number | string) => void; });
    }

    /** Se abandona la partida: nadie espera ya la respuesta. */
    cancel(): void {
        this.#answer = null;
        this.#writing = false;
        this.root.hidden = true;
        this.root.replaceChildren();
    }

    /** Flechas para recorrer las opciones y números para elegirlas. @returns true si la tecla era suya */
    onKey(event: KeyboardEvent): boolean {
        if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return false;
        if (this.#writing) return event.key !== 'Escape';
        const buttons = [...this.root.querySelectorAll('button')];
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) {
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = current === -1 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
            buttons[next].focus();
        } else if (/^[1-9]$/.test(event.key) && buttons[Number(event.key) - 1]) {
            this.#reply(Number(event.key) - 1);
        } else return false;
        event.preventDefault();
        return true;
    }

    #reply(value: number | string): void {
        const answer = this.#answer;
        if (!answer || performance.now() - this.#shownAt < GUARD_MS) return;
        this.cancel();
        answer(value);
    }
}
