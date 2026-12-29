import './panel.css';
import type { PanelBlock, PanelData } from '../../../core/interface.ts';
import type { TitleCondition } from '../../../core/titles.ts';
import { richText } from '../../../modules/richText.ts';
import { createSheet, iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';

/** Un panel escrito por la novela: textos, imágenes y botones a otros paneles. */
export class PanelScreen implements Screen {
    readonly name = 'panel';
    readonly root: HTMLElement;
    readonly #heading: HTMLElement;
    readonly #body = h('div', { class: 'panel__body', tabindex: '0' });
    readonly #panels: PanelData[];
    /** Por dónde se ha pasado; el último es el que se ve. */
    #trail: PanelData[] = [];
    #isMet: (when?: TitleCondition) => boolean = () => true;

    constructor(panels: PanelData[], actions: { onBack(): void }) {
        this.#panels = panels;
        const sheet = createSheet('', this.#body, actions.onBack);
        this.root = sheet.root;
        this.#heading = sheet.heading;
    }

    /** @param isMet si ya se ha vivido lo que pide una condición */
    open(id: string, isMet: (when?: TitleCondition) => boolean): void {
        this.#isMet = isMet;
        this.#trail = this.#panels.filter((panel) => panel.id === id);
        this.#render();
    }

    /** Vuelve al panel anterior. @returns false si no se venía de otro */
    back(): boolean {
        if (this.#trail.length < 2) return false;
        this.#trail.pop();
        this.#render();
        return true;
    }

    #render(): void {
        const panel = this.#trail.at(-1);
        if (!panel) return;
        this.#heading.textContent = panel.title;
        this.#body.replaceChildren(...panel.blocks.filter(({ when }) => this.#isMet(when)).flatMap((block) => this.#block(block) ?? []));
        this.#body.scrollTop = 0;
    }

    #block(block: PanelBlock): HTMLElement | null {
        switch (block.type) {
            case 'heading': return h('h2', {}, ...richText(block.text));
            case 'text':    return h('p', {}, ...richText(block.text));
            case 'image':   return h('img', { src: `${import.meta.env.BASE_URL}assets/${block.image}`, alt: block.alt ?? '' });
            case 'link': {
                const target = this.#panels.find(({ id }) => id === block.panel);
                if (!target || !this.#isMet(target.when)) return null;
                return iconButton(target.icon ?? 'book', block.text || target.title, () => { this.#trail.push(target); this.#render(); });
            }
        }
    }
}
