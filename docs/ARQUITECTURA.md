# Arquitectura de Dramaturge

---

## Diagrama de módulos

```
main.js
├── Renderer          → PixiJS v8 (canvas) + DOM overlays + WAAPI
├── AudioManager      → 3 canales Howler.js + ducking
├── Parser            → Table-Driven, produce array de instrucciones
├── State             → flags, inventory, audioSettings, highWaterMark
├── SaveManager       → Dexie v4 encapsulado + JSON export/import
├── Dramaturge        ← Engine — gestiona CUÁNDO avanzar
│   ├── engine.#executor      = InstructionExecutor
│   ├── engine.puzzleResolver = callback → PuzzleSystem
│   └── engine.sceneLoader    = callback → SceneManager
├── InstructionExecutor → gestiona CÓMO ejecutar cada instrucción
│   └── #evaluateCondition() privado para if/else
├── NOVEL (novel.ts)  → datos de la novela: título, primera escena, acompañante de acertijos
├── PuzzleSystem      → reglas: respuesta, intentos, puntos. Dibuja a través de PuzzleView
├── SceneManager      → fetch .dan + caché de instrucciones parseadas
└── App               → flujo entre pantallas · teclado · guardar y cargar
    ├── ScreenManager → pila de pantallas, solo la superior visible
    ├── PuzzleFlow    → implementa PuzzleView con las pantallas puzzle y verdict
    ├── pantallas: title, game, puzzle, verdict, pause, slots, settings, backlog, gallery
    └── componentes: Modal, Toast, Loading
```

---

## Separación de responsabilidades — Engine vs InstructionExecutor

Esta es la decisión arquitectónica central. Antes todo vivía en Engine;
ahora hay dos clases con responsabilidades distintas:

```
Engine (Dramaturge)
  — Sabe CUÁNDO avanzar
  — Gestiona: currentIndex, highWaterMark, autoMode, skipMode
  — Gestiona: autosave, modos de lectura, re-entrancy guard
  — Expone: API pública (next, reset, loadScript, toggleAutoMode…)
  — NO sabe cómo ejecutar una instrucción individual

InstructionExecutor
  — Sabe CÓMO ejecutar cada instrucción
  — Gestiona: personajes cargados, slots ocupados, backlog
  — Contiene: #handlers, un handler por tipo de instrucción (exhaustivo por tipos)
  — NO sabe cuándo avanzar — llama hooks.advance(), o devuelve { jump } en saltos
```

La comunicación entre ambos es exclusivamente a través de `EngineHooks`, una
interfaz de `src/core/EngineHooks.ts`. Ese archivo define también los puertos
`EngineRenderer` y `EngineAudio`: la parte del Renderer y del AudioManager que
usan Engine e InstructionExecutor.

```ts
// Engine construye este objeto y lo pasa al executor en el constructor
{
    getState:          () => this.state,
    getSkipMode:       () => this.skipMode,
    getPuzzleResolver: () => this.puzzleResolver,
    getSceneLoader:    () => this.sceneLoader,
    advance:           () => this.#advance(),      // ejecutar instrucción siguiente
    setBlocked:        (b) => { this.isBlocked = b; },
    onTextComplete:    () => this.#onTextLineComplete(),
}
```

Los saltos condicionales no usan un hook: `dispatch()` devuelve `{ jump: index }`
y Engine fija `currentIndex` y continúa.

Si hace falta un nuevo punto de comunicación entre ambos módulos,
se añade a la interfaz `EngineHooks` y al objeto que construye Engine;
si falta en uno de los dos, no compila.

---

## Flujo de ejecución normal

