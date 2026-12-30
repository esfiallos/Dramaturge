import './pause.css';
import { t } from '../../../core/i18n.ts';
import type { InterfaceData } from '../../../core/interface.ts';
import { h } from '../../dom.ts';
import { createMenu, type Menu } from '../../components/menu.ts';
import type { Screen } from '../../ScreenManager.ts';

export interface PauseActions {
    onResume(): void;
    onSave(): void;
    onLoad(): void;
    onInventory(): void;
    onCast(): void;
    onStory(): void;
    onBacklog(): void;
    onSettings(): void;
    onExit(): void;
    onPanel(id: string): void;
}

export class PauseScreen implements Screen {
    readonly name = 'pause';
    readonly root: HTMLElement;
    readonly #where = h('p', { class: 'pause__where' });
    readonly menu: Menu;

    constructor(ui: InterfaceData, actions: PauseActions) {
        this.menu = createMenu('pause', ui, {
            resume: actions.onResume, save: actions.onSave, load: actions.onLoad, inventory: actions.onInventory, cast: actions.onCast,
            story: actions.onStory, backlog: actions.onBacklog, settings: actions.onSettings, exit: actions.onExit,
        }, actions.onPanel);
        this.setHasStory(false);
        this.root = h('section', { class: 'stitched' },
            h('h1', { class: 'plaque' }, t('Pausa')),
            h('div', { class: 'pause__card frame' },
                this.#where, ...this.menu.buttons));
    }

    /** Sin momentos escritos no hay tapiz que enseñar. */
    setHasStory(hasStory: boolean): void {
        this.menu.button('story').hidden = !hasStory;
    }

    update(sceneName: string, playTime: string): void {
        this.#where.textContent = `${sceneName} — ${playTime}`;
    }
}
