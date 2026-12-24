// Pantalla del acertijo: enunciado a la izquierda, respuesta a la derecha.
// Cada tipo de puzzle solo aporta su zona de respuesta (ver ANSWER_AREAS).

import './puzzle.css';
import type { PuzzleData, PuzzleType } from '../../../core/database/db.ts';
import type { PuzzleAnswer } from '../../../modules/PuzzleSystem.ts';
import { iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { setSprite } from '../../hostSprite.ts';
import { icon } from '../../icons.ts';
import type { Screen } from '../../ScreenManager.ts';

/** `set` recibe la respuesta provisional, o null si aún no hay ninguna. */
type AnswerArea = (puzzle: PuzzleData, inventory: string[], set: (answer: PuzzleAnswer) => void) => HTMLElement;

/** 'llave_maestra' → 'Llave maestra' */
export function itemLabel(itemKey: string): string {
    const text = itemKey.replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Botones de los que solo uno queda elegido. */
function pickOne<T extends PuzzleAnswer>(
    className: string, options: { value: T; content: (Node | string)[] }[], set: (answer: T) => void,
): HTMLElement {
    const buttons = options.map(({ value, content }) => h('button', {
        type: 'button', class: `${className}__option`, 'aria-pressed': 'false',
        on: { click: (event) => {
            for (const button of buttons) button.setAttribute('aria-pressed', String(button === event.currentTarget));
            set(value);
        } },
    }, ...content));
    return h('div', { class: className }, ...buttons);
}

const ANSWER_AREAS: Record<PuzzleType, AnswerArea> = {
    MULTIPLE_CHOICE: (puzzle, _inventory, set) =>
        pickOne('puzzle__choices', (puzzle.options ?? []).map((text, value) => ({ value, content: [text] })), set),

    FREE_TEXT: (_puzzle, _inventory, set) => {
        const input = h('input', {
            type: 'text', class: 'puzzle__input', placeholder: 'Escribe tu respuesta', 'aria-label': 'Tu respuesta',
            autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
            on: { input: () => set(input.value.trim() || null) },
        });
        return input;
    },

    INVENTORY: (_puzzle, inventory, set) => inventory.length === 0
        ? h('p', { class: 'puzzle__empty' }, 'No llevas ningún objeto que puedas usar.')
        : pickOne('puzzle__items', inventory.map((key) => ({
            value: key, content: [h('span', { class: 'puzzle__item-icon', html: icon(/llave/.test(key) ? 'key' : 'bag') }), itemLabel(key)],
        })), set),
};

export class PuzzleScreen implements Screen {
    readonly name = 'puzzle';
    readonly root: HTMLElement;
    readonly #title  = h('h1', { class: 'puzzle__title' });
    readonly #meta   = h('p', { class: 'puzzle__meta' });
    readonly #text   = h('p', { class: 'puzzle__text' });
    readonly #host   = h('img', { class: 'puzzle__host', alt: '', hidden: true });
    readonly #area   = h('div', { class: 'puzzle__area' });
    readonly #submit: HTMLButtonElement;
    #answer: PuzzleAnswer = null;
    #resolve: ((answer: PuzzleAnswer) => void) | null = null;

    constructor(options: { onPause?: () => void; confirmGiveUp(): Promise<boolean> }) {
        this.#submit = h('button', { class: 'ticket ticket--gold', type: 'submit' }, 'Comprobar');
        const giveUp = h('button', { class: 'puzzle__give-up', type: 'button', on: {
            click: async () => { if (await options.confirmGiveUp()) this.#finish(null); },
        } }, 'Dejarlo sin resolver');

        this.root = h('section', { class: 'slate' },
            h('header', { class: 'puzzle__header' }, this.#meta, this.#title,
                options.onPause ? iconButton('pause', 'Pausa', options.onPause, 'puzzle__pause') : null),
            h('div', { class: 'puzzle__page frame' }, this.#text, this.#host),
            h('form', { class: 'puzzle__answer', on: {
                submit: (event) => {
                    event.preventDefault();
                    if (this.#answer !== null) this.#finish(this.#answer);
                },
            } }, this.#area, h('div', { class: 'puzzle__actions' }, this.#submit, giveUp)));
    }

    /** Muestra el acertijo y resuelve con la respuesta, o null si el jugador lo deja. */
    render(puzzle: PuzzleData, inventory: string[], hostSprite: string | null): Promise<PuzzleAnswer> {
        this.#title.textContent = puzzle.title ?? 'Acertijo';
        this.#text.textContent  = puzzle.description ?? '';
        this.#meta.textContent  = puzzle.score ? `${puzzle.score} puntos` : 'Acertijo';
        void setSprite(this.#host, hostSprite);
        this.#setAnswer(null);
        this.#area.replaceChildren(ANSWER_AREAS[puzzle.type](puzzle, inventory, (answer) => this.#setAnswer(answer)));
        return new Promise((resolve) => { this.#resolve = resolve; });
    }

    focusAnswer(): void {
        this.#area.querySelector('input')?.focus({ preventScroll: true });
    }

    #setAnswer(answer: PuzzleAnswer): void {
        this.#answer = answer;
        this.#submit.disabled = answer === null;
    }

    #finish(answer: PuzzleAnswer): void {
        this.#resolve?.(answer);
        this.#resolve = null;
    }
}
