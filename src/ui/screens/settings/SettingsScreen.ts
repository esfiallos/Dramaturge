import './settings.css';
import { language, t } from '../../../core/i18n.ts';
import type { AudioSettings } from '../../../core/State.ts';
import type { TextSpeed } from '../../../modules/Typewriter.ts';
import { createSheet, iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Language } from '../../language.ts';
import type { Screen } from '../../ScreenManager.ts';

export type AudioChannel = 'bgm' | 'se' | 'voice';

export interface SettingsActions {
    onVolume(channel: AudioChannel, volume: number): void;
    onTextSpeed(speed: TextSpeed): void;
    onLanguage(id: string): void;
    onBack(): void;
}

const CHANNELS: { channel: AudioChannel; label: string; key: keyof AudioSettings }[] = [
    { channel: 'bgm',   label: 'Música',  key: 'bgmVolume' },
    { channel: 'se',    label: 'Efectos', key: 'sfxVolume' },
    { channel: 'voice', label: 'Voces',   key: 'voiceVolume' },
];

const SPEEDS: { speed: TextSpeed; label: string }[] = [
    { speed: 'slow',    label: 'Lenta' },
    { speed: 'normal',  label: 'Normal' },
    { speed: 'fast',    label: 'Rápida' },
    { speed: 'instant', label: 'Al instante' },
];

export class SettingsScreen implements Screen {
    readonly name = 'settings';
    readonly root: HTMLElement;
    readonly #rows: { key: keyof AudioSettings; paint: (percent: number) => void }[];
    readonly #speeds: { speed: TextSpeed; input: HTMLInputElement }[];

    /** @param languages los que se pueden elegir; con uno solo no se pregunta */
    constructor(actions: SettingsActions, languages: Language[]) {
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
                h('label', { for: slider.id }, t(label)), slider, output);
            return { key, paint, row };
        });
        this.#rows = rows;

        this.#speeds = SPEEDS.map(({ speed }) => ({
            speed,
            input: h('input', {
                type: 'radio', name: 'text-speed', id: `text-speed-${speed}`,
                on: { change: () => actions.onTextSpeed(speed) },
            }),
        }));
        const speedRow = h('fieldset', { class: 'settings__speed' },
            h('legend', {}, t('Velocidad del texto')),
            ...SPEEDS.map(({ label }, index) =>
                h('label', {}, this.#speeds[index].input, h('span', {}, t(label)))));

        const languageRow = languages.length > 1 && h('fieldset', { class: 'settings__speed' },
            h('legend', {}, t('Idioma')),
            // Cada uno con su nombre propio: quien no entiende el de ahora debe encontrar el suyo.
            ...languages.map(({ id, name }) => h('label', { lang: id },
                h('input', { type: 'radio', name: 'language', checked: id === language(), on: { change: () => actions.onLanguage(id) } }),
                h('span', {}, name))));

        const fullscreen = iconButton('expand', t('Pantalla completa'), () => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else document.documentElement.requestFullscreen().catch(() => {});
        });
        document.addEventListener('fullscreenchange', () => {
            fullscreen.lastElementChild!.textContent =
                document.fullscreenElement ? t('Salir de pantalla completa') : t('Pantalla completa');
        });

        this.root = createSheet(t('Ajustes'),
            h('div', { class: 'settings__body' }, ...rows.map(({ row }) => row), speedRow, languageRow || null,
                document.fullscreenEnabled ? fullscreen : null),
            actions.onBack).root;
    }

    render(settings: AudioSettings, textSpeed: TextSpeed): void {
        for (const { speed, input } of this.#speeds) input.checked = speed === textSpeed;
        for (const { key, paint } of this.#rows) paint(Math.round(settings[key] * 100));
    }
}
