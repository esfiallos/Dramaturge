// Duelo rápido sobre la escena: dos personajes frente a frente y poco tiempo para responder. Lo usan el juego y la vista previa de /dev.
//
// Cómo ha salido cada ronda no se escribe: lo cuentan los gestos, los golpes y quién
// gana terreno. Solo el recuento final lo dice con palabras.

import './duel.css';
import { t } from '../../../core/i18n.ts';
import { Duel, TALLY_STEP_MS, type DuelQuestion } from '../../../modules/Duel.ts';
import { richText } from '../../../modules/richText.ts';
import { TEXT_SPEEDS, Typewriter } from '../../../modules/Typewriter.ts';
import { h } from '../../dom.ts';
import { preloadSprites, setSprite } from '../../hostSprite.ts';
import { DUEL_PACES, loadDuelTime, loadTextSpeed } from '../../preferences.ts';

/** Al volver a la pestaña no se descuenta lo que estuvo sin verse. */
const MAX_STEP_MS = 100;
const SIDES = ['left', 'right'] as const;

export class DuelPanel {
    readonly #sprites = { left: h('img', { alt: '', hidden: true }), right: h('img', { alt: '', hidden: true }) };
    readonly #names = { left: h('p', { class: 'plaque duel__name duel__name--left' }), right: h('p', { class: 'plaque duel__name duel__name--right' }) };

    readonly #banner = h('p', { class: 'duel__banner', 'aria-live': 'polite' });

    readonly #rounds = h('p', { class: 'duel__rounds' });
    readonly #text = h('p', { class: 'duel__text', 'aria-live': 'assertive' });
    readonly #bar = h('div', { class: 'duel__time', 'aria-hidden': 'true' }, h('span'));
    readonly #options = h('div', { class: 'duel__options' });

    readonly #speaker = h('p', { class: 'plaque duel__speaker' });
    readonly #speech = h('p', { class: 'duel__speech' });
    readonly #typewriter = new Typewriter(this.#speech);

    readonly #pips = h('ol', { class: 'duel__pips' });
    readonly #score = h('p', { class: 'duel__score', 'aria-live': 'polite' });
    readonly #verdict = h('p', { class: 'duel__verdict', 'aria-live': 'assertive' });
    readonly #need = h('p', { class: 'duel__need' });
    readonly #again = h('button', { type: 'button', class: 'duel__option duel__again', on: { click: () => { this.#duel?.retry(); this.#draw(); } } }, t('Intentar de nuevo'));

