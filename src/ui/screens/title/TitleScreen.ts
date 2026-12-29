import './title.css';
import { t } from '../../../core/i18n.ts';
import type { InterfaceData } from '../../../core/interface.ts';
import type { TitleVersion } from '../../../core/titles.ts';
import type { Novel } from '../../../novel.ts';
import { createMenu, type Menu } from '../../components/menu.ts';
import { h } from '../../dom.ts';
import { setSprite } from '../../hostSprite.ts';
import type { Screen } from '../../ScreenManager.ts';
import logo from '../../styles/art/logo.svg?raw';
import { ROOM } from './room.ts';

export interface TitleActions {
    onContinue(): void;
    onNewGame(): void;
    onLoad(): void;
    onStory(): void;
    onGallery(): void;
    onSettings(): void;
    onPanel(id: string): void;
}

export class TitleScreen implements Screen {
    readonly name = 'title';
    readonly root: HTMLElement;
    readonly #novel: Novel;
    readonly #heading = h('h1');
    readonly #subtitle = h('p');
    readonly #image = h('img', { class: 'title__image', alt: '', hidden: true });
    readonly #sprite = h('img', { class: 'title__sprite', alt: '', hidden: true });
    readonly menu: Menu;

    constructor(novel: Novel, engineVersion: string, ui: InterfaceData, actions: TitleActions) {
        this.#novel = novel;
        this.menu = createMenu('title', ui, {
            continue: actions.onContinue, new: actions.onNewGame, load: actions.onLoad,
            story: actions.onStory, gallery: actions.onGallery, settings: actions.onSettings,
        }, actions.onPanel);
        this.setHasStory(false);

        // El emblema cuelga de la pared como un cuadro.
        const emblem = novel.emblem
            ? h('div', { class: 'title__emblem' }, h('img', { src: import.meta.env.BASE_URL + novel.emblem.replace(/^\//, ''), alt: '' }))
            : h('div', { class: 'title__emblem', html: logo, 'aria-hidden': 'true' });

        this.root = h('section', {},
            h('div', { class: 'title__art', html: ROOM }),
            this.#image, this.#sprite,
            h('div', { class: 'title__wall' },
                emblem,
                h('header', { class: 'title__name' }, this.#heading, this.#subtitle),
                h('nav', { class: 'title__menu', 'aria-label': t('Menú principal') }, ...this.menu.buttons)),
            h('footer', { class: 'title__engine' },
                h('span', { html: logo, 'aria-hidden': 'true' }), t('Hecho con {motor}', { motor: `Dramaturge ${engineVersion}` }),
                import.meta.env.DEV ? h('a', { href: '/dev/editor.html' }, 'Herramientas') : null));
        this.#image.addEventListener('error', () => this.#setImage(null));
        this.setHasSaves(false);
        this.setVersion(null);
    }

    /** Viste la portada. `spritePath`: la pose ya resuelta, o null si no lleva personaje. */
    setVersion(version: TitleVersion | null, spritePath: string | null = null): void {
        this.#heading.textContent = version?.title ?? t(this.#novel.title);
        this.#subtitle.textContent = version?.subtitle ?? t(this.#novel.subtitle);
        this.#setImage(version?.image ?? null);
        void setSprite(this.#sprite, spritePath);
    }

    /** Sin imagen, o si no carga, se ve el dibujo del motor. */
    #setImage(path: string | null): void {
        this.#image.hidden = !path;
        this.root.classList.toggle('has-image', Boolean(path));
        if (path) this.#image.src = `${import.meta.env.BASE_URL}assets/${path}`;
        else this.#image.removeAttribute('src');
    }

    /** Sin momentos escritos no hay tapiz que enseñar. */
    setHasStory(hasStory: boolean): void {
        this.menu.button('story').hidden = !hasStory;
    }

    setHasSaves(hasSaves: boolean): void {
        this.menu.button('continue').hidden = !hasSaves;
        this.menu.button('load').disabled = !hasSaves;
        this.menu.button('new').classList.toggle('btn--primary', !hasSaves);
    }
}
