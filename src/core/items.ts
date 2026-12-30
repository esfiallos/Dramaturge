// src/core/items.ts — objetos que el jugador puede llevar.
//
// El catálogo es `public/items.json` y se edita en /dev/items.html. La partida solo
// guarda sus ID. Un objeto que no esté en el catálogo también vale: se ve con su ID.

import type { GameContent } from './content.ts';
import { t } from './i18n.ts';

export interface ItemData {
    /** El que nombra `set inventory.add` en el guion. */
    id: string;
    name: string;
    /** Lo que se lee al mirarlo. */
    text?: string;
    /** Desde `public/assets/`: `items/llave.png`. */
    image?: string;
}

/** 'llave_maestra' → 'Llave maestra' */
export function itemLabel(id: string): string {
    const text = id.replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Los objetos con lo que el jugador ve de ellos, en el mismo orden. */
export const lookUp = (ids: readonly string[], items: GameContent['items'] | undefined): Promise<ItemData[]> =>
    Promise.all(ids.map(async (id) => await items?.get(id) ?? { id, name: t(itemLabel(id)) }));
