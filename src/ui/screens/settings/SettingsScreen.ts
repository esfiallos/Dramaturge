import './settings.css';
import { language, t } from '../../../core/i18n.ts';
import type { AudioSettings } from '../../../core/State.ts';
import type { TextSpeed } from '../../../modules/Typewriter.ts';
import { createSheet, iconButton } from '../../components/sheet.ts';
import { h } from '../../dom.ts';
import type { Language } from '../../language.ts';
import type { DuelTime, TextSize } from '../../preferences.ts';
import type { Screen } from '../../ScreenManager.ts';

export type AudioChannel = 'bgm' | 'se' | 'voice';

export interface SettingsActions {
    onVolume(channel: AudioChannel, volume: number): void;
    onTextSpeed(speed: TextSpeed): void;
    onTextSize(size: TextSize): void;
    onDuelTime(time: DuelTime): void;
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

const SIZES: { size: TextSize; label: string }[] = [
    { size: 'normal', label: 'Normal' },
    { size: 'large',  label: 'Grande' },
    { size: 'huge',   label: 'Muy grande' },
];

const DUEL_TIMES: { time: DuelTime; label: string }[] = [
    { time: 'normal', label: 'Normal' },
    { time: 'double', label: 'El doble' },
    { time: 'none',   label: 'Sin límite' },
];

/** Una fila de opciones de las que se elige una. */
function choiceRow(name: string, title: string, options: { id: string; label: string; lang?: string }[], onPick: (id: string) => void) {
    const inputs = options.map(({ id }) => h('input', { type: 'radio', name, id: `${name}-${id}`, on: { change: () => onPick(id) } }));
    const row = h('fieldset', { class: 'settings__choice' }, h('legend', {}, title),
        ...options.map(({ label, lang }, index) => h('label', { lang }, inputs[index], h('span', {}, label))));
    const pick = (id: string) => { for (const [index, input] of inputs.entries()) input.checked = options[index].id === id; };
    return { row, pick };
}

export class SettingsScreen implements Screen {
    readonly name = 'settings';
    readonly root: HTMLElement;
    readonly #rows: { key: keyof AudioSettings; paint: (percent: number) => void }[];
    readonly #pickSpeed: (speed: string) => void;
    readonly #pickSize: (size: string) => void;
    readonly #pickDuelTime: (time: string) => void;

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

        const size = choiceRow('text-size', t('Tamaño del texto'),
            SIZES.map(({ size, label }) => ({ id: size, label: t(label) })), (id) => actions.onTextSize(id as TextSize));
        const speed = choiceRow('text-speed', t('Velocidad del texto'),
            SPEEDS.map(({ speed, label }) => ({ id: speed, label: t(label) })), (id) => actions.onTextSpeed(id as TextSpeed));
        const duelTime = choiceRow('duel-time', t('Tiempo en los duelos'),
            DUEL_TIMES.map(({ time, label }) => ({ id: time, label: t(label) })), (id) => actions.onDuelTime(id as DuelTime));
        this.#pickDuelTime = duelTime.pick;
        this.#pickSize = size.pick;
        this.#pickSpeed = speed.pick;
        // Cada uno con su nombre propio: quien no entiende el de ahora debe encontrar el suyo.
        const tongue = choiceRow('language', t('Idioma'),
            languages.map(({ id, name }) => ({ id, label: name, lang: id })), actions.onLanguage);
        tongue.pick(language());

        const fullscreen = iconButton('expand', t('Pantalla completa'), () => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else document.documentElement.requestFullscreen().catch(() => {});
        });
        document.addEventListener('fullscreenchange', () => {
            fullscreen.lastElementChild!.textContent =
                document.fullscreenElement ? t('Salir de pantalla completa') : t('Pantalla completa');
        });

        this.root = createSheet(t('Ajustes'),
            h('div', { class: 'settings__body' }, ...rows.map(({ row }) => row), size.row, speed.row, duelTime.row, languages.length > 1 ? tongue.row : null,
                document.fullscreenEnabled ? fullscreen : null),
            actions.onBack).root;
    }

    render(settings: AudioSettings, textSpeed: TextSpeed, textSize: TextSize, duelTime: DuelTime): void {
        this.#pickSpeed(textSpeed);
        this.#pickSize(textSize);
        this.#pickDuelTime(duelTime);
        for (const { key, paint } of this.#rows) paint(Math.round(settings[key] * 100));
    }
}
