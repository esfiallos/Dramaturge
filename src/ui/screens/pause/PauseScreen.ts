import './pause.css';
import { h } from '../../dom.ts';
import { iconButton } from '../../components/sheet.ts';
import type { Screen } from '../../ScreenManager.ts';

export interface PauseActions {
    onResume(): void;
    onSave(): void;
    onLoad(): void;
    onCast(): void;
    onBacklog(): void;
    onSettings(): void;
    onExit(): void;
}

export class PauseScreen implements Screen {
    readonly name = 'pause';
    readonly root: HTMLElement;
    readonly #where = h('p', { class: 'pause__where' });

    constructor(actions: PauseActions) {
        this.root = h('section', { class: 'stitched' },
            h('h1', { class: 'plaque' }, 'Pausa'),
            h('div', { class: 'pause__card frame' },
                this.#where,
                iconButton('play', 'Continuar', actions.onResume, 'btn btn--primary'),
                iconButton('save', 'Guardar partida', actions.onSave),
                iconButton('folder', 'Cargar partida', actions.onLoad),
                iconButton('people', 'Personajes', actions.onCast),
                iconButton('book', 'Historial', actions.onBacklog),
                iconButton('gear', 'Ajustes', actions.onSettings),
                iconButton('home', 'Volver al inicio', actions.onExit, 'btn btn--quiet')));
    }

    update(sceneName: string, playTime: string): void {
        this.#where.textContent = `${sceneName} — ${playTime}`;
    }
}
