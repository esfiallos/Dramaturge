// src/ui/ScreenManager.ts
//
// Garantiza que las pantallas no se interfieran: solo la de arriba de la pila
// es visible e interactiva. Las demás quedan `inert` (sin clics, sin foco).

export type ScreenName = 'title' | 'game' | 'puzzle' | 'verdict' | 'pause' | 'slots' | 'settings' | 'backlog' | 'gallery' | 'inventory' | 'cast' | 'story' | 'panel';

/** Contrato de toda pantalla. */
export interface Screen {
    readonly name: ScreenName;
    readonly root: HTMLElement;
}

export class ScreenManager {
    readonly #host: HTMLElement;
    readonly #screens = new Map<ScreenName, Screen>();
    #stack: ScreenName[] = [];

    constructor(host: HTMLElement) {
        this.#host = host;
    }

    register(...screens: Screen[]): void {
        for (const screen of screens) {
            screen.root.classList.add('screen', `screen--${screen.name}`);
            screen.root.tabIndex = -1;
            screen.root.inert = true;
            this.#screens.set(screen.name, screen);
            this.#host.appendChild(screen.root);
        }
    }

    /** Pantalla visible, o null antes del arranque. */
    get current(): ScreenName | null {
        return this.#stack.at(-1) ?? null;
    }

    /** Pantalla base: `title` o `game`. */
    get base(): ScreenName | null {
        return this.#stack[0] ?? null;
    }

    /** Cambia de pantalla descartando las anteriores. */
    replace(name: ScreenName): void {
        this.#stack = [name];
        this.#apply();
    }

    /** Abre una pantalla encima; `back()` vuelve a la anterior. */
    open(name: ScreenName): void {
        if (this.current === name) return;
        this.#stack.push(name);
        this.#apply();
    }

    has(name: ScreenName): boolean {
        return this.#stack.includes(name);
    }

    /** Coloca una pantalla justo encima de otra, por debajo de lo que haya abierto (p. ej. la pausa). */
    insert(name: ScreenName, above: ScreenName): void {
        if (this.has(name)) return;
        this.#stack.splice(this.#stack.indexOf(above) + 1, 0, name);
        this.#apply();
    }

    /** Quita pantallas de cualquier punto de la pila. */
    remove(...names: ScreenName[]): void {
        const stack = this.#stack.filter((name) => !names.includes(name));
        if (stack.length === this.#stack.length) return;
        this.#stack = stack;
        this.#apply();
    }

    /** @returns false si no hay pantalla a la que volver */
    back(): boolean {
        if (this.#stack.length < 2) return false;
        this.#stack.pop();
        this.#apply();
        return true;
    }

    #apply(): void {
        for (const [name, screen] of this.#screens) {
            screen.root.inert = name !== this.current;
        }
        const root = this.current && this.#screens.get(this.current)!.root;
        if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    }
}
