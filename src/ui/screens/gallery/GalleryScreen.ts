import './gallery.css';
import type { GalleryItem } from '../../../core/gallery.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import type { Screen } from '../../ScreenManager.ts';

/** Prueba cada dirección hasta dar con la imagen. */
function cgImage({ title, sources }: GalleryItem): HTMLImageElement {
    const [first, ...rest] = sources;
    const image = h('img', { alt: title, src: first });
    image.addEventListener('error', () => {
        const next = rest.shift();
        if (next) image.src = next;
    });
    return image;
}

export class GalleryScreen implements Screen {
    readonly name = 'gallery';
    readonly root: HTMLElement;
    readonly #count = h('p', { class: 'gallery__count' });
    readonly #grid = h('div', { class: 'gallery__grid' });
    readonly #figure = h('figure', {});
    readonly #viewer: HTMLElement;
    /** Solo las conseguidas: son las que se pueden ampliar. */
    #owned: GalleryItem[] = [];
    #index = 0;

    constructor(actions: { onBack(): void }) {
        const control = (name: 'prev' | 'next' | 'close', label: string, run: () => void) => h('button', {
            class: `gallery__${name}`, type: 'button', title: label, 'aria-label': label, html: icon(name), on: { click: run },
        });
        this.#viewer = h('div', { class: 'gallery__viewer', hidden: true },
            this.#figure,
            control('prev', 'Imagen anterior', () => this.step(-1)),
            control('next', 'Imagen siguiente', () => this.step(1)),
            control('close', 'Cerrar imagen', () => this.closeViewer()));
        this.root = createSheet('Galería', h('div', { class: 'gallery__page' }, this.#count, this.#grid), actions.onBack).root;
        this.root.append(this.#viewer);
    }

    render(items: GalleryItem[]): void {
        this.closeViewer();
        this.#owned = items.filter(({ unlocked }) => unlocked);
        this.#count.textContent = items.length ? `${this.#owned.length} de ${items.length}` : '';
        this.#grid.replaceChildren(...(items.length === 0
            ? [h('p', { class: 'empty' }, 'Todavía no hay ilustraciones. Las irás descubriendo durante la historia.')]
            : items.map((item) => (item.unlocked ? this.#thumb(item) : this.#gap(item)))));
    }

    #thumb(item: GalleryItem): HTMLElement {
        return h('button', {
            class: 'gallery__thumb', type: 'button', on: { click: () => this.#show(this.#owned.indexOf(item)) },
        }, cgImage(item), h('span', {}, item.title));
    }

    /** Lo que falta se ve como un hueco: el título no se adelanta. */
    #gap({ hint }: GalleryItem): HTMLElement {
        return h('div', { class: 'gallery__gap' }, h('span', { class: 'gallery__mark', 'aria-hidden': 'true' }, '?'), h('span', {}, hint || 'Por descubrir'));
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
        this.#figure.replaceChildren(cgImage(item), h('figcaption', {}, item.title));
        this.#viewer.hidden = false;
    }
}
