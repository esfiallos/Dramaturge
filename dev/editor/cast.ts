// dev/editor/cast.ts — quién participa en la escena abierta: la tira de retratos sobre la página y el panel «Reparto».

import type { CharacterData } from '../../src/core/models/Character.ts';
import { h } from '../../src/ui/dom.ts';
import { icon } from '../../src/ui/icons.ts';
import type { Project } from '../project.ts';
import { createSprites } from '../shared/sprites.ts';
import type { ScriptEditor } from './document.ts';
import { toast } from '../shared/shell.js';
import { actorsIn, castNews, castOf, people } from './editing.ts';

/** Con pocos personajes, un buscador solo estorba. */
const SEARCH_FROM = 7;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Cuánto se resalta un cambio. */
const NEWS_MS = 3500;

/** El reparto siempre a la vista, encima de la página. Lo que cambia se resalta y se cuenta. */
export function createCastStrip(container: HTMLElement, editor: ScriptEditor, getProject: () => Project | null, onOpen: () => void) {
    /** Null: se acaba de abrir un guion; lo que traiga no es un cambio. */
    let shown: string[] | null = null;
    /** Hasta cuándo se resalta cada cambio. */
    const news = new Map<string, { kind: 'new' | 'gone'; until: number }>();
    let timer: number;

    function render(cast: string[]) {
        const known = new Map(getProject()!.characters.map((character) => [character.id, character]));
        const sprite = createSprites();
        const gone = [...news].filter(([, { kind }]) => kind === 'gone').map(([id]) => id);
        const label = `Reparto: ${people(cast.length)}`;
        container.replaceChildren(h('button', { type: 'button', title: 'Elegir quién participa', 'aria-label': `${label}. ${cast.map((id) => known.get(id)?.name ?? id).join(', ')}`, on: { click: onOpen } },
            h('span', { class: 'strip__count' }, h('strong', {}, String(cast.length)), 'en el reparto'),
            ...[...cast, ...gone].map((id) => {
                const character = known.get(id);
                const pose = character?.poses[0];
                return h('span', { class: 'strip__actor', 'data-news': news.get(id)?.kind, 'data-missing': !character },
                    h('span', { class: 'strip__face' }, character && pose ? sprite(character.basePath + pose.file) : null),
                    h('span', {}, character?.name ?? id, character ? null : h('small', {}, 'no existe')));
            }),
            cast.length ? null : h('span', { class: 'muted' }, 'Nadie todavía. Quien hable o entre se añade solo.'),
            h('span', { class: 'strip__edit', html: `${icon('pen')}Elegir` })));
    }

    function update() {
        const project = getProject();
        if (!project) return;
        const statements = editor.statements();
        const cast = [...new Set([...castOf(statements), ...actorsIn(statements)])];
        const before = shown ?? cast;
        const nameOf = (id: string) => project.characters.find((character) => character.id === id)?.name ?? id;
        // Un nombre a medio escribir no es noticia.
        const exists = (id: string) => project.characters.some((character) => character.id === id);
        const added = cast.filter((id) => !before.includes(id) && exists(id));
        const removed = before.filter((id) => !cast.includes(id) && exists(id));
        const until = Date.now() + NEWS_MS;
        for (const id of added) news.set(id, { kind: 'new', until });
        for (const id of removed) news.set(id, { kind: 'gone', until });
        shown = cast;

        const message = castNews(added.map(nameOf), removed.map(nameOf), cast.length);
        if (message) {
            toast(message);
            clearTimeout(timer);
            timer = window.setTimeout(() => { news.clear(); render(shown ?? []); }, NEWS_MS);
        }
        render(cast);
    }

    return {
        update,
        /** Se abre otro guion. */
        reset() { shown = null; news.clear(); clearTimeout(timer); },
    };
}

