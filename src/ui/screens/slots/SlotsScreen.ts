import './slots.css';
import { language, t } from '../../../core/i18n.ts';
import { MANUAL_SLOT_IDS, SLOT_IDS, slotName } from '../../../config/slots.ts';
import type { GameState, SaveSlotId } from '../../../core/State.ts';
import { createSheet, iconButton } from '../../components/sheet.ts';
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
    /** Descarga esa partida como archivo. */
    onExport(slotId: SaveSlotId): void;
    /** Trae una partida de un archivo. */
    onImport(): void;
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
    readonly #import: HTMLButtonElement;
    #mode: SlotsMode = 'load';

    constructor(actions: SlotsActions) {
        this.#actions = actions;
        this.#import = iconButton('folder', t('Importar una partida'), () => actions.onImport());
        const sheet = createSheet(t('Partidas'), h('div', { class: 'slots__body' }, this.#list, this.#import), actions.onBack);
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
        const ids = mode === 'load' ? SLOT_IDS : MANUAL_SLOT_IDS;
        this.#import.hidden = mode === 'save';
        this.#list.replaceChildren(...ids.map((id) => this.#card(id, saves[id] ?? null)));
    }

    #card(id: SaveSlotId, save: GameState | null): HTMLElement {
        const name = slotName(id);
        const saving = this.#mode === 'save';
        const pick = h('button', {
            class: 'slots__pick',
            type: 'button',
            disabled: !saving && !save,
            on: { click: () => (saving ? this.#actions.onSave(id) : this.#actions.onLoad(id)) },
        },
            h('span', { class: 'slots__picture', html: save?.thumbnail ? undefined : icon('image') },
                save?.thumbnail ? h('img', { src: save.thumbnail, alt: '' }) : null),
            h('strong', {}, name),
            save?.act ? h('span', { class: 'slots__act' }, t(save.act)) : null,
            h('span', { class: 'slots__scene' }, save ? sceneLabel(save.currentFile) : t('Vacía')),
            h('span', { class: 'slots__meta' }, save?.savedAt
                ? `${formatDate(save.savedAt)} · ${playTimeLabel(save.playTime ?? 0)}`
                : saving ? t('Guardar aquí') : t('Sin partida')));

        const tool = (label: string, iconName: Parameters<typeof icon>[0], act: () => void) => h('button', {
            class: 'slots__tool', type: 'button', title: label, 'aria-label': label, html: icon(iconName), on: { click: act },
        });
        const tools = save && h('div', { class: 'slots__tools' },
            tool(t('Eliminar {name}', { name }), 'trash', () => this.#actions.onDelete(id)),
            tool(t('Exportar {name}', { name }), 'save', () => this.#actions.onExport(id)));
        return h('article', { class: `slots__card${save ? '' : ' slots__card--empty'}` }, pick, tools);
    }
}
