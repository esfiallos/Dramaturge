// Fichas de los personajes ya presentados, con los datos descubiertos en esta partida.

import './cast.css';
import { t } from '../../../core/i18n.ts';
import type { CharacterData } from '../../../core/models/Character.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { setSprite } from '../../hostSprite.ts';
import type { Screen } from '../../ScreenManager.ts';

const UNKNOWN = '???';

export class CastScreen implements Screen {
    readonly name = 'cast';
    readonly root: HTMLElement;
    readonly #body = h('div', { class: 'cast__body' });
    /** El que se estaba leyendo: al volver a abrir, sigue ahí. */
    #selected = '';

    constructor(actions: { onBack(): void }) {
        this.root = createSheet(t('Personajes'), this.#body, actions.onBack).root;
    }

    /** @param revealed datos descubiertos, como `valeria.secreto` */
    render(characters: CharacterData[], revealed: readonly string[]): void {
        if (!characters.length) {
            this.#body.replaceChildren(h('p', { class: 'empty' }, t('Todavía no conoces a nadie. Las fichas aparecerán cuando la historia presente a sus personajes.')));
            return;
        }
        const file = h('article', { class: 'cast__file', tabindex: '0', 'aria-label': t('Ficha') });
        const tabs = characters.map((character) => h('button', { type: 'button', class: 'cast__tab', on: { click: () => select(character) } },
            portrait(character), h('span', {}, character.name)));
        const select = (character: CharacterData) => {
            this.#selected = character.id;
            tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(characters[index] === character)));
            file.replaceChildren(...fileOf(character, revealed));
            file.scrollTop = 0;
        };
        this.#body.replaceChildren(h('nav', { class: 'cast__list', 'aria-label': t('Personajes conocidos') }, ...tabs), file);
        select(characters.find(({ id }) => id === this.#selected) ?? characters[0]);
    }
}

function portrait({ basePath, poses }: CharacterData): HTMLImageElement {
    const image = h('img', { alt: '', hidden: true });
    const first = poses.find((pose) => pose?.file);
    void setSprite(image, first ? `${basePath}${first.file}` : null);
    return image;
}

function fileOf(character: CharacterData, revealed: readonly string[]): HTMLElement[] {
    const facts = character.facts ?? [];
    const known = facts.map(({ id, secret }) => !secret || revealed.includes(`${character.id}.${id}`));
    const missing = known.filter((isKnown) => !isKnown).length;
    return [
        h('div', { class: 'cast__portrait' }, portrait(character)),
        h('div', { class: 'cast__text' },
            character.role ? h('p', { class: 'cast__role' }, character.role) : null,
            h('h2', {}, character.name),
            character.about ? h('p', { class: 'cast__about' }, character.about) : null,
            facts.length ? h('dl', {}, ...facts.map(({ label, text }, index) => h('div', { class: known[index] ? '' : 'cast__unknown' },
                h('dt', {}, known[index] ? label : UNKNOWN), h('dd', {}, known[index] ? text : t('Aún no lo sabes.'))))) : null,
            missing ? h('p', { class: 'cast__missing' }, missing === 1 ? t('Queda 1 dato por descubrir.') : t('Quedan {n} datos por descubrir.', { n: missing })) : null),
    ];
}
