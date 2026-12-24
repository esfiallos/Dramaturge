// dev/project.ts — lo que hay en el proyecto: personajes, acertijos, escenas y recursos.

import { db } from '../src/core/database/db.ts';
import { seedProductionDB } from '../src/core/database/seed.js';
import type { ProjectContent } from '../src/core/lang/content.ts';

const API = '/__taller';

export interface Project extends ProjectContent {
    /** Prefijo de los archivos de voz de cada personaje. */
    voicePrefixes: Record<string, string>;
    /** Imágenes que puede usar un acertijo, desde `public/assets/`. */
    images: string[];
}

export class ProjectError extends Error {
    constructor(message: string, readonly status: number, readonly data: { version?: string | null } = {}) {
        super(message);
    }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${API}${path}`, options);
    const data = await response.json().catch(() => ({ message: 'El servidor de desarrollo no responde.' }));
    if (!response.ok) throw new ProjectError(data.message, response.status, data);
    return data;
}

export async function loadProject(): Promise<Project> {
    const files = request<Omit<Project, 'actors' | 'voicePrefixes'>>('/content');
    await seedProductionDB(db);
    const characters = await db.characters.toArray();
    return {
        ...await files,
        actors: characters.map(({ id, name, poses }) => ({
            id, name, poses: (poses ?? []).filter((pose) => pose?.alias && pose.file).map(({ alias }) => alias),
        })),
        voicePrefixes: Object.fromEntries(characters.map(({ id, voicePrefix }) => [id, voicePrefix ?? ''])),
    };
}

export interface ProjectFile { text: string; version: string }

const at = (kind: string, path: string) => `/${kind}?path=${encodeURIComponent(path)}`;
const json = (method: string, body: object): RequestInit =>
    ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const openScene = (path: string) => request<ProjectFile>(at('scene', path));

/** `version`: la que se abrió, o null si es nueva. Falla con 409 si el archivo cambió. */
export const saveScene = (path: string, text: string, version: string | null) =>
    request<{ version: string }>(at('scene', path), json('PUT', { text, version }));

export const openPuzzle = (id: string) => request<ProjectFile>(at('puzzle', id));
export const savePuzzle = (id: string, text: string, version: string | null) =>
    request<{ version: string }>(at('puzzle', id), json('PUT', { text, version }));
export const deletePuzzle = (id: string, version: string) => request(at('puzzle', id), json('DELETE', { version }));
/** Escenas que usan el acertijo. */
export const puzzleUses = async (id: string) => (await request<{ scenes: string[] }>(at('puzzle-uses', id))).scenes;

/** Sube una imagen a `public/assets/puzzles/` y devuelve su ruta desde `public/assets/`. */
export const uploadImage = async (name: string, file: File) =>
    (await request<{ src: string }>(at('image', name), { method: 'PUT', body: file })).src;
