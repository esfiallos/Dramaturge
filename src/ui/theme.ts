// src/ui/theme.ts — viste la interfaz con los colores, letras y marcos de la novela.
//
// La novela elige pocos colores y aquí se calculan los demás. Los marcos son
// dibujos: se vuelven a pintar con esos colores.

import type { Art, ArtName, ColorName, FontRole, InterfaceData, Theme } from '../core/interface.ts';
import card from './styles/art/card.svg?raw';
import frame from './styles/art/frame.svg?raw';
import plaque from './styles/art/plaque.svg?raw';
import ticketGold from './styles/art/ticket-gold.svg?raw';
import ticket from './styles/art/ticket.svg?raw';

/** Los del motor. Los mismos que en tokens.css. */
export const DEFAULT_COLORS: Record<ColorName, string> = {
    paper: '#fdf5e4', ink: '#3a2436', wood: '#7a4b59', trim: '#e0b06a', accent: '#2f8a88', primary: '#f2b04c',
    night: '#2c2140', slate: '#1b3640', red: '#b3202e', blue: '#1f5fa8', gold: '#8a5c00',
};
export const DEFAULT_FONTS: Record<FontRole, string> = { display: 'Almendra', body: 'Alegreya', ui: 'Alegreya Sans' };
/** Letras que se pueden elegir; se cargan de Google Fonts. Otra cualquiera vale si está instalada o la trae el CSS propio. */
export const FONTS = ['Almendra', 'Alegreya', 'Alegreya Sans', 'Cinzel', 'Cormorant Garamond', 'Crimson Pro', 'EB Garamond', 'IM Fell English',
    'Inter', 'Lora', 'Merriweather', 'Noto Sans', 'Noto Serif', 'Nunito', 'Playfair Display', 'Quicksand', 'Special Elite', 'VT323'];
const FALLBACK: Record<FontRole, string> = { display: 'Georgia, serif', body: 'Georgia, serif', ui: "'Segoe UI', sans-serif" };

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
/** Mezcla dos colores: `amount` es cuánto queda del primero. */
export const mix = (a: string, b: string, amount: number): string => {
    const other = channels(b);
    return `#${channels(a).map((value, i) => Math.round(value * amount + other[i] * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
};
const luminance = (hex: string) => {
    const [r, g, b] = channels(hex).map((value) => value / 255).map((value) => (value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4));
    return .2126 * r + .7152 * g + .0722 * b;
};
/** De 1 (iguales) a 21. Un texto se lee bien desde 4,5. */
export function contrast(a: string, b: string): number {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + .05) / (dark + .05);
}

const WHITE = '#ffffff';
const BLACK = '#000000';
const CREAM = '#fff3dc';
/** El texto que mejor se lee sobre un color. */
const inkOn = (color: string, dark: string) => (contrast(CREAM, color) >= contrast(dark, color) ? CREAM : dark);

const drawing = (svg: string, colors: Record<string, string>) =>
    `url("data:image/svg+xml,${encodeURIComponent(Object.entries(colors).reduce((text, [from, to]) => text.replaceAll(from, to), svg.trim()))}")`;

const isDark = (paper: string) => luminance(paper) < .2;
/** Los elegidos y los del motor. Sobre papel oscuro, los colores del texto se aclaran. */
export const allColors = (chosen: Partial<Record<ColorName, string>>): Record<ColorName, string> => ({
    ...DEFAULT_COLORS,
    ...(isDark(chosen.paper ?? DEFAULT_COLORS.paper) && { red: '#ff9a9d', blue: '#9cc8ff', gold: '#ecc766' }),
    ...chosen,
});

/** Solo lo que cambia: sin colores propios, manda tokens.css tal cual. */
function colorVariables(chosen: Partial<Record<ColorName, string>>): Record<string, string> {
    const c = allColors(chosen);
    const has = (...names: ColorName[]) => names.some((name) => chosen[name]);
    const dark = isDark(c.paper);
    return {
        ...(has('paper', 'ink', 'wood') && {
            '--paper': c.paper, '--paper-light': mix(c.paper, WHITE, dark ? .92 : .55), '--paper-deep': mix(c.paper, c.wood, .86), '--line': mix(c.paper, c.wood, .66),
            '--ink': c.ink, '--ink-soft': mix(c.ink, c.paper, .68),
        }),
        ...(has('wood', 'ink') && {
            '--wood': c.wood, '--wood-dark': mix(c.wood, BLACK, .6), '--btn-top': mix(c.wood, WHITE, .87), '--btn-bottom': mix(c.wood, BLACK, .89),
            '--btn-ink': inkOn(c.wood, mix(c.wood, BLACK, .2)),
        }),
        ...(has('trim') && { '--trim': c.trim }),
        ...(has('accent', 'paper') && {
            '--teal': c.accent, '--teal-ink': mix(c.accent, dark ? WHITE : BLACK, .72), '--teal-wash': mix(c.accent, c.paper, .15),
        }),
        ...(has('primary', 'ink') && { '--amber': c.primary, '--amber-light': mix(c.primary, WHITE, .8), '--primary-ink': inkOn(c.primary, contrast(c.ink, CREAM) > 4 ? c.ink : DEFAULT_COLORS.ink) }),
        ...(has('night') && { '--night': c.night, '--night-ink': inkOn(c.night, DEFAULT_COLORS.ink), '--backdrop': mix(c.night, WHITE, .93) }),
        ...(has('slate') && { '--slate': c.slate, '--slate-deep': mix(c.slate, BLACK, .63) }),
        ...(has('red', 'paper') && { '--text-red': c.red }), ...(has('blue', 'paper') && { '--text-blue': c.blue }), ...(has('gold', 'paper') && { '--text-gold': c.gold }),
        ...(has('paper', 'wood', 'trim') && {
            '--art-frame': drawing(frame, { '#fdf5e4': c.paper, '#6b4150': c.wood, '#dba85a': c.trim }),
            '--art-card': drawing(card, { '#fdf5e4': c.paper, '#7d2236': c.wood, '#c98b3c': c.trim }),
        }),
        ...(has('wood', 'trim') && {
            '--art-plaque': drawing(plaque, { '#94606a': mix(c.wood, WHITE, .85), '#7a4b59': c.wood, '#5f3a4a': mix(c.wood, BLACK, .78), '#3f2536': mix(c.wood, BLACK, .5), '#e0b06a': c.trim }),
        }),
        ...(has('slate') && { '--art-ticket': drawing(ticket, { '#1b3640': c.slate }) }),
        ...(has('slate', 'primary') && { '--art-ticket-gold': drawing(ticketGold, { '#1b3640': c.slate, '#f2b04c': c.primary }) }),
    };
}

const quoted = (name: string) => `'${name.replace(/['\\]/g, '')}'`;
/** `base`: carpeta de los recursos. Tiene que ser absoluta: dentro de una variable, una ruta relativa no vale. */
const artVariables = (name: 'frame' | 'plaque', { image, slice }: Art, base: string) =>
    ({ [`--art-${name}`]: `url("${encodeURI(base + image)}")`, [`--art-${name}-slice`]: String(slice) });