```
App.start()
  └─ muestra la portada; «Continuar» solo aparece si hay partidas

[Usuario clic "Nueva Partida"]
  └─ engine.reset()             ← limpia state, executor, backlog
  └─ SceneManager.start('cap01/scene_01')
       └─ fetch('/scripts/cap01/scene_01.dan')
       └─ parser.parse(raw) → instrucciones[]
       └─ engine.loadScript(instrucciones)
       └─ engine.next()

[engine.next() — InputGate → re-entrancy guard → #advance()]
  └─ instruction = instructions[currentIndex++]
  └─ renderer.activateInstantMode() si skip activo y texto ya visto
  └─ executor.dispatch(instruction)       ← #handlers[instruction.type]
       ├─ instrucción no-bloqueante → hooks.advance()   ← encadena
       ├─ instrucción bloqueante    → hooks.setBlocked(true) → espera
       └─ salto condicional         → return { jump: index }

[hooks.advance() o salto aplicado por Engine]
  └─ engine.#advance() — ciclo vuelve al inicio

[Texto termina — hooks.onTextComplete()]
  └─ engine.#onTextLineComplete()
       └─ actualiza highWaterMark (instrucciones leídas en la escena; se reinicia en cada goto)
       └─ programa autosave (debounce 2500ms)
       └─ si autoMode → programa siguiente avance
       └─ si skipMode → avanza o para en highWaterMark
```

---

## Regla de bloqueo del engine

| Instrucción | Bloquea | Se desbloquea con |
|---|---|---|
| `DIALOGUE` | ✅ | Clic del usuario |
| `NARRATE` | ✅ | Clic del usuario |
| `WAIT` | ✅ | Timeout automático (omitido en skip) |
| `PUZZLE` | ✅ | Resolución + clic |
| `FX_SHAKE` | ✅ | Ticker — fin de animación |
| `FX_FLASH` | ✅ | WAAPI — fin de animación |
| `FX_VIGNETTE` | ❌ | No bloquea |
| Todos los demás | ❌ | hooks.advance() automático |

---

## Re-entrancy guard

`next()` público tiene un guard `#isAdvancing` que descarta llamadas
mientras el engine está procesando. Esto previene que dos clics rápidos
dupliquen el avance.

Los métodos internos siempre usan `#advance()` o `hooks.advance()`,
nunca `next()` — esto es válido tanto para Engine como para InstructionExecutor.

El InputGate en `main.js` añade un cooldown de 60ms adicional.

---

## InstructionExecutor — dispatch

`dispatch(instruction)` busca el handler de `instruction.type` en `#handlers`,
un objeto con un handler por tipo de instrucción. Leer `#handlers` = saber todas
las instrucciones que existen.

`#handlers` está tipado con `InstructionHandlers` (de `parser/Instruction.ts`):
cada handler recibe la instrucción concreta de su tipo, y si un tipo de la unión
`Instruction` no tiene handler, el typecheck falla.

Cada handler termina de una de estas formas, sin excepciones:
- `await this.#hooks.advance()` — ejecutar la instrucción siguiente
- `this.#hooks.setBlocked(true)` — instrucción bloqueante; el avance llega con el clic
- `return { jump: index }` — salto condicional; Engine lo aplica

Si un handler no hace ninguna, el engine se cuelga silenciosamente.
Es el bug más probable al añadir una instrucción nueva.

---

## Evaluación de condiciones

`InstructionExecutor.#evaluateCondition(condition)` evalúa `IF_FLAG`
(operadores `== != > < >= <=`, con conversión a tipo nativo), `IF_SCORE` e
`IF_INVENTORY`. Un tipo de `Condition` sin evaluar no compila.
Lee el estado a través de `hooks.getState()`. Hoy solo se prueba
indirectamente, desde los tests de integración.

> Pendiente (DRM-034): extraer un `ConditionEvaluator` puro
> (`evaluate(condition, state) → boolean`) con tests de tabla propios,
> al añadir `and` / `or` / `not`.

---

## Parser — Table-Driven pattern

