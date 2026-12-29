// dev/editor/transitions.ts — galería para elegir una transición viéndola.
// Las miniaturas usan el telón del juego: lo que se ve es lo que hará.

import type { TransitionEffect } from '../../src/core/parser/Instruction.ts';
import { isScreenEffect } from '../../src/core/parser/transitions.ts';
import { Curtain, isPicture } from '../../src/modules/stage/curtain.ts';
import { pageFold } from '../../src/modules/stage/paper.ts';
import { applyEase, TIMING } from '../../src/modules/stage/presets.ts';
import { h } from '../../src/ui/dom.ts';

export interface TransitionOption { value: string; label: string }

const WIDTH = 640;
const HEIGHT = 360;
/** Donde está la cara de la figura de muestra. */
const FACE = { x: 0.5, y: 0.45 };
const REST = 700;

/** Dos escenas de muestra, distintas a simple vista. */
function sample(after: boolean): HTMLCanvasElement {
    const canvas = h('canvas', { width: WIDTH, height: HEIGHT });
    const context = canvas.getContext('2d')!;
    const sky = context.createLinearGradient(0, 0, 0, HEIGHT);
    for (const [at, color] of after ? [[0, '#17324f'], [1, '#3f8f93']] as const : [[0, '#7c4a9e'], [0.6, '#f0805a'], [1, '#ffd27a']] as const) sky.addColorStop(at, color);
    context.fillStyle = sky;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    const disc = (x: number, y: number, radius: number, color: string) => { context.fillStyle = color; context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill(); };
    const hills = (base: number, height: number, color: string) => {
        context.fillStyle = color;
        context.beginPath();
        context.moveTo(0, HEIGHT);
        for (let x = 0; x <= WIDTH; x += 20) context.lineTo(x, base - Math.abs(Math.sin(x / 90 + base)) * height);
        context.lineTo(WIDTH, HEIGHT);
        context.fill();
    };
    if (after) {
        disc(490, 95, 42, '#f6edcf');
        hills(330, 130, '#12283d');
        return canvas;
    }
    disc(130, 215, 55, '#ffe9a0');
    hills(330, 70, '#5a2f68');
    disc(WIDTH * FACE.x, HEIGHT * FACE.y, 46, '#ffe3cc');
    context.fillStyle = '#2c2140';
    context.beginPath();
    context.arc(WIDTH * FACE.x, HEIGHT * FACE.y - 8, 50, Math.PI, 0);
    context.fill();
    context.beginPath();
    context.ellipse(WIDTH * FACE.x, HEIGHT + 20, 120, 155, 0, Math.PI, 0);
    context.fill();
    return canvas;
}

/** Una transición en pequeño. `show(t)`: de 0, la escena que se va, a 1, la que llega. */
function preview(effect: string, stays: boolean) {
    const before = sample(false);
    const after = sample(true);
    const over = h('div', { class: 'thumb__over' });
    const stage = h('div', { class: 'thumb__stage' }, after, over);
    const known = isScreenEffect(effect) || effect === 'black' || effect === 'white';
    const cover = known && !isPicture(effect as TransitionEffect);
    const curtain = known ? new Curtain(over) : null;
    let phase = '';

    /** Vestir el telón borra lo que lleva: solo al cambiar de mitad. */
    const enter = (next: string, dress: () => void) => { if (phase !== next) { phase = next; dress(); } };
    const show = (t: number): void => {
        if (stays) { over.replaceChildren(before); return; }
        if (!curtain) {
            if (!over.firstChild) over.append(before, ...effect === 'page' ? [h('div', { class: 'thumb__page' })] : []);
            if (effect === 'none') over.hidden = t >= 0.5;
            else if (effect === 'page') {
                const { x, flap } = pageFold(t);
                before.style.clipPath = `inset(0 ${Math.max(0, (1 - x) * 100)}% 0 0)`;
                Object.assign((over.lastChild as HTMLElement).style, { left: `${(x - flap) * 100}%`, width: `${flap * 100}%` });
            } else over.style.opacity = String(1 - applyEase(t, 'ease-in-out'));
            return;
        }
        if (cover) {
            const closing = t < 0.5;
            enter(closing ? 'close' : 'open', () => {
                stage.replaceChildren(closing ? before : after, over);
                curtain.dress({ effect: effect as TransitionEffect, at: closing ? FACE : undefined });
            });
            curtain.closing = closing;
            curtain.closed = closing ? t * 2 : 2 - t * 2;
        } else {
            enter('pass', () => curtain.dress({ effect: effect as TransitionEffect, at: FACE, picture: [before] }));
            curtain.closed = 1 - (effect === 'burn' ? applyEase(t, 'ease-in') : t);
        }
        curtain.apply();
    };
    const ms = effect === 'none' || stays ? 900 : effect === 'page' ? TIMING.page : !effect ? TIMING.background
        : effect === 'black' || effect === 'white' ? TIMING.sceneFade * 2 : TIMING[effect as 'iris'] * (cover ? 2 : 1);
    return { stage, show, ms, still: effect === 'none' ? 0 : effect === 'burn' ? 0.8 : cover ? 0.36 : 0.5 };
}

