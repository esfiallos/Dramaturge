// src/core/interface.ts — cómo quiere la novela sus menús, sus paneles y su aspecto.
//
// Está en `public/interface.json` y se edita en /dev/interface.html. Todo es
// opcional: lo que no diga se ve como viene en el motor. Puro: sin DOM.

import type { IconName } from '../ui/icons.ts';
import type { TitleCondition } from './titles.ts';

export interface InterfaceData {
    theme?: Theme;
    menus?: Partial<Record<MenuName, MenuItem[]>>;
    /** Pantallas propias de la novela: glosario, mapa, diario… */
    panels?: PanelData[];
    /** Cómo se llaman los puntos de los acertijos. */
    points?: PointNames;
    /** Cómo se llaman las monedas con las que se abren pistas. */
    coins?: PointNames;
    /** CSS propio. Va el último, así que manda sobre todo. */
    css?: string;
}

export interface PointNames {
    /** `1 estrella` */
    one?: string;
    /** `20 estrellas` */
    many?: string;
}

// ─── Aspecto ──────────────────────────────────────────────────────────────────

export type ColorName = 'paper' | 'ink' | 'wood' | 'trim' | 'accent' | 'primary' | 'night' | 'slate' | 'red' | 'blue' | 'gold';
export type FontRole = 'display' | 'body' | 'ui';
export type ArtName = 'frame' | 'box' | 'plaque';

export interface Theme {
    /** `#rrggbb`. Los tonos que derivan de cada uno se calculan. */
    colors?: Partial<Record<ColorName, string>>;
    /** Nombre de la letra. */
    fonts?: Partial<Record<FontRole, string>>;
    /** Imágenes que sustituyen a los marcos del motor. */
    art?: Partial<Record<ArtName, Art>>;
}
export interface Art {
    /** Desde `public/assets/`. */
    image: string;
    /** Píxeles del borde de la imagen que no se estiran. */
    slice: number;
}

// ─── Menús ────────────────────────────────────────────────────────────────────

export type MenuName = 'title' | 'pause' | 'hud';
export interface MenuItem {
    /** Botón del motor, o `panel:<id>` para abrir un panel propio. */
    id: string;
    /** Otro texto para el botón. */
    label?: string;
    hidden?: boolean;
}
export interface MenuButton {
    id: string;
    label: string;
    icon: IconName;
    style?: 'primary' | 'quiet';
    /** Sin él no se podría jugar: no se puede ocultar. */
    required?: boolean;
}

export const MENUS: Record<MenuName, MenuButton[]> = {
    title: [
        { id: 'continue', label: 'Continuar', icon: 'play', style: 'primary', required: true },
        { id: 'new', label: 'Nueva partida', icon: 'plus', required: true },
        { id: 'load', label: 'Cargar partida', icon: 'folder' },
        { id: 'story', label: 'Historia', icon: 'tapestry' },
        { id: 'gallery', label: 'Galería', icon: 'image' },
        { id: 'settings', label: 'Ajustes', icon: 'gear', required: true },
    ],
    pause: [
        { id: 'resume', label: 'Continuar', icon: 'play', style: 'primary', required: true },
        { id: 'save', label: 'Guardar partida', icon: 'save' },
        { id: 'load', label: 'Cargar partida', icon: 'folder' },
        { id: 'inventory', label: 'Objetos', icon: 'bag' },
        { id: 'cast', label: 'Personajes', icon: 'people' },
        { id: 'story', label: 'Historia', icon: 'tapestry' },
        { id: 'backlog', label: 'Historial', icon: 'book' },
        { id: 'settings', label: 'Ajustes', icon: 'gear', required: true },
        { id: 'exit', label: 'Volver al inicio', icon: 'home', style: 'quiet', required: true },
    ],
    hud: [
        { id: 'back', label: 'Atrás', icon: 'prev' },
        { id: 'backlog', label: 'Historial', icon: 'book' },
        { id: 'inventory', label: 'Objetos', icon: 'bag' },
        { id: 'auto', label: 'Auto', icon: 'auto' },
        { id: 'skip', label: 'Saltar', icon: 'skip' },
        { id: 'save', label: 'Guardar', icon: 'save' },
        { id: 'pause', label: 'Pausa', icon: 'pause', required: true },
    ],
};

export interface ArrangedButton extends MenuButton {
    hidden: boolean;
    /** El texto lo ha puesto la novela; si no, es el del motor. */
    renamed: boolean;
}

const PANEL = 'panel:';
export const panelButton = (id: string) => PANEL + id;
/** El panel que abre el botón, o null si es del motor. */
export const panelOf = (id: string): string | null => (id.startsWith(PANEL) ? id.slice(PANEL.length) : null);

/** Los botones de un menú en el orden de la novela. Lo que no nombre, como un botón nuevo del motor, sale en su sitio de siempre. */
export function arrangeMenu(name: MenuName, { menus, panels = [] }: InterfaceData): ArrangedButton[] {
    const defaults = MENUS[name];
    const arranged: ArrangedButton[] = [];
    for (const { id, label, hidden } of menus?.[name] ?? []) {
        if (arranged.some((other) => other.id === id)) continue;
        const panel = panels.find((item) => panelButton(item.id) === id);
        const button = defaults.find((item) => item.id === id)
            ?? (panel && { id, label: panel.title, icon: panel.icon ?? 'book' });
        if (button) arranged.push({ ...button, label: label || button.label, renamed: Boolean(label || panel), hidden: Boolean(hidden && !button.required) });
    }
    defaults.forEach((button, index) => {
        if (arranged.some(({ id }) => id === button.id)) return;
        const before = arranged.findIndex(({ id }) => id === defaults[index - 1]?.id);
        arranged.splice(index ? before + 1 : 0, 0, { ...button, hidden: false, renamed: false });
    });
    return arranged;
}

// ─── Paneles ──────────────────────────────────────────────────────────────────

/** Cada parte puede esperar su momento con `when`: hasta entonces no se ve. */
export type PanelBlock = { when?: TitleCondition } & (
    | { type: 'heading'; text: string }
    | { type: 'text'; text: string }
    | { type: 'image'; image: string; alt?: string }
    /** Botón que lleva a otro panel. */
    | { type: 'link'; panel: string; text?: string });

export interface PanelData {
    id: string;
    title: string;
    icon?: IconName;
    /** Hasta entonces su botón no aparece. */
    when?: TitleCondition;
    blocks: PanelBlock[];
}

/** Si el archivo falla, el juego sigue con la interfaz del motor. */
export async function loadInterface(): Promise<InterfaceData> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}interface.json`);
        if (!response.ok) throw new Error('No se pudo leer public/interface.json.');
        return await response.json();
    } catch (error) {
        console.error('[Interfaz]', error);
        return {};
    }
}
