// tests/interface.test.ts — menús, paneles y tema de la novela, y las reglas de la página «Interfaz».

// @ts-expect-error — corre en Node; el proyecto no incluye sus tipos.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colorProblems, editButton, editPanel, editTheme, menusWith, moveButton, panelProblems, removePanel, togglePanelButton } from '../dev/interface/rules.ts';
import { arrangeMenu, type InterfaceData, MENUS, type MenuName } from '../src/core/interface.ts';
import { mapInterface } from '../src/core/texts.ts';
import { contrast, DEFAULT_COLORS, FONTS, mix, themeCss } from '../src/ui/theme.ts';

const tokens: string = readFileSync('src/ui/styles/tokens.css', 'utf8');
const ids = (name: MenuName, ui: InterfaceData) => arrangeMenu(name, ui).map(({ id }) => id);
const GLOSSARY: InterfaceData = { panels: [{ id: 'glosario', title: 'Glosario', blocks: [{ type: 'text', text: 'Hola' }] }] };

describe('Menús', () => {
    it('sin nada escrito salen como los trae el motor', () => {
        for (const name of ['title', 'pause', 'hud'] as const) {
            expect(ids(name, {})).toEqual(MENUS[name].map(({ id }) => id));
            expect(arrangeMenu(name, {}).some(({ hidden, renamed }) => hidden || renamed)).toBe(false);
        }
    });

    it('respeta el orden y coloca en su sitio lo que la novela no nombra', () => {
        expect(ids('hud', { menus: { hud: [{ id: 'pause' }, { id: 'back' }] } })).toEqual(['pause', 'back', 'backlog', 'inventory', 'auto', 'skip', 'save']);
    });

    it('ignora lo que no existe o se repite, y no deja ocultar lo imprescindible', () => {
        const menu = arrangeMenu('pause', { menus: { pause: [{ id: 'exit', hidden: true }, { id: 'exit' }, { id: 'volar' }, { id: 'panel:nada' }, { id: 'cast', hidden: true, label: 'Reparto' }] } });
        expect(menu).toHaveLength(MENUS.pause.length);
        expect(menu.find(({ id }) => id === 'exit')!.hidden).toBe(false);
        expect(menu.find(({ id }) => id === 'cast')).toMatchObject({ hidden: true, label: 'Reparto', renamed: true });
    });

    it('un panel pone su botón, con su título', () => {
        const ui = togglePanelButton(GLOSSARY, 'title', 'glosario', true);
        expect(ids('title', ui)).toEqual(['continue', 'new', 'load', 'story', 'gallery', 'panel:glosario', 'settings']);
        expect(arrangeMenu('title', ui).find(({ id }) => id === 'panel:glosario')).toMatchObject({ label: 'Glosario', renamed: true });
        expect(menusWith(ui, 'glosario')).toEqual(['title']);
        expect(togglePanelButton(ui, 'title', 'glosario', false)).toEqual(GLOSSARY);
    });

    it('mover y renombrar guarda el menú; volver a lo de antes lo olvida', () => {
        const moved = moveButton({}, 'hud', 'back', 1);
        expect(ids('hud', moved).slice(0, 2)).toEqual(['backlog', 'back']);
        expect(moveButton(moved, 'hud', 'back', -1)).toEqual({});
        expect(moveButton({}, 'hud', 'back', -1)).toEqual({});
        const named = editButton({}, 'pause', 'cast', { label: 'Reparto' });
        expect(arrangeMenu('pause', named).find(({ id }) => id === 'cast')!.label).toBe('Reparto');
        expect(editButton(named, 'pause', 'cast', { label: undefined })).toEqual({});
    });
});

