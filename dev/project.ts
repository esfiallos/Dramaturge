// dev/project.ts — lo que hay en el proyecto: personajes, acertijos, escenas y recursos.

import { db } from '../src/core/database/db.ts';
import { seedProductionDB } from '../src/core/database/seed.js';
import type { ProjectContent } from '../src/core/lang/content.ts';

const API = '/__taller';

export interface Project extends ProjectContent {
    /** Prefijo de los archivos de voz de cada personaje. */
    voicePrefixes: Record<string, string>;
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
    const files = request<Pick<ProjectContent, 'scenes' | 'backgrounds' | 'music' | 'sounds'>>('/content');
    await seedProductionDB(db);
    const [characters, puzzles] = await Promise.all([db.characters.toArray(), db.puzzles.toArray()]);
    return {
        ...await files,
        actors: characters.map(({ id, name, poses }) => ({
            id, name, poses: (poses ?? []).filter((pose) => pose?.alias && pose.file).map(({ alias }) => alias),
        })),
        puzzles: puzzles.map(({ puzzleId, title }) => ({ id: puzzleId, title })),
        voicePrefixes: Object.fromEntries(characters.map(({ id, voicePrefix }) => [id, voicePrefix ?? ''])),
    };
}

export interface SceneFile { text: string; version: string }

export const openScene = (path: string) => request<SceneFile>(`/scene?path=${encodeURIComponent(path)}`);

/** `version`: la que se abrió, o null si es nueva. Falla con 409 si el archivo cambió. */
export const saveScene = (path: string, text: string, version: string | null) =>
    request<{ version: string }>(`/scene?path=${encodeURIComponent(path)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, version }),
    });
