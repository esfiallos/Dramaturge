import './story.css';
import { t } from '../../../core/i18n.ts';
import type { TapestryPiece } from '../../../core/story.ts';
import { iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import type { Screen } from '../../ScreenManager.ts';
import { emblemArt } from './emblems.ts';

/** El tapiz de la historia: se recorre de arriba abajo y cada momento se abre al pulsarlo. */
export class StoryScreen implements Screen {
    readonly name = 'story';
    readonly root: HTMLElement;
    readonly #count = h('p', { class: 'story__count' });
    readonly #cloth = h('div', { class: 'story__cloth' });
    readonly #scroller = h('div', { class: 'story__scroller', tabindex: '0', role: 'region', 'aria-label': t('Tapiz de la historia') }, this.#cloth);
    readonly #thread = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    readonly #whole: HTMLButtonElement;
    /** La imagen es un botón: al pulsarla se queda sola, sin texto ni controles. */
    readonly #picture = h('button', {
        class: 'story__picture', type: 'button', 'aria-label': t('Mostrar u ocultar el texto'), on: { click: () => this.#setBare(!this.#viewer.classList.contains('is-bare')) },
    });
    readonly #heading = h('h2');
    readonly #text = h('p');
    readonly #viewer: HTMLElement;
    readonly #tiles = new Map<string, HTMLElement>();
    #pieces: TapestryPiece[] = [];
    /** Los tejidos: son los que se pueden abrir. */
    #woven: TapestryPiece[] = [];
    #index = 0;
    #isWhole = false;

    constructor(actions: { onBack(): void }) {
        const control = (name: 'prev' | 'next' | 'close', label: string, run: () => void) => h('button', {
            class: `story__${name}`, type: 'button', title: label, 'aria-label': label, html: icon(name), on: { click: run },
        });
        this.#viewer = h('div', { class: 'story__viewer', role: 'dialog', 'aria-label': t('Momento de la historia'), hidden: true },
            this.#picture,
            h('div', { class: 'story__words' }, this.#heading, this.#text),
            control('prev', t('Momento anterior'), () => this.step(-1)),
            control('next', t('Momento siguiente'), () => this.step(1)),
            control('close', t('Cerrar momento'), () => this.closeViewer()));
        this.#whole = iconButton('expand', t('Ver entero'), () => this.#setWhole(!this.#isWhole));
        this.#thread.setAttribute('class', 'story__thread');
        this.#thread.setAttribute('aria-hidden', 'true');
        // El paño es la pantalla entera: sin marco ni nada alrededor.
        this.root = h('section', {},
            h('header', { class: 'story__bar' }, iconButton('back', t('Volver'), actions.onBack),
                h('div', { class: 'story__name' }, h('h1', {}, t('Historia')), this.#count), this.#whole),
            this.#scroller, this.#viewer);
        new ResizeObserver(() => this.#drawThread()).observe(this.#cloth);
    }

    /** `focus`: momento que debe quedar a la vista; si no, el primero que se acabe de tejer. */
    render(pieces: TapestryPiece[], focus?: string): void {
        this.#viewer.hidden = true;
        this.#pieces = pieces;
        this.#woven = pieces.filter(({ woven }) => woven);
        this.#count.textContent = t('{n} de {total} momentos', { n: this.#woven.length, total: pieces.length });
        this.#tiles.clear();
        let order = 0;
        for (const piece of pieces) {
            const tile = piece.woven ? this.#tile(piece) : h('div', { class: 'story__blank', role: 'img', 'aria-label': t('Momento por vivir') });
            tile.classList.add('story__piece', `is-${piece.size}`, ...(piece.place ? [`at-${piece.place}`] : []));
            if (piece.fresh) {
                tile.classList.add('is-fresh');
                tile.style.setProperty('--turn', String(order++));
            }
            if (piece.id === focus) tile.classList.add('is-focus');
            this.#tiles.set(piece.id, tile);
        }
        this.#cloth.classList.toggle('is-unfinished', this.#woven.length < pieces.length);
        this.#cloth.replaceChildren(this.#thread, ...this.#tiles.values());
        this.#setWhole(false);
        this.#drawThread();
        const first = focus ?? pieces.find(({ fresh }) => fresh)?.id;
        const tile = first === undefined ? undefined : this.#tiles.get(first);
        this.#scroller.scrollTop = tile ? tile.offsetTop + tile.offsetHeight / 2 - this.#scroller.clientHeight / 2 : 0;
    }

    #tile(piece: TapestryPiece): HTMLElement {
        return h('button', { type: 'button', on: { click: () => this.#open(piece) } },
            h('span', { class: 'story__image' }, this.#art(piece)), h('span', { class: 'story__title' }, piece.title));
    }

    #art({ image, emblem }: TapestryPiece): HTMLElement {
        const drawn = () => h('span', { class: 'story__emblem', html: emblemArt(emblem) });
        if (!image) return drawn();
        const picture = h('img', { src: `${import.meta.env.BASE_URL}assets/${image}`, alt: '' });
        picture.addEventListener('error', () => picture.replaceWith(drawn()));
        return picture;
    }

    /** El hilo que une los momentos: dorado hasta donde se ha vivido, sin teñir después. */
    #drawThread(): void {
        const { offsetWidth: width, offsetHeight: height } = this.#cloth;
        if (!width || !height) return;
        const centers = this.#pieces.map(({ id }) => {
            const tile = this.#tiles.get(id)!;
            return { x: tile.offsetLeft + tile.offsetWidth / 2, y: tile.offsetTop + tile.offsetHeight / 2 };
        });
        const between = (woven: boolean) => centers.slice(1).map((to, i) => {
            const from = centers[i];
            if ((this.#pieces[i].woven && this.#pieces[i + 1].woven) !== woven) return '';
            const middle = (from.y + to.y) / 2;
            return `M${from.x} ${from.y}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
        }).join('');
        this.#thread.setAttribute('viewBox', `0 0 ${width} ${height}`);
        this.#thread.innerHTML = `<path d="${between(false)}"/><path class="is-woven" d="${between(true)}"/>`;
    }

    #setWhole(whole: boolean): void {
        this.#isWhole = whole;
        this.#cloth.style.zoom = '1';
        this.#cloth.style.width = '';
        // Con su ancho fijo encoge entero; si no, se volvería a estirar hasta llenar la pantalla.
        if (whole) this.#cloth.style.width = `${this.#cloth.offsetWidth}px`;
        if (whole) this.#cloth.style.zoom = String(Math.min(1, Math.max(0.2, this.#scroller.clientHeight / this.#cloth.offsetHeight)));
        this.#whole.setAttribute('aria-pressed', String(whole));
        this.#whole.lastElementChild!.textContent = whole ? t('Ver de cerca') : t('Ver entero');
    }

    // ── Momento abierto ────────────────────────────────────────────────────

    #open(piece: TapestryPiece): void {
        this.#show(this.#woven.indexOf(piece));
        this.#aim();
        this.#viewer.classList.remove('is-closing');
        this.#setBare(false);
        this.#viewer.hidden = false;
        this.#viewer.querySelector<HTMLElement>('.story__close')!.focus();
    }

    #setBare(bare: boolean): void {
        this.#viewer.classList.toggle('is-bare', bare);
        this.#picture.setAttribute('aria-pressed', String(bare));
    }

    #show(index: number): void {
        this.#index = index;
        const piece = this.#woven[index];
        this.#picture.replaceChildren(this.#art(piece));
        this.#heading.textContent = piece.title;
        this.#text.textContent = piece.text;
        this.#text.hidden = !piece.text;
    }

    /** Centra el iris en el momento abierto. */
    #aim(): void {
        const tile = this.#tiles.get(this.#woven[this.#index].id)!.getBoundingClientRect();
        const screen = this.root.getBoundingClientRect();
        this.#viewer.style.setProperty('--x', `${tile.left + tile.width / 2 - screen.left}px`);
        this.#viewer.style.setProperty('--y', `${tile.top + tile.height / 2 - screen.top}px`);
    }

    step(direction: -1 | 1): void {
        if (this.#viewer.hidden) return;
        this.#show((this.#index + direction + this.#woven.length) % this.#woven.length);
    }

    /** El iris se cierra sobre el momento. @returns true si había uno abierto */
    closeViewer(): boolean {
        if (this.#viewer.hidden) return false;
        if (this.#viewer.classList.contains('is-closing')) return true;
        const tile = this.#tiles.get(this.#woven[this.#index].id)!;
        tile.scrollIntoView({ block: 'nearest' });
        this.#aim();
        this.#viewer.classList.add('is-closing');
        const done = () => {
            if (!this.#viewer.classList.contains('is-closing')) return;
            this.#viewer.hidden = true;
            this.#viewer.classList.remove('is-closing');
            tile.focus({ preventScroll: true });
        };
        // Sin animaciones (movimiento reducido) no hay nada que esperar.
        void Promise.allSettled(this.#viewer.getAnimations().map(({ finished }) => finished)).then(done);
        return true;
    }
}
