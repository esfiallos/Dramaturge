# Contribuir a Dramaturge

Antes de empezar, lee esto — es corto y evita trabajo innecesario.

---

## Lo primero: abre un Issue

**Antes de escribir una línea de código**, abre un Issue describiendo lo que propones.
Para bugs incluye pasos de reproducción. Para features, explica el caso de uso concreto.

Espera confirmación antes de implementar. El proyecto tiene una dirección técnica
definida — algunos cambios no encajan aunque sean correctos técnicamente.

La única excepción son correcciones de documentación obvias. Esas puedes mandarlas
directamente como PR.

---

## Setup

```bash
git clone https://github.com/tu-usuario/dramaturge
cd dramaturge
npm install
npm run dev        # editor en /dev/editor.html, juego en localhost:5173/
npm test           # suite de tests con Vitest
npm run test:watch # modo watch para desarrollo
```

La DB se puebla automáticamente en el primer arranque desde `seed.js`.

---

## Qué PRs se aceptan

### Sin Issue previo
- Correcciones de documentación
- Bugs con reproducción clara y fix acotado
- Mejoras a las herramientas de desarrollo (`/dev/`)
- Nuevas instrucciones Koedan siguiendo el patrón de tres archivos
- Nuevos tests

### Requieren Issue y confirmación
- Nuevos tipos de puzzle
- Cambios al schema de la DB
- Cambios al sistema de audio
- Cambios al ciclo de avance de `Engine.ts` o `InstructionExecutor.ts`
- Cambios de diseño visual

### No se aceptan
- Frameworks en el motor (React, Vue, Svelte…)
- Migración a TypeScript sin coordinación previa
- Cambios de paleta, fuentes o layout del juego
- Dependencias nuevas sin discusión previa

---

## Añadir una instrucción al lenguaje Koedan

Siempre son exactamente **cuatro archivos**, en este orden:

```
src/core/parser/Instruction.ts    ← interfaz de la instrucción + añadirla a la unión
src/core/parser/Grammar.ts        ← regex con named groups (?<nombre>)
src/core/parser/Parser.ts         ← regla en PARSE_RULES
src/core/InstructionExecutor.ts   ← handler en #handlers + método privado
```

Si falta el handler, `npm run typecheck` falla: `#handlers` está tipado con
`InstructionHandlers`, que exige uno por cada tipo de la unión.

Ejemplo completo para una instrucción hipotética `fx rain`:

**Instruction.ts:**
```ts
/** `fx rain heavy 2s` */
export interface FxRainInstruction extends Base<'FX_RAIN'> {
    intensity: 'light' | 'heavy';
    duration?: string;
}
// …y añadir `| FxRainInstruction` a ExecutableInstruction
```

**Grammar.ts:**
```ts
FX_RAIN: /^fx\s+rain\s+(?<intensity>light|heavy)(?:\s+(?<duration>\d+(?:\.\d+)?(?:s|ms)))?/,
```

**Parser.ts** (los campos en el mismo orden que los grupos del regex):
```ts
rule('FX_RAIN', KDN_GRAMMAR.FX_RAIN, g => ({
    intensity: g.intensity as 'light' | 'heavy', duration: g.duration,
})),
```

**InstructionExecutor.ts — en `#handlers`:**
```js
FX_RAIN: async (instruction) => {
    await this.#renderer.fxRain(instruction.intensity, instruction.duration);
    await this.#hooks.advance();
},
```

Si la instrucción cambia el lenguaje → actualizar `docs/KOEDAN.md` en el mismo PR.

---

## La regla más importante del executor

Cada handler de `InstructionExecutor` (el mapa `#handlers`) debe terminar de
**exactamente una** de estas formas:

```js
await this.#hooks.advance();        // ejecutar la instrucción siguiente
this.#hooks.setBlocked(true);       // bloqueante: el avance llega con el clic
return { jump: index };             // salto condicional: Engine lo aplica
```

**Nunca llamar `engine.next()`** desde el executor — el re-entrancy guard
lo descartará silenciosamente y el juego se quedará colgado en esa instrucción
sin ningún error visible en consola. Es el bug más difícil de diagnosticar.

Para instrucciones bloqueantes (diálogo, narración, puzzle), el handler
llama `hooks.setBlocked(true)` y NO llama `advance()` — la reanudación
ocurre cuando el jugador hace clic y `engine.next()` se llama desde fuera.

```js
// Patrón correcto para instrucción bloqueante:
async #handleDialogue(instruction) {
    this.#hooks.setBlocked(true);
    await this.#renderer.typewriter(name, text, () => {
        this.#hooks.setBlocked(false);
        this.#hooks.onTextComplete();  // ← esto programa el siguiente avance
    });
    // No hay hooks.advance() aquí — el avance viene del clic del jugador
}
```

