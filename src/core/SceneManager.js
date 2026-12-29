// src/core/SceneManager.js

import { TIMING } from '../modules/stage/presets.ts';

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

    /** @type {import('./Engine.ts').Dramaturge} */
    #engine;

    /** @type {import('./parser/Parser.ts').KParser} */
    #parser;

    /** @type {string} */
    #scriptsBasePath;

    /**
     * Caché de instrucciones parseadas por target.
     * Evita re-fetchear y re-parsear escenas ya visitadas.
     * @type {Map<string, object[]>}
     */
    #parsedInstructionsCache = new Map();

    /**
     * Una escena no se pudo leer. Si responde true, se vuelve a intentar.
     * @type {((target: string) => Promise<boolean>) | null}
     */
    onLoadError = null;

    /**
     * @param {import('./Engine.ts').Dramaturge}      engine
     * @param {import('./parser/Parser.ts').KParser}  parser
     * @param {string} [scriptsBasePath]
     */
    constructor(engine, parser, scriptsBasePath = `${import.meta.env.BASE_URL}scripts/`) {
        this.#engine          = engine;
        this.#parser          = parser;
        this.#scriptsBasePath = scriptsBasePath;
    }

    // ── API pública ────────────────────────────────────────────────────────

    /**
     * Carga la escena inicial y arranca la ejecución.
     * Llamar una sola vez desde `main.js` tras `renderer.init()`.
     * @param {string} startTarget - ej: 'cap01/scene_01'
     */
    async start(startTarget) {
        console.log(`[SceneManager] Iniciando desde "${startTarget}".`);
        await this.#loadAndRun(startTarget);
    }

    /**
     * Cambia a otra escena, con telón opcional. No la ejecuta:
     * lo llama la instrucción `goto`, y el Engine continúa con el guion nuevo.
     *
     * @param {string}                   target
     * La escena se lee antes de tocar el escenario: si falla, la de ahora sigue intacta.
     *
     * @param {import('./parser/Instruction.ts').Transition | null} [transition]
     * @returns {Promise<boolean>} false si no se pudo cargar
     */
    async goto(target, transition = null) {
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
     * @param   {string}           target
     * @returns {Promise<boolean>} — true si se cargó correctamente
     */
    async loadOnly(target) {
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (!instructions) return false;

        this.#engine.state.currentFile = `${target}.dan`;
        await this.#engine.loadScript(instructions);
        return true;
    }

    /**
     * Precarga una escena en caché sin ejecutarla.
     * Útil para anticipar la escena siguiente mientras el jugador lee la actual.
     * @param {string} target
     */
    async prefetch(target) {
        if (this.#parsedInstructionsCache.has(target)) return;
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (instructions) console.log(`[SceneManager] Precargado "${target}".`);
    }

    // ── Carga y ejecución ──────────────────────────────────────────────────

    /** @param {string} target */
    async #loadAndRun(target) {
        const instructions = await this.#fetchAndParseIfNeeded(target);
        if (!instructions) return;

        this.#engine.state.currentFile = `${target}.dan`;
        await this.#engine.loadScript(instructions);
        await this.#engine.next();
    }

    /**
     * Devuelve instrucciones desde caché o las descarga y parsea.
     * @param   {string} target
     * @returns {Promise<object[]|null>}
     */
    async #fetchAndParseIfNeeded(target) {
        const cachedResult = this.#parsedInstructionsCache.get(target);
        if (cachedResult) return cachedResult;

        const rawScriptContent = await this.#fetchScriptFile(target);
        if (!rawScriptContent) return null;

        const parsedInstructions = this.#parser.parse(rawScriptContent);
        this.#parsedInstructionsCache.set(target, parsedInstructions);
        return parsedInstructions;
    }

    /**
     * Descarga el archivo .dan del servidor.
     * @param   {string}        target
     * @returns {Promise<string|null>}
     */
    async #fetchScriptFile(target) {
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
            console.error(`[SceneManager] Error de red: "${scriptUrl}"`, networkError.message);
            return null;
        }
    }
}
