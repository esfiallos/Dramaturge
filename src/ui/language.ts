// src/ui/language.ts — en qué idioma se juega: qué idiomas ofrece la novela, cuál toca y sus textos.
//
// `public/languages.json` dice en qué idioma se escribió la novela y a cuáles se
// ha traducido; `public/lang/<id>.json`, los textos de cada uno. Los de la interfaz
// ya vienen en inglés con el motor; la novela puede cambiarlos.

import { type Dictionary, useLanguage } from '../core/i18n.ts';

export interface Language { id: string; name: string }
export interface Languages {
    /** El idioma en que se escribió. */
    source: Language;
    /** Traducciones que se ofrecen al jugador. */
    languages: Language[];
}

export const NO_LANGUAGES: Languages = { source: { id: 'es', name: 'Español' }, languages: [] };
/** El idioma en que están escritos los textos del motor. */
const ENGINE_LANGUAGE = 'es';
/** Traducciones de la interfaz que trae el motor. */
export const ENGINE_TEXTS: Record<string, () => Promise<{ default: Dictionary }>> = { en: () => import('./lang/en.ts') };

const STORAGE_KEY = 'dramaturge.language';

/** El que eligió el jugador; si no, el primero de su navegador que haya; si no, el original. */
export function pickLanguage({ source, languages }: Languages, chosen: string | null, preferred: readonly string[]): string {
    const ids = [source.id, ...languages.map(({ id }) => id)];
    if (chosen && ids.includes(chosen)) return chosen;
    const base = (id: string) => id.toLowerCase().split('-')[0];
    for (const wanted of preferred) {
        const found = ids.find((id) => id.toLowerCase() === wanted.toLowerCase()) ?? ids.find((id) => base(id) === base(wanted));
        if (found) return found;
    }
    return source.id;
}

const readJson = async <T>(file: string): Promise<T | null> => {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}${file}`);
        return response.ok ? await response.json() : null;
    } catch {
        return null; // sin archivo o sin conexión: se juega en el idioma original
    }
};

/** Prepara los textos antes de crear la interfaz. Devuelve los idiomas entre los que se puede elegir. */
export async function loadLanguage(): Promise<Language[]> {
    const file = await readJson<Languages>('languages.json') ?? NO_LANGUAGES;
    let chosen: string | null = null;
    try { chosen = localStorage.getItem(STORAGE_KEY); } catch { /* almacenamiento bloqueado */ }
    const id = pickLanguage(file, chosen, navigator.languages);
    const [engine, novel] = await Promise.all([
        id === ENGINE_LANGUAGE ? null : ENGINE_TEXTS[id]?.(),
        id === file.source.id ? null : readJson<Dictionary>(`lang/${id}.json`),
    ]);
    // Un texto sin traducir en la novela no debe tapar el que trae el motor.
    const written = Object.fromEntries(Object.entries(novel ?? {}).filter(([, text]) => text));
    useLanguage(id, { ...engine?.default, ...written });
    document.documentElement.lang = id;
    return [file.source, ...file.languages];
}

export function saveLanguage(id: string): void {
    try { localStorage.setItem(STORAGE_KEY, id); } catch { /* dura solo esta sesión */ }
}

// ─── Volver a la partida tras recargar ────────────────────────────────────────

const RESUME_KEY = 'dramaturge.resume';
/** Cambiar de idioma recarga la página: se deja dicho si hay que volver a la partida. */
export function restart(resume: boolean): void {
    try { if (resume) sessionStorage.setItem(RESUME_KEY, '1'); } catch { /* volverá a la portada */ }
    location.reload();
}
export function takeResume(): boolean {
    try {
        const resume = sessionStorage.getItem(RESUME_KEY) === '1';
        sessionStorage.removeItem(RESUME_KEY);
        return resume;
    } catch {
        return false;
    }
}
