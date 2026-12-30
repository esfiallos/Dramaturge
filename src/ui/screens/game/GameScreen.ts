// Pantalla de juego: escenario (canvas de Pixi y diálogo) y barra de acciones.
//
// Los `id` de aquí son el contrato con Renderer y SceneManager,
// que los buscan al construirse: esta pantalla debe estar en el DOM antes que ellos.

import { t } from '../../../core/i18n.ts';
import '../../styles/curtain.css';
import './game.css';
import './overlays.css';
import { ChoicePanel } from './ChoicePanel.ts';
import { DuelPanel } from './DuelPanel.ts';
import type { InterfaceData } from '../../../core/interface.ts';
import { createMenu, type Menu } from '../../components/menu.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';
import { onSwipe } from '../../swipe.ts';

export interface GameActions {
    onAdvance(): void;
    /** Releer la línea anterior. */
    onLookBack(): void;
    onLookForward(): void;
    onBacklog(): void;
    onInventory(): void;
    onAuto(): void;
    onSkip(): void;
    onSave(): void;
    onPause(): void;
    onPanel(id: string): void;
}

/** El escenario sin barra. Lo reutiliza la vista previa de /dev. */
export function createStageView(onAdvance: () => void, choices: ChoicePanel, duel: DuelPanel): HTMLElement {
    return h('div', { id: 'viewport' },
        h('div', { id: 'click-zone', on: { click: onAdvance } },
            h('div', { id: 'text-box', class: 'frame' },
                h('div', { id: 'char-name', class: 'plaque' }),
                h('p', { id: 'char-text' }))),
        choices.root,
        duel.root,
        h('div', { id: 'scene-transition' }));
}

export class GameScreen implements Screen {
    readonly name = 'game';
    readonly root: HTMLElement;
    readonly choices = new ChoicePanel();
    readonly duel = new DuelPanel();
    readonly menu: Menu;
    readonly #scene = h('p', { class: 'hud__scene' });

    constructor(ui: InterfaceData, actions: GameActions) {
        this.menu = createMenu('hud', ui, {
            back: actions.onLookBack, backlog: actions.onBacklog, inventory: actions.onInventory, auto: actions.onAuto,
            skip: actions.onSkip, save: actions.onSave, pause: actions.onPause,
        }, actions.onPanel, 'hud__btn');
        this.setHasItems(false);
        this.menu.button('auto').title = t('Avanza solo al terminar cada línea');
        this.menu.button('skip').title = t('Salta el texto que ya leíste');

        const bar = h('nav', { class: 'hud__bar', 'aria-label': t('Acciones de juego') }, ...this.menu.buttons);
        // Con el ratón no se quedan el foco: Espacio debe seguir avanzando el texto.
        bar.addEventListener('mousedown', (event) => event.preventDefault());

        const stage = createStageView(actions.onAdvance, this.choices, this.duel);
        onSwipe(stage.querySelector('#click-zone')!, (swipe) => {
            if (swipe === 'right') actions.onLookBack();
            else if (swipe === 'left') actions.onLookForward();
            else if (swipe === 'down') actions.onBacklog();
        });

        this.root = h('section', {}, stage, h('header', { class: 'hud' }, this.#scene, bar));
        this.root.addEventListener('wheel', ({ deltaY }) => {
            if (deltaY) (deltaY < 0 ? actions.onLookBack : actions.onLookForward)();
        }, { passive: true });
    }

    setScene(label: string): void {
        this.#scene.textContent = label;
    }

    /** El botón de los objetos espera a que haya alguno. */
    setHasItems(hasItems: boolean): void {
        this.menu.button('inventory').hidden = !hasItems;
    }

    setReadingMode(mode: 'auto' | 'skip' | null): void {
        this.menu.button('auto').setAttribute('aria-pressed', String(mode === 'auto'));
        this.menu.button('skip').setAttribute('aria-pressed', String(mode === 'skip'));
    }
}
