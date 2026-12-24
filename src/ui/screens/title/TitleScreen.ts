import './title.css';
import type { Novel } from '../../../novel.ts';
import { iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';
import logo from '../../styles/art/logo.svg?raw';
import { ROOM } from './room.ts';

export interface TitleActions {
    onContinue(): void;
    onNewGame(): void;
    onLoad(): void;
    onGallery(): void;
    onSettings(): void;
}

export class TitleScreen implements Screen {
    readonly name = 'title';
    readonly root: HTMLElement;
    readonly #continue: HTMLButtonElement;
    readonly #newGame: HTMLButtonElement;
    readonly #load: HTMLButtonElement;

    constructor(novel: Novel, engineVersion: string, actions: TitleActions) {
        this.#continue = iconButton('play', 'Continuar', actions.onContinue, 'btn btn--primary');
        this.#newGame  = iconButton('plus', 'Nueva partida', actions.onNewGame);
        this.#load     = iconButton('folder', 'Cargar partida', actions.onLoad);

        // El emblema cuelga de la pared como un cuadro.
        const emblem = novel.emblem
            ? h('div', { class: 'title__emblem' }, h('img', { src: import.meta.env.BASE_URL + novel.emblem.replace(/^\//, ''), alt: '' }))
            : h('div', { class: 'title__emblem', html: logo, 'aria-hidden': 'true' });

        this.root = h('section', {},
            h('div', { class: 'title__art', html: ROOM }),
            h('div', { class: 'title__wall' },
                emblem,
                h('header', { class: 'title__name' }, h('h1', {}, novel.title), h('p', {}, novel.subtitle)),
                h('nav', { class: 'title__menu', 'aria-label': 'Menú principal' },
                    this.#continue, this.#newGame, this.#load,
                    iconButton('image', 'Galería', actions.onGallery),
                    iconButton('gear', 'Ajustes', actions.onSettings))),
            h('footer', { class: 'title__engine' },
                h('span', { html: logo, 'aria-hidden': 'true' }), `Hecho con Dramaturge ${engineVersion}`,
                import.meta.env.DEV ? h('a', { href: '/dev/editor.html' }, 'Herramientas') : null));
        this.setHasSaves(false);
    }

    setHasSaves(hasSaves: boolean): void {
        this.#continue.hidden = !hasSaves;
        this.#load.disabled = !hasSaves;
        this.#newGame.classList.toggle('btn--primary', !hasSaves);
    }
}