/** Resuelve con la elegida ('' es la normal) o null si se cierra. `empty`: cómo se llama la normal; `stays`: con ella no cambia el lugar. */
export function pickTransition(options: TransitionOption[], { current, empty, stays }: { current: string; empty: string; stays: boolean }): Promise<string | null> {
    let chosen: string | null = null;
    let stop = () => {};
    const card = ({ value, label }: TransitionOption) => {
        const { stage, show, ms, still } = preview(value, stays && !value);
        const [name, detail] = label.split(': ');
        const button = h('button', { type: 'button', class: 'transition', 'aria-pressed': String(value === current), 'data-value': value },
            h('span', { class: 'thumb', 'aria-hidden': 'true' }, stage), h('strong', {}, name), detail ? h('small', {}, detail[0].toUpperCase() + detail.slice(1)) : null);
        const play = () => {
            stop();
            const start = performance.now();
            let request = 0;
            const step = (now: number) => {
                show(Math.min(1, Math.max(0, (now - start) % (ms + REST * 2) - REST / 2) / ms));
                request = requestAnimationFrame(step);
            };
            request = requestAnimationFrame(step);
            stop = () => { cancelAnimationFrame(request); show(still); stop = () => {}; };
        };
        button.addEventListener('pointerenter', play);
        button.addEventListener('focus', play);
        button.addEventListener('pointerleave', () => stop());
        button.addEventListener('blur', () => stop());
        button.addEventListener('click', () => { chosen = value; dialog.close(); });
        return { button, still: () => show(still) };
    };
    const cards = [{ value: '', label: empty }, ...options].map(card);
    const dialog = h('dialog', { class: 'transitions', 'aria-label': 'Elegir transición' },
        h('header', {}, h('h2', {}, 'Transición'), h('p', { class: 'muted' }, 'Pasa por encima para verla.')),
        h('div', { class: 'transitions__grid' }, ...cards.map(({ button }) => button)));
    dialog.addEventListener('pointerdown', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', (event) => {
        event.stopPropagation();
        const buttons = cards.map(({ button }) => button);
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        // Cuántas caben por fila depende del ancho de la ventana.
        const columns = buttons.filter(({ offsetTop }) => offsetTop === buttons[0].offsetTop).length;
        const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
        if (!step) return;
        event.preventDefault();
        buttons[index + step]?.focus();
    });
    document.body.append(dialog);
    dialog.showModal();
    // Ya con tamaño: el telón se mide en píxeles.
    for (const { still } of cards) still();
    (cards.find(({ button }) => button.dataset.value === current) ?? cards[0]).button.focus();
    return new Promise((resolve) => dialog.addEventListener('close', () => { stop(); dialog.remove(); resolve(chosen); }));
}
