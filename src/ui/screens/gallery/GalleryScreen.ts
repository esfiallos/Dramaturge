import './gallery.css';
import type { CgEntry } from '../../../core/database/db.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import type { Screen } from '../../ScreenManager.ts';

/** Imagen de un CG: prueba webp y, si no existe, png. */
function cgImage(entry: CgEntry): HTMLImageElement {
    const image = h('img', { alt: entry.title, src: `${entry.path}.webp` });
    image.addEventListener('error', () => { image.src = `${entry.path}.png`; }, { once: true });
    return image;
}

export class GalleryScreen implements Screen {
    readonly name = 'gallery';
    readonly root: HTMLElement;
    readonly #grid = h('div', { class: 'gallery__grid' });
    readonly #figure = h('figure', {});
    readonly #viewer: HTMLElement;
    #entries: CgEntry[] = [];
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
        this.root = createSheet('Galería', this.#grid, actions.onBack).root;
        this.root.append(this.#viewer);
    }

    render(entries: CgEntry[]): void {
        this.closeViewer();
        this.#entries = entries;
        this.#grid.replaceChildren(...(entries.length === 0
            ? [h('p', { class: 'empty' }, 'Todavía no hay ilustraciones. Las irás descubriendo durante la historia.')]
            : entries.map((entry, index) => h('button', {
                class: 'gallery__thumb', type: 'button', on: { click: () => this.#show(index) },
            }, cgImage(entry), h('span', {}, entry.title)))));
    }

    /** @returns true si había una imagen ampliada y se cerró */
    closeViewer(): boolean {
        const wasOpen = !this.#viewer.hidden;
        this.#viewer.hidden = true;
        return wasOpen;
    }

    step(direction: -1 | 1): void {
        if (this.#viewer.hidden) return;
        this.#show((this.#index + direction + this.#entries.length) % this.#entries.length);
    }

    #show(index: number): void {
        this.#index = index;
        const entry = this.#entries[index];
        this.#figure.replaceChildren(cgImage(entry), h('figcaption', {}, entry.title));
        this.#viewer.hidden = false;
    }
}