    readonly root = h('div', { class: 'duel', role: 'group', 'aria-label': t('Duelo'), hidden: true, on: { click: () => this.#advance() } },
        h('div', { class: 'duel__stage' },
            ...SIDES.map((side) => h('div', { class: `duel__side duel__side--${side}` }, this.#sprites[side])),
            h('div', { class: 'duel__slash', 'aria-hidden': 'true' })),
        h('div', { class: 'duel__streak', 'aria-hidden': 'true' }),
        this.#names.left, this.#names.right, this.#banner,
        h('div', { class: 'duel__box' }, this.#rounds, this.#text, this.#bar, this.#options),
        h('div', { class: 'duel__talk frame' }, this.#speaker, this.#speech, h('span', { class: 'duel__next', 'aria-hidden': 'true' }, '▼')),
        h('div', { class: 'duel__result' }, this.#pips, this.#score, this.#verdict, this.#need, this.#again));

    #duel: Duel | null = null;
    #question!: DuelQuestion;
    #frame = 0;
    #drawn: unknown[] = [];

    get active(): boolean {
        return this.#duel !== null;
    }

    /** Se resuelve al ganar. */
    play(question: DuelQuestion): Promise<void> {
        this.cancel();
        const duel = this.#duel = new Duel(question.rounds, question.before);
        this.#question = question;
        const { sprites, reactions, rounds, before = [] } = question;
        const lines = [...before, ...rounds.flatMap(({ hit = [], miss = [], after = [] }) => [...hit, ...miss, ...after])];
        preloadSprites([
            ...SIDES.flatMap((side) => [sprites[side], reactions[side].ok, reactions[side].fail, ...rounds.map((round) => round.sprites[side])]),
            ...lines.map(({ look }) => look?.sprite ?? null),
        ]);
        for (const side of SIDES) {
            this.#names[side].textContent = question[side];
            this.#look(side, sprites[side]);
        }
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
        this.#typewriter.clear();
        this.#duel = null;
        this.#drawn = [];
        this.root.hidden = true;
        this.#options.replaceChildren();
    }

    /** Números para responder, flechas para recorrer las opciones y Enter o espacio para seguir leyendo. @returns true si la tecla era suya */
    onKey(event: KeyboardEvent): boolean {
        if (!this.#duel || event.ctrlKey || event.metaKey || event.altKey) return false;
        if (this.#duel.phase === 'talk') {
            if (!['Enter', ' ', 'ArrowRight'].includes(event.key) || (event.target as Element | null)?.closest?.('button')) return false;
            if (!event.repeat) this.#advance();
            event.preventDefault();
            return true;
        }
        const buttons = this.#duel.phase === 'lost' ? [this.#again] : [...this.#options.querySelectorAll('button')];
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

    /** Completa la línea o pasa a la siguiente. */
    #advance(): void {
        if (this.#duel?.phase !== 'talk') return;
        if (this.#typewriter.isTyping) return this.#typewriter.finish();
        this.#duel.nextLine();
        this.#draw();
    }

    #look(side: 'left' | 'right', sprite: string | null): void {
        void setSprite(this.#sprites[side], sprite);
    }

    #draw(): void {
        const duel = this.#duel!;
        const { phase, index, round, line } = duel;
        const unlimited = DUEL_PACES[loadDuelTime()] === 0;
        this.#bar.style.setProperty('--left', String(duel.remaining));
        this.#bar.classList.toggle('is-short', duel.remaining < .35);
        this.#bar.classList.toggle('is-off', unlimited || (phase !== 'asking' && phase !== 'answered'));

        const now = [phase, index, line];
        if (now.every((value, at) => value === this.#drawn[at])) return;
        this.#drawn = now;
        this.root.dataset.phase = phase;
        this.root.dataset.attacker = round.attacker;

        switch (phase) {
            case 'talk': {
                this.#speaker.textContent = line!.speaker ?? '';
                this.root.dataset.speaker = line!.look?.side ?? '';
                if (line!.look) this.#look(line!.look.side, line!.look.sprite);
                line!.onShow?.();
                this.#speech.classList.toggle('is-narration', line!.speaker === null);
                this.#typewriter.charMs = TEXT_SPEEDS[loadTextSpeed()];
                this.root.classList.add('is-typing');
                this.#typewriter.type(line!.text, () => this.root.classList.remove('is-typing'));
                return;
            }
            case 'announce': {
                delete this.root.dataset.outcome;
                const { sprites, rounds } = this.#question;
                for (const side of SIDES) this.#look(side, sprites[side]);
                this.#banner.textContent = rounds.length > 1 && index === rounds.length - 1 ? t('Última ronda') : t('Ronda {n}', { n: index + 1 });
                this.#rounds.textContent = t('Ronda {n} de {total}', { n: index + 1, total: rounds.length });
                return;
            }
            case 'reading':
                this.#text.replaceChildren(...richText(round.text));
                this.#options.replaceChildren();
                for (const side of SIDES) this.#look(side, round.sprites[side]);
                return;
            case 'asking':
                this.#options.replaceChildren(...duel.options.map((option, at) => h('button', { type: 'button', class: 'duel__option', on: { click: () => this.#answer(at) } },
                    h('kbd', { 'aria-hidden': 'true' }, String(at + 1)), h('span', {}, ...richText(option.text, true)))));
                return;
            case 'answered':
                for (const [at, button] of [...this.#options.querySelectorAll('button')].entries()) {
                    button.disabled = true;
                    button.classList.toggle('is-picked', at === duel.picked);
                }
                return;
            case 'react': {
                const isHit = duel.results.at(-1)!;
                this.root.dataset.outcome = isHit ? 'hit' : 'miss';
                const { reactions } = this.#question;
                const looks = { left: isHit ? reactions.left.ok : reactions.left.fail, right: isHit ? reactions.right.fail : reactions.right.ok };
                for (const side of SIDES) if (looks[side]) this.#look(side, looks[side]);
                return;
            }
            case 'tally':
                delete this.root.dataset.outcome;
                this.#pips.replaceChildren(...duel.results.map((isHit, at) => h('li', {
                    class: isHit ? 'is-hit' : 'is-miss', style: `animation-delay:${600 + at * TALLY_STEP_MS}ms`,
                    'aria-label': `${t('Ronda {n}', { n: at + 1 })}: ${isHit ? t('ganada') : t('perdida')}`,
                }, isHit ? '✓' : '✕')));
                this.#score.textContent = t('Rondas ganadas: {n} de {total}', { n: duel.wins, total: duel.results.length });
                this.#score.style.animationDelay = `${600 + duel.results.length * TALLY_STEP_MS}ms`;
                this.#verdict.textContent = '';
                this.#need.textContent = '';
                return;
            case 'won':
                this.#verdict.textContent = t('¡Duelo ganado!');
                this.#endLooks(true);
                return;
            case 'lost':
                this.#verdict.textContent = t('Duelo perdido');
                this.#need.textContent = t('Hay que ganar al menos {n} de {total}.', { n: duel.needed, total: duel.results.length });
                this.#endLooks(false);
                // Quien aún está pulsando no debe reintentar sin querer.
                this.#again.disabled = true;
                setTimeout(() => { this.#again.disabled = false; this.#again.focus({ preventScroll: true }); }, 600);
        }
    }

    #endLooks(isWon: boolean): void {
        const { left, right } = this.#question.reactions;
        const looks = { left: isWon ? left.ok : left.fail, right: isWon ? right.fail : right.ok };
        for (const side of SIDES) if (looks[side]) this.#look(side, looks[side]);
    }

    #answer(at: number): void {
        this.#duel?.answer(at);
        if (this.#duel) this.#draw();
    }
}
