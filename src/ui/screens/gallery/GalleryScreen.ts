import './gallery.css';
import { t } from '../../../core/i18n.ts';
import type { GalleryItem } from '../../../core/gallery.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import type { Screen } from '../../ScreenManager.ts';

/** Prueba cada dirección hasta dar con la imagen. */
function picture({ title, sources }: GalleryItem): HTMLElement {
    const [first, ...rest] = sources;
    // Un final puede no tener imagen.
    if (!first) return h('span', { class: 'gallery__plain', 'aria-hidden': 'true', html: icon('book') });
    const image = h('img', { alt: title, src: first });
    image.addEventListener('error', () => {
        const next = rest.shift();
        if (next) image.src = next;
    });
    return image;
}

type Group = 'images' | 'endings';
const EMPTY: GalleryItem[] = [];

export class GalleryScreen implements Screen {
    readonly name = 'gallery';
    readonly root: HTMLElement;
    readonly #count = h('p', { class: 'gallery__count' });
    readonly #bar = h('progress', { class: 'gallery__bar', 'aria-hidden': 'true' });
    readonly #grid = h('div', { class: 'gallery__grid' });
    readonly #tabs: Record<Group, HTMLButtonElement> = { images: this.#tab('images', t('Ilustraciones')), endings: this.#tab('endings', t('Finales')) };
    readonly #tabBar = h('div', { class: 'gallery__tabs', role: 'group', 'aria-label': t('Qué ver') }, this.#tabs.images, this.#tabs.endings);
    #items: Record<Group, GalleryItem[]> = { images: EMPTY, endings: EMPTY };
    #group: Group = 'images';
    /** La imagen es un botón: al pulsarla se queda sola, sin texto ni controles. */
    readonly #picture = h('button', {
        class: 'gallery__picture', type: 'button', 'aria-label': t('Mostrar u ocultar el texto'), on: { click: () => this.#setBare(!this.#isBare) },
    });
    readonly #words = h('div', { class: 'gallery__words' });
    readonly #viewer: HTMLElement;
    /** Solo las conseguidas: son las que se pueden ampliar. */
    #owned: GalleryItem[] = [];
    #index = 0;
    #isBare = false;

    constructor(actions: { onBack(): void }) {
        const control = (name: 'prev' | 'next' | 'close' | 'hide', label: string, run: () => void) => h('button', {
            class: `gallery__${name}`, type: 'button', title: label, 'aria-label': label, html: icon(name === 'hide' ? 'image' : name), on: { click: run },
        });
        this.#viewer = h('div', { class: 'gallery__viewer', hidden: true },
            this.#picture, this.#words,
            control('prev', t('Imagen anterior'), () => this.step(-1)),
            control('next', t('Imagen siguiente'), () => this.step(1)),
            control('hide', t('Ocultar el texto'), () => { this.#setBare(true); this.#picture.focus(); }),
            control('close', t('Cerrar imagen'), () => this.closeViewer()));
        this.root = createSheet(t('Galería'), h('div', { class: 'gallery__page' }, h('div', { class: 'gallery__head' }, this.#tabBar, this.#bar, this.#count), this.#grid), actions.onBack).root;
        this.root.append(this.#viewer);
    }

    render(images: GalleryItem[], endings: GalleryItem[]): void {
        this.closeViewer();
        this.#items = { images, endings };
        this.#tabBar.hidden = !endings.length;
        this.#open(endings.length ? this.#group : 'images');
    }

    #tab(group: Group, label: string): HTMLButtonElement {
        return h('button', { type: 'button', class: 'gallery__tab', on: { click: () => this.#open(group) } }, label);
    }

    #open(group: Group): void {
        this.#group = group;
        for (const [name, tab] of Object.entries(this.#tabs)) tab.setAttribute('aria-pressed', String(name === group));
        const items = this.#items[group];
        this.#owned = items.filter(({ unlocked }) => unlocked);
        this.#count.textContent = items.length ? t('{n} de {total}', { n: this.#owned.length, total: items.length }) : '';
        this.#bar.hidden = !items.length;
        this.#bar.max = Math.max(items.length, 1);
        this.#bar.value = this.#owned.length;
        this.#grid.scrollTop = 0;
        this.#grid.replaceChildren(...(items.length === 0
            ? [h('p', { class: 'empty' }, t('Todavía no hay ilustraciones. Las irás descubriendo durante la historia.'))]
            : items.map((item) => (item.unlocked ? this.#thumb(item) : this.#gap(item)))));
    }

    #thumb(item: GalleryItem): HTMLElement {
        return h('button', {
            class: 'gallery__thumb', type: 'button', on: { click: () => this.#show(this.#owned.indexOf(item)) },
        }, picture(item), h('span', {}, item.title));
    }

    /** Lo que falta es una caja cerrada: se cuentan, pero el título no se adelanta. */
    #gap({ hint }: GalleryItem): HTMLElement {
        const isEnding = this.#group === 'endings';
        return h('div', { class: 'gallery__gap', role: 'group', 'aria-label': isEnding ? t('Final sin descubrir') : t('Ilustración sin descubrir') },
            isEnding ? h('span', { class: 'gallery__plain', 'aria-hidden': 'true' }, '?') : h('span', { class: 'gallery__box', 'aria-hidden': 'true', html: icon('lock') }), h('span', {}, hint || t('Por descubrir')));
    }

    /** @returns true si había una imagen ampliada y se cerró */
    closeViewer(): boolean {
        const wasOpen = !this.#viewer.hidden;
        this.#viewer.hidden = true;
        return wasOpen;
    }

    step(direction: -1 | 1): void {
        if (this.#viewer.hidden) return;
        this.#show((this.#index + direction + this.#owned.length) % this.#owned.length);
    }

    #show(index: number): void {
        this.#index = index;
        const item = this.#owned[index];
        this.#picture.replaceChildren(picture(item));
        this.#words.replaceChildren(h('h2', {}, item.title),
            ...(item.text ? [h('p', {}, item.text)] : []), ...(item.note ? [h('p', { class: 'gallery__note' }, item.note)] : []));
        if (!this.#viewer.hidden) return;
        this.#setBare(false);
        this.#viewer.hidden = false;
        this.#viewer.querySelector<HTMLElement>('.gallery__close')!.focus();
    }

    #setBare(bare: boolean): void {
        this.#isBare = bare;
        this.#viewer.classList.toggle('is-bare', bare);
        this.#picture.setAttribute('aria-pressed', String(bare));
    }
}
