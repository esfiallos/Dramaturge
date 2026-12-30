// Pantalla del acertijo: enunciado y piezas a la izquierda, respuesta a la derecha.
// Lo propio de cada tipo está en pieces.ts y answers.ts.

import './puzzle.css';
import { t } from '../../../core/i18n.ts';
import type { PointNames } from '../../../core/interface.ts';
import type { PuzzleSession } from '../../../modules/PuzzleSystem.ts';
import { type PuzzleAnswer, type PuzzleData, scoreWith } from '../../../modules/puzzle/types.ts';
import { iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { setSprite } from '../../hostSprite.ts';
import { coinsText, pointsText } from '../../../core/points.ts';
import type { Screen } from '../../ScreenManager.ts';
import { renderAnswer } from './answers.ts';
import { assetUrl, renderPieces } from './pieces.ts';

export class PuzzleScreen implements Screen {
    readonly name = 'puzzle';
    readonly root: HTMLElement;
    readonly #title  = h('h1', { class: 'puzzle__title' });
    readonly #meta   = h('p', { class: 'puzzle__meta', 'aria-live': 'polite' });
    readonly #text   = h('p', { class: 'puzzle__text' });
    readonly #host   = h('img', { class: 'puzzle__host', alt: '', hidden: true });
    readonly #pieces = h('div', { class: 'puzzle__pieces' });
    readonly #area   = h('div', { class: 'puzzle__area' });
    readonly #hints  = h('div', { class: 'puzzle__hints', role: 'region', 'aria-label': t('Pistas'), hidden: true });
    readonly #hintButton: HTMLButtonElement;
    readonly #giveUp: HTMLButtonElement;
    readonly #must   = h('p', { class: 'puzzle__must' }, t('Hay que resolverlo para seguir'));
    readonly #points: PointNames | undefined;
    readonly #coins: PointNames | undefined;
    readonly #zoom: HTMLButtonElement;
    readonly #submit: HTMLButtonElement;
    #answer: PuzzleAnswer = null;
    #resolve: ((answer: PuzzleAnswer) => void) | null = null;

    constructor(options: { onPause?: () => void; confirmGiveUp(): Promise<boolean>; points?: PointNames; coins?: PointNames }) {
        this.#points = options.points;
        this.#coins = options.coins;
        this.#submit = h('button', { class: 'ticket ticket--gold', type: 'submit' }, t('Comprobar'));
        this.#hintButton = h('button', { class: 'puzzle__link', type: 'button', 'aria-expanded': 'false', on: {
            click: () => this.#toggleHints(this.#hints.hidden),
        } });
        this.#giveUp = h('button', { class: 'puzzle__link', type: 'button', on: {
            click: async () => { if (await options.confirmGiveUp()) this.#finish(null); },
        } }, t('Dejarlo sin resolver'));
        this.#zoom = h('button', { class: 'puzzle__zoom', type: 'button', 'aria-label': t('Cerrar imagen'), hidden: true, on: {
            click: () => { this.#zoom.hidden = true; },
            keydown: (event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation(); // si no, abriría la pausa
                this.#zoom.hidden = true;
            },
        } });

        const form = h('form', { class: 'puzzle__answer', on: {
            submit: (event) => {
                event.preventDefault();
                if (this.#answer !== null) this.#finish(this.#answer);
            },
            // Enter desde un teclado, candado o imagen, que no son campos de texto.
            keydown: (event) => {
                if (event.key === 'Enter' && (event.target as HTMLElement).matches('div[tabindex]')) form.requestSubmit();
            },
        } }, this.#area, h('div', { class: 'puzzle__actions' }, this.#submit, h('div', {}, this.#hintButton, this.#giveUp, this.#must)));

        this.root = h('section', { class: 'slate' },
            h('header', { class: 'puzzle__header' }, this.#meta, this.#title,
                options.onPause ? iconButton('pause', t('Pausa'), options.onPause, 'puzzle__pause') : null),
            h('div', { class: 'puzzle__page frame' }, h('div', { class: 'puzzle__scroll', tabindex: '-1' }, this.#host, this.#text, this.#pieces), this.#hints),
            form, this.#zoom);
    }

    /** Muestra el acertijo y resuelve con la respuesta, o null si el jugador lo deja. */
    render(puzzle: PuzzleData, session: PuzzleSession): Promise<PuzzleAnswer> {
        if (!session.retry) this.#draw(puzzle, session);
        this.#paintHints(puzzle, session);
        this.#setAnswer(this.#answer);
        return new Promise((resolve) => { this.#resolve = resolve; });
    }

    focusAnswer(): void {
        this.#area.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
    }

    #draw(puzzle: PuzzleData, { inventory, items, mustSolve, flags, playSound, host }: PuzzleSession): void {
        const tools = { inventory, flags, playSound };
        this.#answer = null;
        this.#giveUp.hidden = mustSolve;
        this.#must.hidden = !mustSolve;
        this.root.dataset.answer = puzzle.answer.type;
        this.root.toggleAttribute('data-pieces', puzzle.pieces.length > 0);
        this.#title.textContent = puzzle.title || t('Acertijo');
        this.#text.textContent  = puzzle.text ?? '';
        void setSprite(this.#host, host.thinking);
        this.#zoom.hidden = true;
        this.#pieces.replaceChildren(...renderPieces(puzzle.pieces, (src, alt) => {
            this.#zoom.replaceChildren(h('img', { src: assetUrl(src), alt }));
            this.#zoom.hidden = false;
            this.#zoom.focus();
        }, tools));
        this.#area.replaceChildren(renderAnswer(puzzle.answer, { ...tools, items, set: (answer) => this.#setAnswer(answer) }));
        this.#area.scrollTop = this.#pieces.parentElement!.scrollTop = 0;
        this.#toggleHints(false);
    }

    #paintHints(puzzle: PuzzleData, session: PuzzleSession): void {
        const { hintsOpened: opened, fails, coins, onHint } = session;
        const hints = puzzle.hints ?? [];
        this.#meta.textContent = puzzle.score ? pointsText(scoreWith(puzzle, opened, fails), this.#points) : t('Acertijo');
        this.#hintButton.hidden = !hints.length;
        this.#hintButton.textContent = t('Pistas ({n} de {total})', { n: opened, total: hints.length });

        const loss = scoreWith(puzzle, opened, fails) - scoreWith(puzzle, opened + 1, fails);
        const price = puzzle.hintCoins ?? 0;
        const cost = [loss && pointsText(loss, this.#points), price && coinsText(price, this.#coins)].filter(Boolean).map((part) => `−${part}`).join(', ');
        const isShort = coins < price;
        const monedas = coinsText(coins, this.#coins);
        this.#hints.replaceChildren(
            h('ol', {}, ...hints.slice(0, opened).map((hint) => h('li', {}, hint))),
            price && opened < hints.length ? h('p', { class: 'puzzle__caption' }, isShort ? t('Tienes {monedas}: no te alcanza.', { monedas }) : t('Tienes {monedas}.', { monedas })) : '',
            opened < hints.length
                ? h('button', { type: 'button', class: 'ticket ticket--gold', disabled: isShort, on: { click: () => {
                    onHint();
                    this.#paintHints(puzzle, { ...session, hintsOpened: opened + 1, coins: coins - price });
                    this.#hints.querySelector<HTMLElement>('button:enabled')?.focus();
                } } }, cost ? t('Ver la pista {n} ({coste})', { n: opened + 1, coste: cost }) : t('Ver la pista {n}', { n: opened + 1 }))
                : h('p', { class: 'puzzle__caption' }, t('No hay más pistas.')),
            h('button', { type: 'button', class: 'puzzle__link', on: { click: () => this.#toggleHints(false) } }, t('Volver al acertijo')));
    }

    #toggleHints(open: boolean): void {
        const wasOpen = !this.#hints.hidden;
        this.#hints.hidden = !open;
        this.#hintButton.setAttribute('aria-expanded', String(open));
        if (open) this.#hints.querySelector<HTMLElement>('button:enabled')?.focus();
        // Al volver se sigue escribiendo donde se dejó.
        else if (wasOpen) this.focusAnswer();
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
