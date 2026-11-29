// src/modules/PuzzleSystem.js
//
// RESPONSABILIDADES:
//   - Cargar datos del puzzle desde Dexie
//   - Renderizar el overlay de UI según el tipo
//   - Resolver la Promise con true/false cuando el jugador responde
//
// TIPOS SOPORTADOS:
//   MULTIPLE_CHOICE — el jugador elige entre opciones
//   FREE_TEXT       — el jugador escribe una respuesta
//   INVENTORY       — pasa automáticamente si el jugador tiene el ítem requerido
//
// CONTRATO DE DATOS EN DEXIE (tabla: puzzles):
//   {
//     puzzleId:     string,   PK — ej: 'P01'
//     type:         'MULTIPLE_CHOICE' | 'FREE_TEXT' | 'INVENTORY',
//     title:        string,   — título visible al jugador
//     description:  string,   — enunciado del puzzle
//     score?:       number,   — puntos que suma al resolverlo (opcional, 0 por defecto)
//
//     // Solo MULTIPLE_CHOICE:
//     options:      string[], — lista de opciones
//     answer:       number,   — índice de la opción correcta (0-based)
//
//     // Solo FREE_TEXT:
//     answer:       string,   — respuesta correcta (comparación case-insensitive, trim)
//
//     // Solo INVENTORY:
//     requiredItem: string,   — itemKey que debe estar en el inventario
//   }
//
// INYECCIÓN EN EL ENGINE (en main.js / lab.js):
//   engine.puzzleResolver = (id) => puzzleSystem.open(id);

/** Duración máxima de espera del fundido del overlay (la transición CSS es de 350 ms). */
const OVERLAY_FADE_FALLBACK_MS = 450;

export class PuzzleSystem {