---

## Tests

El proyecto usa **Vitest**. Los tests viven en `tests/` y el CI los ejecuta en cada PR.

```bash
npm test             # una pasada
npm run test:watch   # modo watch
```

Hoy existe `tests/integration.test.js`: carga scripts `.dan` reales con el
Parser, el Engine y el InstructionExecutor de verdad, y mockea Renderer, Audio,
DB y SceneManager. Para cubrir una instrucción nueva, reutilizar
`createTestEngine()` y `runScript()`:

```js
it('fx rain llama renderer.fxRain con los parámetros correctos', async () => {
    const { engine, renderer } = createTestEngine();
    await runScript(engine, 'fx rain heavy 2s');
    expect(renderer.fxRain).toHaveBeenCalledWith('heavy', 2000);
});
```

Si el renderer gana un método nuevo, añadirlo a `createMockRenderer()`.

---

## Añadir una pantalla

Cada pantalla vive en `src/ui/screens/<nombre>/` con su `.ts` y su `.css`, e
implementa la interfaz `Screen` de `ScreenManager.ts` (`name` y `root`).

1. Crear la carpeta y la clase. El constructor recibe callbacks (`onBack`, …)
2. Empezar todas las reglas CSS por `.screen--<nombre>`
3. Crearla y registrarla en el constructor de `App` (`this.#screens.register(...)`)
4. Abrirla desde `App` con `this.#screens.open('<nombre>')`

Una pantalla no importa ni busca en el DOM a otra: avisa a `App` con sus callbacks.

---

## Modificar la base de datos

Si el cambio añade o modifica una tabla, **siempre añadir `version(N+1)`**.
Nunca modificar una versión ya publicada.

```js
// Correcto — nueva versión
db.version(4).stores({
    characters: 'id, name',
    puzzles:    'puzzleId, type',
    saves:      'slotId, savedAt',
    gallery:    'id, unlockedAt',
    nueva:      'id, campo',
});
```

---

## Sistema de animaciones en Renderer

Hay tres casos. Cada efecto nuevo va en el que le corresponde:

```
¿Objeto PixiJS? (Sprite, Container, stage)   → app.ticker.add(tick)
¿Elemento DOM con transición?                 → element.animate().finished
¿Texto carácter a carácter?                  → requestAnimationFrame
```

Las curvas de easing están centralizadas en el objeto `EASING` al inicio
de `Renderer.js`. Usar esas curvas — no definir nuevas inline.

---

## Convenciones de código

| Elemento | Convención | Ejemplo |
|---|---|---|
| Clases | `PascalCase` | `AudioManager`, `InstructionExecutor` |
| Campos privados | `#camelCase` | `#db`, `#handlers`, `#twRafId` |
| Métodos privados | `#camelCase` | `#advance()`, `#evaluateCondition()` |
| Constantes de módulo | `UPPER_SNAKE` | `FADE_MS`, `EASING`, `SLOT_X` |
| Tipos de instrucción Koedan | `UPPER_SNAKE` | `SPRITE_SHOW`, `BG_CHANGE` |

Sin frameworks. Los módulos nuevos de `src/` se escriben en TypeScript. DOM puro en motor y herramientas dev.

---

## Formato de commits

```
feat(executor): añadir instrucción fx_rain
fix(renderer): fxFlash no resuelve si CSS deshabilitado
docs(koedan): documentar sintaxis de fx_rain
refactor(engine): extraer #onTextLineComplete
test(executor): añadir casos para FX_RAIN
```

`tipo(módulo): descripción en minúsculas`. Tipos: `feat` `fix` `docs` `refactor` `test`.

Un commit por cambio lógico. Un PR por feature — no mezclar cambios no relacionados.

---

## Abrir el PR

- Rama desde `main`: `feat/fx-rain`, `fix/renderer-flash`, `docs/arquitectura`
- Rellena el template — especialmente "Cómo probarlo"
- Si toca el lenguaje → actualizar `docs/KOEDAN.md` en el mismo PR
- Si toca el workflow de assets → actualizar `docs/WORKFLOW.md` en el mismo PR
- `npm test` en verde (el CI lo exige)
- Si añade tabla o modifica schema → versión incrementada en `db.ts`

---

## Documentación de referencia

Antes de tocar código, leer lo que corresponda:

- [`docs/KOEDAN.md`](docs/KOEDAN.md) — lenguaje de scripting completo
- [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) — módulos, flujo, sistema de animaciones
- [`docs/WORKFLOW.md`](docs/WORKFLOW.md) — assets, personajes, seed
- [`docs/PRD.md`](docs/PRD.md) — requisitos del producto
- [`docs/BACKLOG.md`](docs/BACKLOG.md) — backlog y sprints