// Lo que comparten las piezas de un mensaje cifrado: el signo señalado, lo anotado y cómo se lee.
// Tocar un signo en el mensaje lo señala en el disco, en el recuento y en el cuaderno, y al revés.

export class Desk {
    /** Signos distintos del mensaje, por orden de aparición. */
    readonly codes: readonly string[];
    readonly #guesses = new Map<string, string>();
    readonly #touched = new Set<string>();
    readonly #watchers: (() => void)[] = [];
    #current: string | null;
    /** Cómo se lee un signo con el disco; sin disco, nada. */
    reader: ((code: string) => string) | null = null;

    constructor(codes: Iterable<string> = []) {
        this.codes = [...new Set(codes)];
        this.#current = this.codes[0] ?? null;
    }

    get current(): string | null { return this.#current; }

    /** Lo anotado a mano va por delante del disco. */
    read(code: string): string {
        return this.#guesses.get(code) ?? this.reader?.(code) ?? '';
    }

    /** El jugador la ha tocado alguna vez. */
    wasTouched(code: string): boolean {
        return this.#touched.has(code);
    }

    guessOf(code: string): string | undefined {
        return this.#guesses.get(code);
    }

    /** Signos a los que se ha dado esa letra; con más de uno, algo no cuadra. */
    codesFor(letter: string): string[] {
        return this.codes.filter((code) => this.#guesses.get(code) === letter);
    }

    select(code: string): void {
        this.#current = code;
        this.#touched.add(code);
        this.changed();
    }

    /** Anota el signo señalado y pasa al siguiente que falte. */
    guess(letter: string): void {
        if (this.#current === null || !this.codes.includes(this.#current)) return;
        this.#guesses.set(this.#current, letter);
        const from = this.codes.indexOf(this.#current);
        this.#current = [...this.codes.slice(from + 1), ...this.codes.slice(0, from)].find((code) => !this.#guesses.has(code)) ?? this.#current;
        this.changed();
    }

    erase(): void {
        if (this.#current !== null) this.#guesses.delete(this.#current);
        this.changed();
    }

    eraseAll(): void {
        this.#guesses.clear();
        this.#current = this.codes[0] ?? null;
        this.changed();
    }

    /** Llama ahora y en cada cambio. */
    watch(paint: () => void): void {
        this.#watchers.push(paint);
        paint();
    }

    changed(): void {
        for (const paint of this.#watchers) paint();
    }
}
