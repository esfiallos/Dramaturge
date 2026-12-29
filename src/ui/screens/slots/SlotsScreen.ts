import './slots.css';
import { language, t } from '../../../core/i18n.ts';
import { SLOT_CONFIG } from '../../../config/slots.js';
import type { GameState, SaveSlotId } from '../../../core/State.ts';
import { createSheet } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import { playTimeLabel, sceneLabel } from '../../sceneLabel.ts';
import type { Screen } from '../../ScreenManager.ts';

export type SlotsMode = 'save' | 'load';
export type SlotStates = Partial<Record<SaveSlotId, GameState | null>>;

export interface SlotsActions {
    onSave(slotId: SaveSlotId): void;
    onLoad(slotId: SaveSlotId): void;
    onDelete(slotId: SaveSlotId): void;
    onBack(): void;
}

const formatDate = (timestamp: number) => new Date(timestamp).toLocaleString(language(), {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export class SlotsScreen implements Screen {
    readonly name = 'slots';
    readonly root: HTMLElement;
    readonly #actions: SlotsActions;
    readonly #heading: HTMLElement;
    readonly #list = h('div', { class: 'slots__list' });
    #mode: SlotsMode = 'load';

    constructor(actions: SlotsActions) {
        this.#actions = actions;
        const sheet = createSheet(t('Partidas'), this.#list, actions.onBack);
        this.root = sheet.root;
        this.#heading = sheet.heading;
    }

    get mode(): SlotsMode {
        return this.#mode;
    }

    render(mode: SlotsMode, saves: SlotStates): void {
        this.#mode = mode;
        this.#heading.textContent = mode === 'save' ? t('Guardar partida') : t('Cargar partida');
        // El autoguardado lo escribe el juego: no se ofrece como destino manual.
        const ids = SLOT_CONFIG.IDS.filter((id) => mode === 'load' || id !== 'autosave');
        this.#list.replaceChildren(...ids.map((id) => this.#card(id, saves[id] ?? null)));
    }

    #card(id: SaveSlotId, save: GameState | null): HTMLElement {
        const name = t(SLOT_CONFIG.DISPLAY_NAMES[id]);
        const saving = this.#mode === 'save';
        const pick = h('button', {
            class: 'slots__pick',
            type: 'button',
            disabled: !saving && !save,
            on: { click: () => (saving ? this.#actions.onSave(id) : this.#actions.onLoad(id)) },
        },
            h('strong', {}, name),
            save?.act ? h('span', { class: 'slots__act' }, t(save.act)) : null,
            h('span', { class: 'slots__scene' }, save ? sceneLabel(save.currentFile) : t('Vacía')),
            h('span', { class: 'slots__meta' }, save?.savedAt
                ? `${formatDate(save.savedAt)} · ${playTimeLabel(save.playTime ?? 0)}`
                : saving ? t('Guardar aquí') : t('Sin partida')));

        const remove = save && h('button', {
            class: 'slots__delete', type: 'button',
            title: t('Eliminar {name}', { name }), 'aria-label': t('Eliminar {name}', { name }),
            html: icon('trash'),
            on: { click: () => this.#actions.onDelete(id) },
        });
        return h('article', { class: `slots__card${save ? '' : ' slots__card--empty'}` }, pick, remove);
    }
}
