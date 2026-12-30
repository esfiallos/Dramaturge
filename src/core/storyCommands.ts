// src/core/storyCommands.ts — comandos propios de la novela: `run nombre datos`.
//
// Se registran desde `src/extensions/` y el motor los ejecuta sin conocerlos.
// Guía: docs/EXTENSIONES.md.

import type { FlagValue } from './State.ts';

/** Lo único que un comando puede tocar de la partida y de la escena. */
export interface CommandTools {
    /** Capa vacía sobre la escena y bajo el texto. Se quita sola al acabar el comando. */
    layer: HTMLElement;
    /** Se corta si el jugador hace clic, salta texto o sale: lo que se esté viendo debe acabar ya. */
    signal: AbortSignal;
    getFlag(key: string): FlagValue | undefined;
    setFlag(key: string, value: FlagValue): void;
    hasItem(item: string): boolean;
    /** Un sonido de `assets/audio/se/`. */
    playSound(name: string, volume?: number): void;
}

export interface StoryCommand {
    /** Nombre en el editor. */
    label: string;
    /** Una frase: qué verá el jugador. */
    help: string;
    /** Qué datos admite: `[veces] [color]`. */
    usage?: string;
    /** Si devuelve una promesa, la historia espera a que acabe. */
    run(args: string[], tools: CommandTools): void | Promise<unknown>;
}

const commands = new Map<string, StoryCommand>();

/** @param name letras sin tilde, números y `_`, sin empezar por número */
export function registerCommand(name: string, command: StoryCommand): void {
    if (!/^[a-zA-Z_]\w*$/.test(name)) throw new Error(`Comando propio "${name}": usa letras sin tilde, números y _.`);
    if (commands.has(name)) throw new Error(`El comando propio "${name}" ya existe.`);
    commands.set(name, command);
}

export const storyCommand = (name: string) => commands.get(name);
export const storyCommands = () => [...commands].map(([name, command]) => ({ name, ...command }));

/** `3 "rojo oscuro"` → ['3', 'rojo oscuro'] */
export const splitArgs = (args = ''): string[] =>
    [...args.matchAll(/"((?:[^"\\]|\\.)*)"|\S+/g)].map(([whole, quoted]) => (quoted === undefined ? whole : quoted.replace(/\\(["\\])/g, '$1')));
