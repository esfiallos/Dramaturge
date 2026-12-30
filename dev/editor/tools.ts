// dev/editor/tools.ts — todo lo que se puede poner en el guion: catálogo, búsqueda y favoritos.
// Los comandos salen de `commands.ts`: los nuevos aparecen aquí solos.

import { COMMANDS, commandFor, type Command } from '../../src/core/lang/commands.ts';
import type { Statement } from '../../src/core/parser/Parser.ts';
import type { IconName } from '../../src/ui/icons.ts';
import { commandIcon, GROUPS } from './toolbar.ts';

export interface Tool {
    id: string;
    label: string;
    help: string;
    group: string;
    icon: IconName;
    /** Sin comando: abre algo del editor. */
    command?: Command;
    /** Otras palabras por las que se busca. */
    words: string;
}

/** Cómo lo llamaría quien no conoce el nombre. */
const WORDS: Record<string, string> = {
    dialogue: 'hablar decir', narrate: 'narrador texto', show: 'aparece llega', hide: 'desaparece se va', move: 'caminar girar escala',
    background: 'lugar cambiar', motion: 'animado viento barco', wait: 'esperar silencio', flash: 'rayo relámpago', vignette: 'viñeta tensión',
    weather: 'lluvia nieve niebla tormenta brasas partículas tiempo', 'text-mode': 'nvl novela libro pantalla completa', page: 'nvl limpiar',
    splat: 'salpicadura', mood: 'sentimiento ambiente', filter: 'color sepia blanco y negro gris tinte noche recuerdo glitch', video: 'cinemática película opening mp4 webm',
    custom: 'extensión plugin run especial',
    picture: 'CG imagen pantalla completa galería dibujo', 'picture-hide': 'CG imagen', cg: 'galería imagen CG', zoom: 'acercar alejar primer plano', pan: 'mover paneo',
    roll: 'girar ladear', shake: 'terremoto golpe sacudida', music: 'canción banda sonora bgm', sound: 'efecto ruido se',
    puzzle: 'puzzle enigma', choice: 'decisión opciones ramas', flag: 'variable marca flag', 'if-flag': 'condición variable marca flag',
    'if-item': 'condición inventario', 'if-score': 'condición puntaje', 'item-add': 'inventario conseguir', 'item-remove': 'inventario perder',
    'if-test': 'condición and or not varias combinar monedas', elif: 'elif sino caso condición', add: 'variable contador sumar restar confianza', count: 'score coins puntaje gastar',
    input: 'escribir nombre texto pedir teclado',
    coins: 'dinero pista premio coins',
    goto: 'saltar cambiar capítulo', parallel: 'mientras simultáneo', act: 'capítulo', ending: 'terminar fin', title: 'separador sección', note: 'comentario',
};

const optionsOf = ({ fields }: Command) => fields.flatMap(({ options }) => options ?? []).map(({ label, value }) => `${label} ${value}`).join(' ');

const ofGroup = (group: string): Tool[] => COMMANDS.filter((command) => !command.hidden && command.group === group).map((command) => ({
    id: command.id, label: command.label, help: command.help, group, icon: commandIcon(command), command, words: `${WORDS[command.id] ?? ''} ${optionsOf(command)}`,
}));

/** En el orden en que se enseñan. */
export const TOOLS: Tool[] = GROUPS.flatMap(({ id }) => [
    ...(id === 'actor' ? [{ id: 'cast', label: 'Reparto', help: 'Elegir quién participa en la escena.', group: id, icon: 'people' as const, words: 'personajes elenco pawn' }] : []),
    ...ofGroup(id),
    ...(id === 'text' ? [{ id: 'voice', label: 'Voz', help: 'Poner voz al diálogo del cursor, o al último antes de él.', group: id, icon: 'mic' as const, words: 'doblaje grabar audio' }] : []),
]);
export const toolOf = (id: string) => TOOLS.find((tool) => tool.id === id);

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Cuántas veces sale cada herramienta en la escena. */
export function usedIn(statements: Statement[]): Map<string, number> {
    const used = new Map<string, number>();
    for (const { instruction } of statements) {
        const id = commandFor(instruction)?.id;
        if (id && toolOf(id)) used.set(id, (used.get(id) ?? 0) + 1);
    }
    return used;
}

const TOP = 6;
/** Lo que más se usa en la escena. */
export const mostUsed = (used: ReadonlyMap<string, number>): Tool[] =>
    [...used].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([id]) => toolOf(id)!);

/**
 * Herramientas que cumplen todas las palabras, por nombre, por lo que hacen o por sus opciones.
 * Primero las que se llaman así; a igualdad, las que ya usa la escena.
 */
export function findTools(query: string, used: ReadonlyMap<string, number> = new Map()): Tool[] {
    const wanted = plain(query).trim();
    if (!wanted) return TOOLS;
    const words = wanted.split(/\s+/);
    const rank = ({ id, label, help, group, words: more }: Tool): number => {
        const name = plain(label);
        if (name.startsWith(wanted) || id.startsWith(wanted)) return 0;
        if (name.includes(wanted)) return 1;
        // Al principio de una palabra: «sal» no es «universal».
        const inside = (text: string) => { const all = ` ${plain(text).replace(/[^\p{L}\d]+/gu, ' ')}`; return words.every((word) => all.includes(` ${word}`)); };
        if (inside(`${label} ${help}`)) return 2;
        return inside(`${label} ${help} ${more} ${GROUPS.find((candidate) => candidate.id === group)!.label}`) ? 3 : 4;
    };
    return TOOLS.map((tool) => ({ tool, rank: rank(tool) })).filter((found) => found.rank < 4)
        .sort((a, b) => a.rank - b.rank || (used.get(b.tool.id) ?? 0) - (used.get(a.tool.id) ?? 0)).map(({ tool }) => tool);
}

// ─── Favoritos ────────────────────────────────────────────────────────────────

const FAVORITES = 'dan_favorites';
const FIRST = ['dialogue', 'narrate', 'show', 'hide', 'background', 'music', 'sound', 'choice', 'goto'];

/** Los de la barra, en el orden del catálogo. */
export function favorites(): Tool[] {
    let ids: unknown = null;
    try { ids = JSON.parse(localStorage.getItem(FAVORITES) ?? 'null'); } catch { /* dañado: los de fábrica */ }
    const chosen = Array.isArray(ids) ? ids : FIRST;
    return TOOLS.filter(({ id }) => chosen.includes(id));
}

export function toggleFavorite(id: string): void {
    const ids = favorites().map((tool) => tool.id);
    localStorage.setItem(FAVORITES, JSON.stringify(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));
}
