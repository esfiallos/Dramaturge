// Respuesta de ejemplo: encender todas las luces. Cada interruptor cambia varias a la vez.

import './interruptores.css';
import { t } from '../core/i18n.ts';
import { registerAnswer } from '../modules/puzzle/plugins.ts';
import { h } from '../ui/dom.ts';

interface Switches {
    type: 'interruptores';
    /** Cuántas luces hay. */
    lamps: number;
    /** Luces que cambia cada interruptor, contando desde 1: `1, 3`. */
    switches: string[];
    /** Luces encendidas al empezar. */
    start?: string;
}

const numbers = (text = '') => (text.match(/\d+/g) ?? []).map(Number);

/** Cómo quedan las luces tras pulsar esos interruptores. */
export function lampsAfter({ lamps, switches, start }: Switches, pressed: number[]): boolean[] {
    const lit = Array.from({ length: lamps }, (_, i) => numbers(start).includes(i + 1));
    for (const index of pressed) for (const lamp of numbers(switches[index])) lit[lamp - 1] = !lit[lamp - 1];
    return lit;
}

/** Pulsar dos veces es no pulsar: basta con probar cada combinación. */
const isSolvable = (spec: Switches) => Array.from({ length: 2 ** spec.switches.length }, (_, mask) =>
    spec.switches.flatMap((_text, i) => (mask & (1 << i) ? [i] : []))).some((pressed) => lampsAfter(spec, pressed).every(Boolean));

registerAnswer<Switches, boolean[]>('interruptores', {
    label: 'Interruptores',
    help: 'Encender todas las luces: cada interruptor cambia varias.',
    fields: [
        { key: 'lamps', label: 'Luces', kind: 'number' },
        { key: 'switches', label: 'Qué luces cambia cada interruptor', kind: 'list', help: 'Sus números, desde el 1: «1, 3».' },
        { key: 'start', label: 'Encendidas al empezar', kind: 'text', optional: true, help: 'Sus números: «2».' },
    ],
    create: () => ({ type: 'interruptores', lamps: 3, switches: ['1, 2', '2, 3', '2'], start: '' }),

    check(spec, report) {
        if (!Number.isInteger(spec.lamps) || spec.lamps < 1 || spec.lamps > 8) return report('Hacen falta entre 1 y 8 luces.');
        if (!Array.isArray(spec.switches) || !spec.switches.length || spec.switches.length > 8) return report('Hacen falta entre 1 y 8 interruptores.');
        if (spec.switches.some((text) => !numbers(text).length)) return report('Hay un interruptor que no cambia nada.');
        if ([...spec.switches, spec.start].some((text) => numbers(text).some((lamp) => lamp < 1 || lamp > spec.lamps))) return report('Se nombra una luz que no existe.');
        if (lampsAfter(spec, []).every(Boolean)) report('Ya empieza con todas las luces encendidas.');
        else if (!isSolvable(spec)) report('No tiene solución: con esos interruptores nunca se encienden todas.');
    },

    isCorrect: (_spec, lit) => lit.every(Boolean),

    draw(spec, { set }) {
        const pressed: number[] = [];
        const lamps = Array.from({ length: spec.lamps }, () => h('li', { class: 'interruptores__luz' }));
        const paint = () => {
            const lit = lampsAfter(spec, pressed);
            lamps.forEach((lamp, i) => {
                lamp.toggleAttribute('data-lit', lit[i]);
                lamp.setAttribute('aria-label', lit[i] ? t('Luz {n}, encendida', { n: i + 1 }) : t('Luz {n}, apagada', { n: i + 1 }));
            });
            set(lit);
        };
        const buttons = spec.switches.map((_text, i) => h('button', {
            type: 'button', class: 'interruptores__boton', 'data-focus': i === 0, 'aria-label': t('Interruptor {n}', { n: i + 1 }),
            on: { click: () => { pressed.push(i); buttons[i].toggleAttribute('data-down'); paint(); } },
        }));
        paint();
        return h('div', { class: 'interruptores' }, h('ul', { 'aria-live': 'polite' }, ...lamps), h('div', {}, ...buttons));
    },
});
