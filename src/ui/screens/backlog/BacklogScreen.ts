import './backlog.css';
import type { BacklogEntry } from '../../../core/EngineHooks.ts';
import { richText } from '../../../modules/richText.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';

export class BacklogScreen implements Screen {
    readonly name = 'backlog';
    readonly root: HTMLElement;
    readonly #list = h('div', { class: 'backlog__list', tabindex: 0, 'aria-label': 'Diálogos anteriores' });

    constructor(actions: { onBack(): void }) {
        this.root = createSheet('Historial', this.#list, actions.onBack).root;
    }

    render(entries: BacklogEntry[]): void {
        this.#list.replaceChildren(...(entries.length === 0
            ? [h('p', { class: 'empty' }, 'Aquí aparecerá todo lo que vayas leyendo.')]
            : entries.map(({ speaker, text, chosen }) => chosen
                ? h('p', { class: 'backlog__choice' }, h('small', {}, 'Elegiste'), h('span', {}, ...richText(text)))
                : speaker === null ? h('p', { class: 'backlog__narration' }, ...richText(text))
                : h('p', { class: 'backlog__line' }, h('strong', {}, speaker), h('span', {}, ...richText(text))))));
    }

    /** Llamar cuando la pantalla ya es visible: antes no tiene altura. */
    scrollToEnd(): void {
        this.#list.scrollTop = this.#list.scrollHeight;
    }
}
