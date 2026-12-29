import { t } from '../core/i18n.ts';

/** 'cap01/scene_02.dan' → 'Capítulo 1 · Escena 2'. Otros nombres se embellecen. */
export function sceneLabel(file: string | null | undefined): string {
    return (file ?? '')
        .replace(/\.dan$/, '')
        .split('/')
        .filter(Boolean)
        .map((part) => {
            const chapter = part.match(/^cap_?0*(\d+)$/);
            if (chapter) return t('Capítulo {n}', { n: chapter[1] });
            const scene = part.match(/^scene_?0*(\d+)$/);
            if (scene) return t('Escena {n}', { n: scene[1] });
            const words = part.replace(/_/g, ' ');
            return t(words.charAt(0).toUpperCase() + words.slice(1));
        })
        .join(' · ');
}

/** 3725 → '1:02:05' · 65 → '01:05' */
export function playTimeLabel(totalSeconds: number): string {
    const two = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(totalSeconds / 3600);
    const rest  = `${two(Math.floor((totalSeconds % 3600) / 60))}:${two(Math.floor(totalSeconds % 60))}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
}
