// Disco de César: el anillo de fuera es el mensaje y el de dentro, lo que significa.
// Se arrastra, se gira con los botones o las flechas, y se tocan sus letras.

import { t } from '../../../core/i18n.ts';
import { ALPHABET, isLetter, plain } from '../../../modules/puzzle/ciphers.ts';
import { h } from '../../dom.ts';
import { icon } from '../../icons.ts';
import type { Desk } from './desk.ts';

const SIZE = ALPHABET.length;
const STEP = 2 * Math.PI / SIZE;
/** Radios, en una caja de 200×200. */
const RADIUS = { outer: 87, edge: 76, inner: 64, hub: 52 };
const SETTLE_MS = 140;

const wrap = (index: number) => ((index % SIZE) + SIZE) % SIZE;
const at = (radius: number, index: number) => `${(Math.sin(index * STEP) * radius).toFixed(2)}`;
const top = (radius: number, index: number) => `${(-Math.cos(index * STEP) * radius).toFixed(2)}`;
/** Giro más corto entre dos posiciones. */
const shortest = (from: number, to: number) => { const gap = wrap(to - from); return gap > SIZE / 2 ? gap - SIZE : gap; };

/** Porción que une las dos letras alineadas. */
const wedge = () => {
    const corner = (radius: number, side: number) => `${at(radius, side)} ${top(radius, side)}`;
    return `M${corner(98, -.5)}A98 98 0 0 1 ${corner(98, .5)}L${corner(RADIUS.hub, .5)}A${RADIUS.hub} ${RADIUS.hub} 0 0 0 ${corner(RADIUS.hub, -.5)}Z`;
};

