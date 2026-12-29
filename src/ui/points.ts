// src/ui/points.ts — los puntos de los acertijos, con el nombre que les da la novela.

import { t } from '../core/i18n.ts';
import type { PointNames } from '../core/interface.ts';

/** `18 estrellas`. Sin nombre propio, «puntos». */
export function pointsText(count: number, { one, many }: PointNames = {}): string {
    const name = count === 1 ? one || many : many || one;
    if (name) return `${count} ${name}`;
    return count === 1 ? t('1 punto') : t('{n} puntos', { n: count });
}
