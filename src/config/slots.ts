// src/config/slots.ts — ranuras de guardado. Para tener más, basta con cambiar el número.

import { t } from '../core/i18n.ts';
import type { SaveSlotId } from '../core/State.ts';

const MANUAL_SLOTS = 12;

/** Las que elige el jugador; el autoguardado lo escribe el juego. */
export const MANUAL_SLOT_IDS: readonly SaveSlotId[] =
    Array.from({ length: MANUAL_SLOTS }, (_, index) => `slot_${index + 1}` as const);

/** Todas, en el orden en que se muestran. */
export const SLOT_IDS: readonly SaveSlotId[] = ['autosave', ...MANUAL_SLOT_IDS];

export const slotName = (id: SaveSlotId): string =>
    id === 'autosave' ? t('Autoguardado') : t('Ranura {n}', { n: id.slice('slot_'.length) });