/** @param byHand solo se leen las letras que se van tocando */
export function diskNode(desk: Desk, byHand: boolean): HTMLElement {
    /** Puestos que ha avanzado el anillo de dentro. Sin límite, para girar siempre por el camino corto. */
    let turn = 0;
    /** Lo que se ve, que va detrás de `turn` mientras se asienta. */
    let shown = 0;
    let frame = 0;
    const meaning = (letter: string) => (isLetter(letter) ? ALPHABET[wrap(ALPHABET.indexOf(letter) - turn)] : '');
    desk.reader = (code) => (byHand && !desk.wasTouched(code) ? '' : meaning(code));

    const letters = (radius: number) => ALPHABET.map((letter, i) => `<text x="${at(radius, i)}" y="${top(radius, i)}">${letter}</text>`).join('');
    const dial = h('div', {
        class: 'puzzle__dial', tabindex: '0', role: 'slider', 'aria-label': t('Disco giratorio'), 'aria-valuemin': 0, 'aria-valuemax': SIZE - 1,
        html: `<svg viewBox="-100 -100 200 200" aria-hidden="true"><circle class="outer" r="98"/><circle class="inner" r="${RADIUS.edge}"/>
            <path class="wedge" d="${wedge()}"/><g>${letters(RADIUS.outer)}</g><g class="meanings">${letters(RADIUS.inner)}</g>
            <circle class="hub" r="${RADIUS.hub}"/><text class="hub-code" y="-24"></text><text class="hub-link" y="-3">${t('se lee')}</text><text class="hub-letter" y="22"></text></svg>`,
    });
    const inside = [...dial.querySelectorAll('.meanings text')];
    const pointer = dial.querySelector('.wedge')!;
    const [hubCode, hubLetter] = ['.hub-code', '.hub-letter'].map((selector) => dial.querySelector(selector)!);
    const selected = () => (desk.current && isLetter(desk.current) ? desk.current : 'A');

    const place = () => inside.forEach((text, i) => {
        text.setAttribute('x', at(RADIUS.inner, i + shown));
        text.setAttribute('y', top(RADIUS.inner, i + shown));
    });
    /** Lleva el anillo hasta `turn` sin dar un salto. */
    const settle = () => {
        cancelAnimationFrame(frame);
        const from = shown, start = performance.now();
        const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const tick = (now: number) => {
            const progress = isCalm ? 1 : Math.min(Math.max(now - start, 0) / SETTLE_MS, 1);
            shown = from + (turn - from) * (1 - (1 - progress) ** 2);
            place();
            if (progress < 1) frame = requestAnimationFrame(tick);
        };
        tick(start);
    };
    const rotate = (steps: number) => {
        turn += steps;
        settle();
        desk.changed();
    };

    desk.watch(() => {
        const letter = selected();
        const index = ALPHABET.indexOf(letter);
        pointer.setAttribute('transform', `rotate(${index * 360 / SIZE})`);
        hubCode.textContent = letter;
        hubLetter.textContent = meaning(letter);
        dial.setAttribute('aria-valuenow', String(wrap(turn)));
        dial.setAttribute('aria-valuetext', t('{letra} se lee {otra}', { letra: letter, otra: meaning(letter) }));
    });

    // ── Arrastrar y tocar ──
    /** Dónde está el puntero: vuelta (en letras) y distancia al centro (en la caja de 200). */
    const polar = (event: PointerEvent) => {
        const box = dial.getBoundingClientRect();
        const x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height / 2;
        return { index: Math.atan2(x, -y) / STEP, radius: Math.hypot(x, y) / box.width * 200 };
    };
    let drag: { last: number; travelled: number } | null = null;
    dial.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        cancelAnimationFrame(frame);
        drag = { last: polar(event).index, travelled: 0 };
        dial.setPointerCapture(event.pointerId);
    });
    dial.addEventListener('pointermove', (event) => {
        if (!drag) return;
        const { index } = polar(event);
        let moved = index - drag.last;
        if (Math.abs(moved) > SIZE / 2) moved -= Math.sign(moved) * SIZE; // pasa por arriba
        drag.last = index;
        drag.travelled += moved;
        // Un toque con el dedo tiembla un poco: no debe girarlo.
        if (!dial.hasAttribute('data-dragging')) {
            if (Math.abs(drag.travelled) < .4) return;
            dial.setAttribute('data-dragging', '');
            moved = drag.travelled;
        }
        shown += moved;
        place();
        if (Math.round(shown) === turn) return;
        turn = Math.round(shown);
        desk.changed();
    });
    dial.addEventListener('pointerup', (event) => {
        if (!drag) return;
        const wasDragged = dial.hasAttribute('data-dragging');
        release();
        if (wasDragged) return;
        const { index, radius } = polar(event);
        if (radius > RADIUS.edge) desk.select(ALPHABET[wrap(Math.round(index))]);
        // Tocar una letra de dentro la lleva bajo la señalada: «creo que esta es la A».
        else if (radius > RADIUS.hub) rotate(shortest(Math.round(index), ALPHABET.indexOf(selected())));
    });
    const release = () => {
        drag = null;
        dial.removeAttribute('data-dragging');
        settle();
    };
    dial.addEventListener('pointercancel', release);

    dial.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const letter = plain(event.key);
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') rotate(1);
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') rotate(-1);
        else if (event.key === 'Home') rotate(shortest(turn, 0));
        else if (letter.length === 1 && isLetter(letter)) desk.select(letter);
        else return;
        event.preventDefault();
    });
    // Solo tras tocarlo: si no, desplazar la página lo giraría.
    dial.addEventListener('wheel', (event) => {
        if (document.activeElement !== dial) return;
        event.preventDefault();
        rotate(Math.sign(event.deltaY));
    }, { passive: false });

    const step = (steps: number, name: 'prev' | 'next', label: string) => h('button', {
        type: 'button', class: 'puzzle__round', 'aria-label': label, html: icon(name), on: { click: () => rotate(steps) } });
    return h('div', { class: 'puzzle__disk' },
        h('p', { class: 'puzzle__caption' }, byHand
            ? t('Gira el disco y toca las letras del mensaje para leerlas.')
            : t('Gira el disco hasta que el mensaje se entienda.')),
        step(-1, 'prev', t('Girar a la izquierda')), dial, step(1, 'next', t('Girar a la derecha')));
}