describe('Paneles', () => {
    const known = { scenes: ['cap01/a'], flags: [], images: ['ui/mapa.png'] };

    it('avisa de lo que no se verá', () => {
        const ui: InterfaceData = { panels: [{ id: 'p', title: 'P', when: { scene: 'cap09/z' }, blocks: [{ type: 'image', image: 'ui/no.png' }, { type: 'link', panel: 'nada' }] }] };
        const problems = panelProblems(ui, ui.panels![0], known).join(' ');
        for (const text of ['cap09/z', 'Ningún botón', 'ui/no.png', 'ya no existe']) expect(problems).toContain(text);
        const fine = togglePanelButton(GLOSSARY, 'pause', 'glosario', true);
        expect(panelProblems(fine, fine.panels![0], known)).toEqual([]);
    });

    it('al eliminar uno se quitan los botones que llevan a él', () => {
        const both: InterfaceData = { panels: [...GLOSSARY.panels!, { id: 'mapa', title: 'Mapa', blocks: [{ type: 'link', panel: 'glosario' }] }] };
        const ui = togglePanelButton(togglePanelButton(both, 'pause', 'glosario', true), 'hud', 'glosario', true);
        expect(removePanel(ui, 'glosario')).toEqual({ panels: [{ id: 'mapa', title: 'Mapa', blocks: [] }] });
    });

    it('un panel vacío conserva su lista de partes', () => {
        expect(editPanel(GLOSSARY, 'glosario', { blocks: [], when: undefined }).panels).toEqual([{ id: 'glosario', title: 'Glosario', blocks: [] }]);
    });

    it('se traducen los textos y no los nombres internos', () => {
        const ui = togglePanelButton(GLOSSARY, 'pause', 'glosario', true);
        const seen: string[] = [];
        const mapped = mapInterface(ui, (text) => { seen.push(text); return text.toUpperCase(); });
        expect(seen).toEqual(['Glosario', 'Hola']);
        expect(mapped.panels![0]).toEqual({ id: 'glosario', title: 'GLOSARIO', blocks: [{ type: 'text', text: 'HOLA' }] });
    });
});

describe('Tema', () => {
    it('sin cambios no escribe nada, y los colores del motor son los de tokens.css', () => {
        expect(themeCss({}, 'https://x/')).toBe('');
        for (const [name, variable] of Object.entries({ paper: 'paper', ink: 'ink', wood: 'wood', trim: 'trim', accent: 'teal', primary: 'amber', night: 'night', slate: 'slate', red: 'text-red', blue: 'text-blue', gold: 'text-gold' })) {
            expect(tokens).toMatch(new RegExp(`--${variable}:\\s*${DEFAULT_COLORS[name as 'paper']};`));
        }
    });

    it('un color arrastra sus tonos y repinta los marcos', () => {
        const css = themeCss({ colors: { wood: '#204060' } }, 'https://x/');
        expect(css).toContain('--wood: #204060;');
        expect(css).toContain(`--wood-dark: ${mix('#204060', '#000000', .6)};`);
        expect(css).toContain(encodeURIComponent('stroke="#204060"'));
        expect(css).not.toContain('--night');
    });

    it('un botón claro lleva el texto oscuro', () => {
        const ink = /--btn-ink: (#\w+);/.exec(themeCss({ colors: { wood: '#e8dcc0' } }, ''))![1];
        expect(contrast(ink, '#e8dcc0')).toBeGreaterThan(4.5);
    });

    it('los marcos propios llevan su ruta completa, y el cuadro puede tener el suyo', () => {
        const css = themeCss({ art: { frame: { image: 'ui/marco.png', slice: 24 }, box: { image: 'ui/cuadro.png', slice: 30 } }, fonts: { body: "Lora'" } }, 'https://x/assets/');
        expect(css).toContain('--art-frame: url("https://x/assets/ui/marco.png"); --art-frame-slice: 24;');
        expect(css).toContain('#text-box { --art-frame: url("https://x/assets/ui/cuadro.png"); --art-frame-slice: 30; }');
        expect(css).toContain("--font-body: 'Lora', Georgia, serif;");
    });

    it('avisa si el texto no se lee, y quitar un color vuelve al del motor', () => {
        expect(colorProblems()).toEqual([]);
        expect(colorProblems({ paper: '#1f2a33', ink: '#e9efe8' })).toEqual([]);
        expect(colorProblems({ ink: '#e0d0c0' })).toHaveLength(1);
        expect(editTheme(editTheme({}, 'colors', { ink: '#000000' }), 'colors', { ink: undefined })).toEqual({});
    });
});

it('todas las letras que se pueden elegir van en el juego', () => {
    const files = Object.keys(import.meta.glob('../public/assets/fonts/*.woff2')).map((path) => path.replace(/^.*\//, ''));
    const css = readFileSync('src/ui/styles/fonts.css', 'utf8');
    for (const name of FONTS) expect(css).toContain(`font-family: '${name}'`);
    expect([...css.matchAll(/fonts\/([\w-]+\.woff2)/g)].map(([, file]) => file).sort()).toEqual(files.sort());
});
