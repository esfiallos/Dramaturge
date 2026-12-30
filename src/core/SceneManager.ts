// src/core/SceneManager.ts

import { TIMING } from '../modules/stage/presets.ts';
import type { Dramaturge } from './Engine.ts';
import type { Instruction, Transition } from './parser/Instruction.ts';
import type { KParser } from './parser/Parser.ts';

/**
 * Gestiona la carga y navegación entre escenas .dan.
 *
 * Responsabilidades:
 * - Descargar archivos .dan desde `/public/scripts/` via fetch
 * - Parsear el contenido y entregarlo al Engine
 * - Mantener una caché en memoria de instrucciones ya parseadas
 * - Echar el telón al navegar entre capítulos
 *
 * Convención de rutas:
 *   `'cap01/scene_02'` → fetch desde `/scripts/cap01/scene_02.dan`
 *
 * Integración con el Engine:
 *   `engine.sceneLoader = (target, transition) => sceneManager.goto(target, transition)`
 *
 * @example
 * const sceneManager = new SceneManager(engine, parser);
 * engine.sceneLoader = (target, transition) => sceneManager.goto(target, transition);
 * await sceneManager.start('cap01/scene_01');
 */
export class SceneManager {

    readonly #engine: Dramaturge;
    readonly #parser: KParser;
    readonly #scriptsBasePath: string;

    /**
     * Caché de instrucciones parseadas por target.
     * Evita re-fetchear y re-parsear escenas ya visitadas.
     */
    readonly #parsedInstructionsCache = new Map<string, Instruction[]>();

    /** Una escena no se pudo leer. Si responde true, se vuelve a intentar. */
    onLoadError: ((target: string) => Promise<boolean>) | null = null;

    constructor(engine: Dramaturge, parser: KParser, scriptsBasePath = `${import.meta.env.BASE_URL}scripts/`) {
        this.#engine          = engine;
        this.#parser          = parser;
        this.#scriptsBasePath = scriptsBasePath;
    }

    // ── API pública ────────────────────────────────────────────────────────

    /**
     * Carga la escena inicial y arranca la ejecución.
     * Llamar una sola vez desde `main.js` tras `renderer.init()`.
     * @param startTarget - ej: 'cap01/scene_01'
     */
    async start(startTarget: string): Promise<void> {
        console.log(`[SceneManager] Iniciando desde "${startTarget}".`);
        await this.#loadAndRun(startTarget);
    }

    /**
     * Cambia a otra escena, con telón opcional. No la ejecuta:
     * lo llama la instrucción `goto`, y el Engine continúa con el guion nuevo.
     * La escena se lee antes de tocar el escenario: si falla, la de ahora sigue intacta.
     *
     * @returns false si no se pudo cargar
     */
    async goto(target: string, transition: Transition | null = null): Promise<boolean> {
        console.log(`[SceneManager] goto → "${target}"${transition ? ` (${transition.effect})` : ''}.`);

        const run = this.#engine.run;
        while (!await this.#fetchAndParseIfNeeded(target)) {
            const again = run === this.#engine.run && await this.onLoadError?.(target);
            if (!again) return false;
        }
        // Mientras se leía, el jugador pudo salir de la partida.
        if (run !== this.#engine.run) return false;

        if (!transition) return this.loadOnly(target);

        const { renderer } = this.#engine;
        await renderer.coverScreen(transition);
        if (run !== this.#engine.run) return false;
        this.#engine.clearStage({ keepCover: true });
        await this.loadOnly(target);
        await renderer.pause(TIMING.sceneHold);
        // El telón se abre solo con lo primero que muestre la escena nueva.
        return true;
    }

    /**
     * Carga e instala el script en el Engine sin ejecutarlo.
     * Usar para "Continuar partida" — después llamar `engine.next()` manualmente.
     *
     * @returns true si se cargó correctamente
     */
    async loadOnly(target: string): Promise<boolean> {
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (!instructions) return false;

        this.#engine.state.currentFile = `${target}.dan`;
        await this.#engine.loadScript(instructions);
        return true;
    }

    /**
     * Precarga una escena en caché sin ejecutarla.
     * Útil para anticipar la escena siguiente mientras el jugador lee la actual.
     */
    async prefetch(target: string): Promise<void> {
        if (this.#parsedInstructionsCache.has(target)) return;
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (instructions) console.log(`[SceneManager] Precargado "${target}".`);
    }

    // ── Carga y ejecución ──────────────────────────────────────────────────

    async #loadAndRun(target: string): Promise<void> {
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (!instructions) return;

        this.#engine.state.currentFile = `${target}.dan`;
        await this.#engine.loadScript(instructions);
        await this.#engine.next();
    }

    /** Devuelve instrucciones desde caché o las descarga y parsea. */
    async #fetchAndParseIfNeeded(target: string): Promise<Instruction[] | null> {
        const cachedResult = this.#parsedInstructionsCache.get(target);
        if (cachedResult) return cachedResult;

        const rawScriptContent = await this.#fetchScriptFile(target);
        if (!rawScriptContent) return null;

        const parsedInstructions = this.#parser.parse(rawScriptContent);
        this.#parsedInstructionsCache.set(target, parsedInstructions);
        return parsedInstructions;
    }

    /** Descarga el archivo .dan del servidor. */
    async #fetchScriptFile(target: string): Promise<string | null> {
        const scriptUrl = `${this.#scriptsBasePath}${target}.dan`;

        try {
            const response = await fetch(scriptUrl);

            if (!response.ok) {
                if (response.status === 404) {
                    console.error(`[SceneManager] Script no encontrado: "${scriptUrl}"`);
                } else {
                    console.error(`[SceneManager] Error ${response.status} al cargar "${scriptUrl}"`);
                }
                return null;
            }

            return await response.text();

        } catch (networkError) {
            console.error(`[SceneManager] Error de red: "${scriptUrl}"`, (networkError as Error).message);
            return null;
        }
    }
}
