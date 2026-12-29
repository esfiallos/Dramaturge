// src/ui/components/menu.ts — los botones de un menú, como los haya ordenado la novela.

import { t } from '../../core/i18n.ts';
import { arrangeMenu, type InterfaceData, type MenuName, panelOf } from '../../core/interface.ts';
import { iconButton } from './sheet.ts';

export interface Menu {
    /** Los que no están ocultos, en orden. */
    buttons: HTMLButtonElement[];
    /** Un botón del motor, esté o no en el menú. */
    button(id: string): HTMLButtonElement;
    /** Enseña los botones de los paneles que ya se pueden abrir. */
    showPanels(isOpen: (panel: string) => boolean): void;
}

/** @param className de cada botón; sin ella, la normal según su importancia */
export function createMenu(name: MenuName, ui: InterfaceData, actions: Record<string, () => void>, onPanel: (panel: string) => void, className?: string): Menu {
    const all = arrangeMenu(name, ui).map((item) => {
        const panel = panelOf(item.id);
        // El texto que pone la novela ya llega traducido.
        const label = item.renamed ? item.label : t(item.label);
        const button = iconButton(item.icon, label, panel === null ? actions[item.id] : () => onPanel(panel), className ?? (item.style ? `btn btn--${item.style}` : 'btn'));
        return { ...item, panel, button };
    });
    return {
        buttons: all.filter(({ hidden }) => !hidden).map(({ button }) => button),
        button: (id) => all.find((item) => item.id === id)!.button,
        showPanels: (isOpen) => { for (const { panel, button } of all) if (panel !== null) button.hidden = !isOpen(panel); },
    };
}
