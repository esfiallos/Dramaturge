// Duelo rápido sobre la escena: dos personajes frente a frente y poco tiempo para responder. Lo usan el juego y la vista previa de /dev.

import './duel.css';
import { t } from '../../../core/i18n.ts';
import { Duel, type DuelQuestion } from '../../../modules/Duel.ts';
import { richText } from '../../../modules/richText.ts';
import { h } from '../../dom.ts';
import { preloadSprites, setSprite } from '../../hostSprite.ts';
import { DUEL_PACES, loadDuelTime } from '../../preferences.ts';

/** Al volver a la pestaña no se descuenta lo que estuvo sin verse. */
const MAX_STEP_MS = 100;

export class DuelPanel {
    readonly #sprites = { left: h('img', { alt: '', hidden: true }), right: h('img', { alt: '', hidden: true }) };
    readonly #names = { left: h('p', { class: 'plaque duel__name' }), right: h('p', { class: 'plaque duel__name' }) };
    readonly #rounds = h('p', { class: 'duel__rounds' });
    readonly #text = h('p', { class: 'duel__text', 'aria-live': 'assertive' });
    readonly #bar = h('div', { class: 'duel__time', 'aria-hidden': 'true' }, h('span'));
    readonly #options = h('div', { class: 'duel__options' });
    readonly root = h('div', { class: 'duel', role: 'group', 'aria-label': t('Duelo'), hidden: true },
        ...(['left', 'right'] as const).map((side) => h('div', { class: `duel__side duel__side--${side}` }, this.#sprites[side])),
        h('div', { class: 'duel__slash', 'aria-hidden': 'true' }),
        this.#names.left, this.#names.right,
        h('div', { class: 'duel__box' }, this.#rounds, this.#text, this.#bar, this.#options));

    #duel: Duel | null = null;
    #question!: DuelQuestion;
    #frame = 0;
    #drawn = '';

    get active(): boolean {
        return this.#duel !== null;
    }

    /** Se resuelve al ganar. */
    play(question: DuelQuestion): Promise<void> {
        this.cancel();
        const duel = this.#duel = new Duel(question.rounds);
        this.#question = question;
        this.#names.left.textContent = question.left;
        this.#names.right.textContent = question.right;
        preloadSprites(question.rounds.flatMap(({ sprites }) => [sprites.left, sprites.right]));
        this.root.hidden = false;
        this.#draw();

        return new Promise((resolve) => {
            let last = performance.now();
            const step = (now: number) => {
                if (this.#duel !== duel) return;
                const ms = Math.min(Math.max(now - last, 0), MAX_STEP_MS);
                last = now;
                // Con la pausa u otra pantalla encima, el tiempo espera.
                if (!this.root.closest('[inert]')) duel.tick(ms, DUEL_PACES[loadDuelTime()]);
                if (duel.phase === 'over') {
                    this.cancel();
                    return resolve();
                }
                this.#draw();
                this.#frame = requestAnimationFrame(step);
            };
            this.#frame = requestAnimationFrame(step);
        });
    }

    /** Se abandona la partida: nadie espera ya el resultado. */
    cancel(): void {
        cancelAnimationFrame(this.#frame);
        this.#duel = null;
        this.#drawn = '';
        this.root.hidden = true;
        this.#options.replaceChildren();
    }

    /** Números para responder y flechas para recorrer las opciones. @returns true si la tecla era suya */
    onKey(event: KeyboardEvent): boolean {
        if (!this.#duel || event.ctrlKey || event.metaKey || event.altKey) return false;
        const buttons = [...this.#options.querySelectorAll('button')];
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step) {
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = current === -1 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
            buttons[next]?.focus();
        } else if (/^[1-9]$/.test(event.key)) {
            if (!event.repeat) buttons[Number(event.key) - 1]?.click();
        } else return false;
        event.preventDefault();
        return true;
    }

    #draw(): void {
        const duel = this.#duel!;
        const { phase, index, round } = duel;
        const unlimited = DUEL_PACES[loadDuelTime()] === 0;
        this.#bar.style.setProperty('--left', String(duel.remaining));
        this.#bar.classList.toggle('is-short', duel.remaining < .35);
        this.#bar.classList.toggle('is-off', unlimited || phase !== 'asking');

        const now = `${phase}/${index}`;
        if (now === this.#drawn) return;
        this.#drawn = now;
        this.root.dataset.phase = phase;
        this.root.dataset.attacker = round.attacker;
        this.#rounds.textContent = t('Ronda {n} de {total}', { n: index + 1, total: this.#question.rounds.length });
        for (const side of ['left', 'right'] as const) void setSprite(this.#sprites[side], round.sprites[side]);

        const text = phase === 'intro' ? t('¡En guardia!') : phase === 'won' ? t('¡Duelo superado!')
            : phase === 'failed' ? (duel.picked === null ? t('¡Demasiado tarde!') : t('¡Esa no era!')) : null;
        this.#text.replaceChildren(...(text === null ? richText(round.text) : [text]));

        if (phase === 'asking') {
            this.#options.replaceChildren(...duel.options.map((option, at) => h('button', { type: 'button', class: 'duel__option', on: { click: () => this.#answer(at) } },
                h('kbd', { 'aria-hidden': 'true' }, String(at + 1)), h('span', {}, ...richText(option.text, true)))));
        } else if (phase === 'hit') {
            for (const [at, button] of [...this.#options.querySelectorAll('button')].entries()) {
                button.disabled = true;
                button.classList.toggle('is-picked', at === duel.picked);
            }
        } else if (phase === 'failed') {
            const again = h('button', { type: 'button', class: 'duel__option duel__again', on: { click: () => { duel.retry(); this.#draw(); } } }, t('Intentar de nuevo'));
            this.#options.replaceChildren(again);
            // Quien aún está pulsando una respuesta no debe reintentar sin querer.
            again.disabled = true;
            setTimeout(() => { again.disabled = false; again.focus({ preventScroll: true }); }, 400);
        } else this.#options.replaceChildren();
    }

    #answer(at: number): void {
        this.#duel?.answer(at);
        if (this.#duel) this.#draw();
    }
}