    /**
     * @param {object}    db    - Instancia de Dexie
     * @param {import('../core/State.ts').GameState} state - Estado del juego (para verificar inventario)
     */
    constructor(db, state) {
        this.db    = db;
        this.state = state;

        // Referencias DOM del overlay — deben existir en el HTML
        this._overlay     = document.getElementById('puzzle-overlay');
        this._titleEl     = document.getElementById('puzzle-title');
        this._descEl      = document.getElementById('puzzle-desc');
        this._interaction = document.getElementById('puzzle-interaction');

        if (!this._overlay) {
            console.error('[PuzzleSystem] #puzzle-overlay no encontrado en el DOM.');
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // API PÚBLICA
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Abre el puzzle y resuelve con `{ passed, score }`.
     * `score` son los puntos del campo `score` del puzzle si se resolvió, o 0.
     * Esta función es la que se inyecta como engine.puzzleResolver.
     * @param   {string} puzzleId
     * @returns {Promise<import('../core/InstructionExecutor.ts').PuzzleResult>}
     */
    async open(puzzleId) {
        const data = await this.db.puzzles.get(puzzleId);

        if (!data) {
            console.error(`[PuzzleSystem] Puzzle "${puzzleId}" no encontrado en DB.`);
            return { passed: false, score: 0 };
        }

        const passed = await this._play(data);
        return { passed, score: passed ? (Number(data.score) || 0) : 0 };
    }

    /**
     * @param   {object} data
     * @returns {Promise<boolean>}
     */
    async _play(data) {
        console.log(`[PuzzleSystem] Abriendo puzzle "${data.puzzleId}" tipo ${data.type}.`);

        // INVENTORY se resuelve sin mostrar UI — verificación silenciosa
        if (data.type === 'INVENTORY') {
            return this._resolveInventory(data);
        }

        // Los otros tipos muestran el overlay y esperan la respuesta del jugador
        return new Promise((resolve) => {
            this._show(data, resolve);
        });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // RENDER DEL OVERLAY
    // ─────────────────────────────────────────────────────────────────────────

    _show(data, resolve) {
        // Rellenar encabezado
        this._titleEl.innerText = data.title       ?? '';
        this._descEl.innerText  = data.description ?? '';
        this._interaction.innerHTML = '';

        // Renderizar la interacción según el tipo
        if (data.type === 'MULTIPLE_CHOICE') {
            this._renderMultipleChoice(data, resolve);
        } else if (data.type === 'FREE_TEXT') {
            this._renderFreeText(data, resolve);
        }

        this._overlay.classList.add('active');
    }

    /**
     * Oculta el overlay y resuelve cuando termina su fundido (CSS, ~350 ms).
     * Así el texto de acierto/fallo no empieza a escribirse tapado (DRM-133).
     * @returns {Promise<void>}
     */
    _hide() {
        this._overlay.classList.remove('active');

        return new Promise((resolve) => {
            const finish = () => {
                clearTimeout(fallback);
                this._overlay.removeEventListener('transitionend', onTransitionEnd);
                this._interaction.innerHTML = '';
                resolve();
            };
            /** @param {TransitionEvent} event */
            const onTransitionEnd = (event) => {
                if (event.target === this._overlay && event.propertyName === 'opacity') finish();
            };
            // Por si no hay transición (CSS cambiado, pestaña oculta…)
            const fallback = setTimeout(finish, OVERLAY_FADE_FALLBACK_MS);
            this._overlay.addEventListener('transitionend', onTransitionEnd);
        });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TIPOS DE PUZZLE
    // ─────────────────────────────────────────────────────────────────────────

    _renderMultipleChoice(data, resolve) {
        data.options.forEach((opt, i) => {
            const btn = document.createElement('button');
            btn.className   = 'puzzle-btn';
            btn.textContent = opt;
            btn.addEventListener('click', () => {
                const passed = i === data.answer;
                this._showResult(passed, () => {
                    this._hide().then(() => resolve(passed));
                });
            });
            this._interaction.appendChild(btn);
        });
    }

    _renderFreeText(data, resolve) {
        const input = document.createElement('input');
        input.type        = 'text';
        input.className   = 'puzzle-input';
        input.placeholder = 'Escribe tu respuesta...';
        input.autocomplete = 'off';

        const btn = document.createElement('button');
        btn.className   = 'puzzle-btn puzzle-btn--confirm';
        btn.textContent = 'Confirmar';

        const validate = () => {
            const passed = input.value.trim().toLowerCase() === String(data.answer).trim().toLowerCase();
            this._showResult(passed, () => {
                this._hide().then(() => resolve(passed));
            });
        };

        btn.addEventListener('click', validate);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') validate();
        });

        this._interaction.appendChild(input);
        this._interaction.appendChild(btn);

        // Focus automático para que el jugador pueda escribir de inmediato
        setTimeout(() => input.focus(), 50);
    }

    _resolveInventory(data) {
        const passed = this.state.hasItem(data.requiredItem);
        console.log(`[PuzzleSystem] Inventario: requiere "${data.requiredItem}" → ${passed ? 'PASS' : 'FAIL'}`);
        return passed;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // FEEDBACK DE RESULTADO
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Muestra el resultado (✓ / ✗) brevemente antes de cerrar el overlay.
     * @param {boolean}  passed
     * @param {() => void} onContinue - Llamado cuando el jugador hace clic en Continuar
     */
    _showResult(passed, onContinue) {
        this._interaction.innerHTML = '';

        const result = document.createElement('div');
        result.className = `puzzle-result ${passed ? 'puzzle-result--pass' : 'puzzle-result--fail'}`;
        result.innerHTML = passed
            ? '<span class="result-icon">✓</span><span>Correcto</span>'
            : '<span class="result-icon">✗</span><span>Incorrecto</span>';

        const btn = document.createElement('button');
        btn.className   = 'puzzle-btn puzzle-btn--continue';
        btn.textContent = 'Continuar';
        btn.addEventListener('click', onContinue);

        this._interaction.appendChild(result);
        this._interaction.appendChild(btn);
    }
}