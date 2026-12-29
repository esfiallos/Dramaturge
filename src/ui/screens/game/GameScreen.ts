// Pantalla de juego: escenario (canvas de Pixi y diálogo) y barra de acciones.
//
// Los `id` de aquí son el contrato con Renderer y SceneManager,
// que los buscan al construirse: esta pantalla debe estar en el DOM antes que ellos.

import '../../styles/curtain.css';
import './game.css';
import './overlays.css';
import { ChoicePanel } from './ChoicePanel.ts';
import { iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';

export interface GameActions {
    onAdvance(): void;
    onBacklog(): void;
    onAuto(): void;
    onSkip(): void;
    onSave(): void;
    onPause(): void;
}

/** El escenario sin barra. Lo reutiliza la vista previa de /dev. */
export function createStageView(onAdvance: () => void, choices: ChoicePanel): HTMLElement {
    return h('div', { id: 'viewport' },
        h('div', { id: 'click-zone', on: { click: onAdvance } },
            h('div', { id: 'text-box', class: 'frame' },
                h('div', { id: 'char-name', class: 'plaque' }),
                h('p', { id: 'char-text' }))),
        choices.root,
        h('div', { id: 'scene-transition' }));
}

export class GameScreen implements Screen {
    readonly name = 'game';
    readonly root: HTMLElement;
    readonly choices = new ChoicePanel();
    readonly #auto: HTMLButtonElement;
    readonly #skip: HTMLButtonElement;
    readonly #scene = h('p', { class: 'hud__scene' });

    constructor(actions: GameActions) {
        this.#auto = iconButton('auto', 'Auto', actions.onAuto, 'hud__btn');
        this.#skip = iconButton('skip', 'Saltar', actions.onSkip, 'hud__btn');
        this.#auto.title = 'Avanza solo al terminar cada línea';
        this.#skip.title = 'Salta el texto que ya leíste';

        const bar = h('nav', { class: 'hud__bar', 'aria-label': 'Acciones de juego' },
            iconButton('book', 'Historial', actions.onBacklog, 'hud__btn'),
            this.#auto, this.#skip,
            iconButton('save', 'Guardar', actions.onSave, 'hud__btn'),
            iconButton('pause', 'Pausa', actions.onPause, 'hud__btn'));
        // Con el ratón no se quedan el foco: Espacio debe seguir avanzando el texto.
        bar.addEventListener('mousedown', (event) => event.preventDefault());

        this.root = h('section', {}, createStageView(actions.onAdvance, this.choices), h('header', { class: 'hud' }, this.#scene, bar));
    }

    setScene(label: string): void {
        this.#scene.textContent = label;
    }

    setReadingMode(mode: 'auto' | 'skip' | null): void {
        this.#auto.setAttribute('aria-pressed', String(mode === 'auto'));
        this.#skip.setAttribute('aria-pressed', String(mode === 'skip'));
    }
}