`PARSE_RULES` en `Parser.ts` es un array de reglas creadas con
`rule(type, regex, fields)`. `fields` convierte los grupos del regex en los campos
de la instrucción, y TypeScript comprueba que coincidan con su interfaz en
`Instruction.ts`. `parse()` nunca se modifica — solo se añaden reglas.

El parser hace dos pases:
1. **Match** — recorre líneas y aplica `PARSE_RULES`, produciendo `MatchedInstruction[]`
2. **resolveBlocks** — convierte `IF/ELSE/ENDIF` en `COND_JUMP` y `JUMP` con índices absolutos

El resultado final es `Instruction[]`: una unión discriminada por `type`.

Para añadir una instrucción nueva al lenguaje siempre son exactamente cuatro archivos
(ejemplo completo en `CONTRIBUTING.md`):

```
Instruction.ts         ← interfaz + añadirla a la unión
Grammar.ts             ← regex con named groups (?<nombre>)
Parser.ts              ← rule('NUEVA', KDN_GRAMMAR.NUEVA, g => ({ … }))
InstructionExecutor.ts ← handler en #handlers (si falta, no compila)
```

El orden en `PARSE_RULES` importa. `INVENTORY_ADD` y `INVENTORY_REMOVE`
van antes que `SET_FLAG` porque ambas empiezan con `set`.

---

## SaveManager — encapsulamiento de Dexie

SaveManager es la única clase que sabe que existe Dexie e IndexedDB.
Ningún módulo externo accede a `db` directamente.

```js
// API pública — nombres de dominio, no de tabla
saveManager.save(state, slotId)
saveManager.load(slotId)
saveManager.deleteSlot(slotId)
saveManager.listUnlockedCGs()   // ← encapsula db.gallery
saveManager.exportToFile(state)
saveManager.importFromFile()
```

Si la persistencia migra de IndexedDB a otra solución, solo cambia
SaveManager. El resto del proyecto no se entera.

---

## Renderer — Sistema de animaciones

**Regla de tres casos, sin excepciones:**

```
¿Objeto PixiJS? (sprite, fondo, stage, Container)
  → app.ticker.add(tick)

¿Elemento DOM con transición de opacidad/posición?
  → element.animate([keyframes], options).finished   [WAAPI]

¿Texto carácter a carácter?
  → requestAnimationFrame
```

Esta regla define dónde va cada efecto nuevo. No hay un cuarto caso.

**Curvas de easing centralizadas** — objeto `EASING` al inicio del archivo:

```js
const EASING = Object.freeze({
    linear:    'linear',
    easeIn:    'cubic-bezier(0.4, 0, 1, 1)',
    easeOut:   'cubic-bezier(0, 0, 0.2, 1)',
    easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
    snap:      'cubic-bezier(0.4, 0, 0.6, 1)',
});
```

Cambiar una curva aquí afecta a todos los efectos que la usan de forma
coherente. La función `applyEase(t, nombre)` proporciona los equivalentes
matemáticos para animaciones Ticker.

**Overlays DOM** — todos creados en `init()`, nunca en el primer uso:

```
#advanceIndicator   → indicador ▼ en el textbox
#flashOverlay       → reutilizado en cada fxFlash()
#vignetteOverlay    → reutilizado en cada fxVignette()
```

**API pública hacia Engine** — tres métodos que formalizan el contrato:

```js
renderer.activateInstantMode()   // Engine llama antes de texto en skip
renderer.isSkipLocked            // Engine consulta para proteger avance
renderer.applyNarrationMode(on)  // Engine llama al restaurar desde save
```

---

## SaveManager — Estructura de un save

```js
{
    slotId:        'autosave',
    savedAt:       1234567890,
    currentFile:   'cap01/scene_01',     // sin extensión .dan
    currentIndex:  4,
    highWaterMark: 12,                   // controla hasta dónde llega el skip
    flags:         { conoce_aldric: true },
    inventory:     ['llave_maestra'],
    visualState: {
        bg:      'forest',
        sprites: { center: { actorId: 'valeria', path: '...' } },
        mode:    'dialogue',
        bgm:     { track: 'track_01', vol: 0.4 },
    },
    audioSettings: { bgmVolume: 0.5, sfxVolume: 0.8, voiceVolume: 1.0 },
    playTime:      180,                  // segundos acumulados
}
```

