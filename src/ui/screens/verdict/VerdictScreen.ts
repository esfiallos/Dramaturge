// Resolución del acertijo: el personaje piensa un momento y reacciona al resultado.

import './verdict.css';
import { t } from '../../../core/i18n.ts';
import type { HostSprites, Verdict } from '../../../modules/PuzzleSystem.ts';
import { h } from '../../dom.ts';
import { setSprite } from '../../hostSprite.ts';
import type { Screen } from '../../ScreenManager.ts';

const SUSPENSE_MS = 1700;

export class VerdictScreen implements Screen {
    readonly name = 'verdict';
    readonly root: HTMLElement;
    readonly #host    = h('img', { class: 'verdict__host', alt: '', hidden: true });
    readonly #heading = h('h1', { class: 'verdict__heading' });
    readonly #detail  = h('p', { class: 'verdict__detail' });
    readonly #explanation = h('p', { class: 'verdict__explanation' });
    readonly #retry   = h('button', { class: 'ticket ticket--gold', type: 'button', on: { click: () => this.#finish(true) } }, t('Intentar de nuevo'));
    readonly #next    = h('button', { class: 'ticket', type: 'button', on: { click: () => this.#finish(false) } });
    #reveal: (() => void) | null = null;
    #timer = 0;
    #resolve: ((retry: boolean) => void) | null = null;

    constructor() {
        this.root = h('section', { class: 'slate', on: { click: () => this.#reveal?.() } },
            h('div', { class: 'verdict__rays', 'aria-hidden': 'true' }),
            this.#host,
            h('div', { class: 'verdict__result', 'aria-live': 'polite' }, this.#heading, this.#detail, this.#explanation,
                h('div', { class: 'verdict__actions' }, this.#retry, this.#next)));
    }

    /** Resuelve true si el jugador quiere volver a intentarlo. Un clic adelanta el suspense. */
    play(verdict: Verdict, host: HostSprites): Promise<boolean> {
        this.stop();
        this.root.dataset.phase = 'thinking';
        this.#heading.textContent = t('Veamos…');
        this.#detail.textContent = this.#explanation.textContent = '';
        void setSprite(this.#host, host.thinking);

        this.#reveal = () => {
            this.stop();
            const { passed, score, attemptsLeft } = verdict;
            this.root.dataset.phase = passed ? 'pass' : 'fail';
            void setSprite(this.#host, passed ? host.pass : host.fail);
            this.#heading.textContent = passed ? t('¡Resuelto!') : t('No era eso');
            this.#detail.textContent = passed ? (score ? t('Ganas {n} puntos', { n: score }) : t('Todo encaja'))
                : attemptsLeft === 0 ? t('El misterio queda sin resolver')
                : attemptsLeft === 1 ? t('Te queda un intento') : t('Te quedan {n} intentos', { n: attemptsLeft });
            this.#explanation.textContent = verdict.explanation ?? '';
            this.#retry.hidden = attemptsLeft === 0;
            this.#next.textContent = attemptsLeft === 0 ? t('Continuar') : t('Dejarlo así');
            if (!this.root.inert) (attemptsLeft === 0 ? this.#next : this.#retry).focus({ preventScroll: true });
        };
        this.#timer = window.setTimeout(this.#reveal, SUSPENSE_MS);
        return new Promise((resolve) => { this.#resolve = resolve; });
    }

    stop(): void {
        clearTimeout(this.#timer);
        this.#reveal = null;
    }

    #finish(retry: boolean): void {
        if (this.root.dataset.phase === 'thinking') return;
        this.#resolve?.(retry);
        this.#resolve = null;
    }
}
