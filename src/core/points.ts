// src/core/points.ts — los puntos de los acertijos y las monedas de pista, con el nombre que les da la novela.

import { t } from './i18n.ts';
import type { PointNames } from './interface.ts';

function named(count: number, { one, many }: PointNames): string | null {
    const name = count === 1 ? one || many : many || one;
    return name ? `${count} ${name}` : null;
}

/** `18 estrellas`. Sin nombre propio, «puntos». */
export const pointsText = (count: number, names: PointNames = {}): string =>
    named(count, names) ?? (count === 1 ? t('1 punto') : t('{n} puntos', { n: count }));

/** `3 botones`. Sin nombre propio, «monedas». */
export const coinsText = (count: number, names: PointNames = {}): string =>
    named(count, names) ?? (count === 1 ? t('1 moneda') : t('{n} monedas', { n: count }));