export function createCast(editor: ScriptEditor, getProject: () => Project) {
    let chosen = new Set<string>();
    /** Cómo estaba el reparto al abrir. */
    let before = new Set<string>();
    /** Los que ya existían: uno creado con el panel abierto se marca solo. */
    let seen = new Set<string>();
    let sprite = createSprites();

    const search = h('input', { type: 'search', placeholder: 'Buscar por nombre', 'aria-label': 'Buscar personaje', autocomplete: 'off', on: { input: render } });
    const count = h('p', { class: 'cast__count', role: 'status' });
    const list = h('div', { class: 'cast__list' });
    const panel = h('dialog', { class: 'cast' },
        h('form', { method: 'dialog', on: { submit: () => editor.setCast([...chosen]) } },
            h('h2', {}, 'Reparto de la escena'),
            h('div', { class: 'dialog__body' },
                h('p', { class: 'muted' }, 'Marca quién participa. Para que se le vea, usa además «Entra personaje».'),
                h('label', { class: 'field' }, search), count, list),
            h('div', { class: 'dialog__actions' },
                h('a', { class: 'btn', href: '/dev/characters.html?new', target: 'dan-characters', html: `${icon('plus')}Crear personaje` }),
                h('span', { class: 'spacer' }),
                h('button', { type: 'button', class: 'btn', on: { click: () => panel.close() } }, 'Cancelar'),
                h('button', { class: 'btn btn--primary' }, 'Guardar reparto'))));
    document.body.append(panel);

    function card(id: string, character: CharacterData | undefined, acts: boolean): HTMLElement {
        const pose = character?.poses[0];
        const box = h('input', { type: 'checkbox', disabled: acts });
        box.checked = chosen.has(id);
        box.addEventListener('change', () => {
            if (box.checked) chosen.add(id); else chosen.delete(id);
            showCount();
            showChange();
        });
        const note = h('small');
        const showChange = () => {
            const change = box.checked === before.has(id) ? '' : box.checked ? 'Se añadirá' : 'Se quitará';
            note.textContent = !character ? 'No existe en el proyecto' : acts ? 'Actúa en la escena' : change || id;
            note.classList.toggle('is-change', Boolean(change) && !acts);
        };
        showChange();
        return h('label', { class: 'cast__card' }, box,
            h('span', { class: 'cast__face' }, character && pose ? sprite(character.basePath + pose.file) : null),
            h('strong', {}, character?.name ?? id),
            note);
    }

    function showCount() {
        const names = [...chosen].map((id) => getProject().characters.find((character) => character.id === id)?.name ?? id);
        count.replaceChildren(h('strong', {}, people(chosen.size)), names.length ? `: ${names.join(', ')}` : ' en el reparto');
    }

    function render() {
        const { characters } = getProject();
        const acting = actorsIn(editor.statements());
        const known = new Map(characters.map((character) => [character.id, character]));
        const wanted = plain(search.value.trim());
        // Lo que nombra el guion y no existe también se ve, para poder quitarlo.
        const ids = [...known.keys(), ...[...chosen].filter((id) => !known.has(id))];
        const found = ids.filter((id) => plain(`${known.get(id)?.name ?? ''} ${id}`).includes(wanted));
        search.parentElement!.hidden = ids.length < SEARCH_FROM;
        showCount();
        list.replaceChildren(...(found.length ? found.map((id) => card(id, known.get(id), known.has(id) && acting.has(id)))
            : [h('p', { class: 'blank' }, ids.length ? 'Nadie con ese nombre.' : 'Todavía no hay personajes. Crea el primero.')]));
    }

    return {
        open() {
            const known = getProject().characters.map(({ id }) => id);
            const acting = actorsIn(editor.statements());
            chosen = new Set([...castOf(editor.statements()), ...known.filter((id) => acting.has(id))]);
            before = new Set(chosen);
            seen = new Set(known);
            sprite = createSprites();
            search.value = '';
            render();
            panel.showModal();
        },
        /** El proyecto cambió: por ejemplo, al volver de crear un personaje. */
        refresh() {
            if (!panel.open) return;
            const fresh = getProject().characters.map(({ id }) => id).filter((id) => !seen.has(id));
            if (!fresh.length) return;
            for (const id of fresh) { seen.add(id); chosen.add(id); }
            sprite = createSprites();
            render();
        },
    };
}
