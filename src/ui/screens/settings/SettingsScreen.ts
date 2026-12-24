import './settings.css';
import type { AudioSettings } from '../../../core/State.ts';
import { createSheet, iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Screen } from '../../ScreenManager.ts';

export type AudioChannel = 'bgm' | 'se' | 'voice';

export interface SettingsActions {
    onVolume(channel: AudioChannel, volume: number): void;
    onBack(): void;
}

const CHANNELS: { channel: AudioChannel; label: string; key: keyof AudioSettings }[] = [
    { channel: 'bgm',   label: 'Música',  key: 'bgmVolume' },
    { channel: 'se',    label: 'Efectos', key: 'sfxVolume' },
    { channel: 'voice', label: 'Voces',   key: 'voiceVolume' },
];

export class SettingsScreen implements Screen {
    readonly name = 'settings';
    readonly root: HTMLElement;
    readonly #rows: { key: keyof AudioSettings; paint: (percent: number) => void }[];

    constructor(actions: SettingsActions) {
        const rows = CHANNELS.map(({ channel, label, key }) => {
            const output = h('output', {});
            const slider = h('input', {
                type: 'range', min: 0, max: 100, id: `volume-${channel}`,
                on: { input: () => {
                    paint(slider.valueAsNumber);
                    actions.onVolume(channel, slider.valueAsNumber / 100);
                } },
            });
            const paint = (percent: number) => {
                slider.valueAsNumber = percent;
                slider.style.setProperty('--fill', `${percent}%`);
                output.textContent = `${percent}%`;
            };
            const row = h('div', { class: 'settings__row' },
                h('label', { for: slider.id }, label), slider, output);
            return { key, paint, row };
        });
        this.#rows = rows;

        const fullscreen = iconButton('expand', 'Pantalla completa', () => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else document.documentElement.requestFullscreen().catch(() => {});
        });
        document.addEventListener('fullscreenchange', () => {
            fullscreen.lastElementChild!.textContent =
                document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa';
        });

        this.root = createSheet('Ajustes',
            h('div', { class: 'settings__body' }, ...rows.map(({ row }) => row),
                document.fullscreenEnabled ? fullscreen : null),
            actions.onBack).root;
    }

    render(settings: AudioSettings): void {
        for (const { key, paint } of this.#rows) paint(Math.round(settings[key] * 100));
    }
}
