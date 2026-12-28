// dev/editor/cast.ts — panel «Reparto»: quién participa en la escena abierta.

import type { CharacterData } from '../../src/core/models/Character.ts';
import { h } from '../../src/ui/dom.ts';
import { icon } from '../../src/ui/icons.ts';
import type { Project } from '../project.ts';
import { createSprites } from '../shared/sprites.ts';
import type { ScriptEditor } from './document.ts';
import { actorsIn, castOf } from './editing.ts';

/** Con pocos personajes, un buscador solo estorba. */
const SEARCH_FROM = 7;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function createCast(editor: ScriptEditor, getProject: () => Project) {
    let chosen = new Set<string>();
    /** Los que ya existían: uno creado con el panel abierto se marca solo. */
    let seen = new Set<string>();
    let sprite = createSprites();

    const search = h('input', { type: 'search', placeholder: 'Buscar por nombre', 'aria-label': 'Buscar personaje', autocomplete: 'off', on: { input: render } });
    const count = h('p', { class: 'muted', role: 'status' });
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
        });
        return h('label', { class: 'cast__card' }, box,
            h('span', { class: 'cast__face' }, character && pose ? sprite(character.basePath + pose.file) : null),
            h('strong', {}, character?.name ?? id),
            h('small', {}, !character ? 'No existe en el proyecto' : acts ? 'Actúa en la escena' : id));
    }

    function showCount() {
        count.textContent = chosen.size === 1 ? '1 personaje en el reparto' : `${chosen.size} personajes en el reparto`;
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