const rule = (selector: string, variables: Record<string, string>) => {
    const lines = Object.entries(variables).map(([name, value]) => `${name}: ${value};`);
    return lines.length ? `${selector} { ${lines.join(' ')} }\n` : '';
};

/** El CSS del tema. Vacío si la novela no cambia nada. */
export function themeCss({ colors = {}, fonts = {}, art = {} }: Theme, base: string): string {
    const given = (name: ArtName) => (art[name]?.image ? art[name] : undefined);
    const [frameArt, boxArt, plaqueArt] = [given('frame'), given('box'), given('plaque')];
    return rule(':root', {
        ...colorVariables(colors),
        ...Object.fromEntries((Object.keys(fonts) as FontRole[]).filter((role) => fonts[role])
            .map((role) => [`--font-${role}`, `${quoted(fonts[role]!)}, ${FALLBACK[role]}`])),
        ...(frameArt && artVariables('frame', frameArt, base)),
        ...(plaqueArt && artVariables('plaque', plaqueArt, base)),
    }) + rule('#text-box', boxArt ? artVariables('frame', boxArt, base) : {});
}

/** Viste la página. Hay que llamarlo antes de enseñar nada. */
export function applyInterface({ theme = {}, css = '' }: InterfaceData): void {
    const loaded = Object.values(DEFAULT_FONTS);
    const wanted = [...new Set(Object.values(theme.fonts ?? {}))].filter((name) => FONTS.includes(name) && !loaded.includes(name));
    if (wanted.length) {
        const families = wanted.map((name) => `family=${encodeURIComponent(name).replace(/%20/g, '+')}`).join('&');
        document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${families}&display=swap` }));
    }
    const text = themeCss(theme, new URL(`${import.meta.env.BASE_URL}assets/`, location.href).href) + css;
    if (text) document.head.append(Object.assign(document.createElement('style'), { textContent: text }));
}