---

## SceneManager — goto vs continuar

```
goto cap01/scene_02
  └─ SceneManager.goto(target, fadeColor)
       └─ si fadeColor → transición DOM antes de cargar
       └─ fetchAndParseIfNeeded(target)   ← caché de instrucciones
       └─ engine.loadScript() + engine.next()

Continuar desde save
  └─ SceneManager.loadOnly(target)        ← instala sin ejecutar
  └─ engine.resumeFromState(savedState)   ← fija índice + visual
  └─ engine.next()                        ← ejecuta desde el índice
```

---

## App y pantallas

```
title
  ├─ Continuar       → última partida guardada → game
  ├─ Nueva partida   → game (pide confirmación si hay autoguardado)
  ├─ Cargar partida  → slots(load) → game
  └─ Galería · Ajustes → se apilan encima; Volver o Escape regresan

game
  ├─ Pausa / Escape  → pause
  ├─ Guardar         → slots(save)
  ├─ Historial / L   → backlog
  ├─ Auto · Saltar   → modos de lectura del Engine
  ├─ puzzle P01      → puzzle ⇄ verdict (reintentos) → game
  └─ fin del guion   → engine.onScriptEnd → pregunta si volver a la portada

pause
  ├─ Continuar       → game
  ├─ Guardar · Cargar · Historial · Ajustes → se apilan encima
  └─ Volver al inicio → autoguardado → title
```

`ScreenManager` mantiene una pila: solo la pantalla superior es visible y las
demás quedan `inert`. Las pantallas no se conocen entre sí; reciben callbacks y
`App` decide a dónde ir. El CSS de cada una empieza por `.screen--<nombre>`.

`puzzle` y `verdict` se insertan justo encima de `game` (`ScreenManager.insert`),
nunca encima de la pausa: si el jugador la tiene abierta, sigue delante.

`ReadProgress` guarda en `localStorage` hasta dónde se leyó cada escena, para que
Saltar funcione en partidas nuevas. Es provisional hasta DRM-091.

---

## Configuración de slots

`src/config/slots.js` es la fuente única de verdad para los IDs y
nombres de los slots de guardado. `App` y `SlotsScreen` importan
`SLOT_CONFIG` desde ahí. Añadir un slot nuevo es una sola edición.

---

## Capas z-index

Dentro de la pantalla de juego. Las demás pantallas no compiten por z-index:
`ScreenManager` oculta las que no están arriba de la pila.

| z-index | Elemento | Descripción |
|---|---|---|
| 5 | PixiJS canvas | Fondo y sprites |
| 15 | `#fx-vignette-overlay` | Viñeta de bordes |
| 20 | `#fx-flash-overlay` | Destello de color |
| 30 | `#click-zone` | Cuadro de texto + área de avance |
| 35 | `#scene-transition` | Fundido entre escenas |
| 50 | `.hud` | Botones en juego |

Por encima de todas las pantallas: carga (90), avisos (100) y el `<dialog>` de
confirmación, que usa la capa superior del navegador.

---

## DramaturgeDB — Schema Dexie v3

```js
db.version(1).stores({ characters: 'id, name', puzzles: 'puzzleId, type', inventory: 'itemKey' });
db.version(2).stores({ ...v1, saves: 'slotId, savedAt' });
db.version(3).stores({ ...v2, gallery: 'id, unlockedAt' });
```

Regla: nunca modificar una versión ya publicada. Siempre añadir `version(N+1)`.

Solo se declaran como índices los campos usados en `.where()` o `.get()`.
El resto se guarda automáticamente sin declararlos.