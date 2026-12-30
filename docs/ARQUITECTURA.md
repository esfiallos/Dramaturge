# Arquitectura de Dramaturge

---

## Diagrama de módulos

```
main.ts
├── Renderer          → lo que se ve en la escena
│   ├── Director      → reproduce, completa y cancela todas las animaciones
│   ├── Stage         → Pixi: cámara → (fondo, personajes)
│   └── Typewriter    → texto carácter a carácter
├── AudioManager      → música, sonidos y voz (Howler.js) + fundidos y atenuación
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
  — Gestiona: personajes cargados, visualState, backlog
  — Contiene: #handlers, un handler por tipo de instrucción (exhaustivo por tipos)
  — NO sabe cuándo avanzar — cada handler devuelve 'next', 'wait' o { jump }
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
    setBlocked:        (b) => { this.isBlocked = b; },
    onTextComplete:    (text) => this.#onTextLineComplete(text),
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

[engine.next()]
  ├─ hay instrucciones ejecutándose → renderer.finishAnimations() (el clic las completa)
  ├─ se está escribiendo un texto   → renderer.skipTypewriter()
  └─ si no → #advance(): repite hasta que un handler devuelva 'wait'
       └─ instruction = instructions[currentIndex++]
       └─ renderer.activateInstantMode() si skip activo y texto ya visto
       └─ await executor.dispatch(instruction)   ← espera también a su animación
            ├─ 'next'   → la siguiente
            ├─ 'wait'   → para; el avance llega con el clic
            └─ { jump } → currentIndex = jump

[Texto termina — hooks.onTextComplete()]
  └─ engine.#onTextLineComplete()
       └─ actualiza highWaterMark (instrucciones leídas en la escena; se reinicia en cada goto)
       └─ programa autosave (debounce 2500ms)
       └─ si autoMode → programa siguiente avance
       └─ si skipMode → avanza o para en highWaterMark
```

---

## Qué espera el engine

| Instrucción | Espera a |
|---|---|
| `DIALOGUE`, `NARRATE` | El clic del jugador |
| `PUZZLE` | La resolución y después un clic |
| `show`, `hide`, `move`, `bg.set`, `camera`, `fx shake`, `fx flash`, `card` | El final de su animación, salvo con `nowait` |
| `PARALLEL` | El final de todas las que contiene |
| `WAIT` | Su duración (se omite en skip) |
| Las demás (también `bg.motion`, `frame`, `mood`, `reveal`, `fx splat` y `fx vignette`) | Nada |

`#isAdvancing` es true mientras se ejecutan instrucciones: un clic entonces completa
las animaciones en marcha en vez de avanzar dos veces.

**Salir a mitad.** `reset()` cambia `#run` (Engine) y `#epoch` (Executor y Renderer).
Quien esperaba una animación o una carga lo comprueba al volver y, si cambió, no toca
nada. Cualquier `await` nuevo seguido de un cambio de estado necesita esa comprobación.

---

## InstructionExecutor — dispatch

`dispatch(instruction)` busca el handler de `instruction.type` en `#handlers`,
tipado con `InstructionHandlers`: si un tipo de la unión `Instruction` no tiene
handler, el typecheck falla. Lo mismo si un handler no devuelve qué hacer después.

Las acciones de escena pasan por `#perform`: retira el cuadro de texto, llama a
`#start` y espera. `#start` actualiza `visualState` **antes** de animar, para que una
partida guardada a mitad ya tenga el resultado.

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

El parser hace tres pases:
1. **Match** — recorre líneas y aplica `PARSE_RULES`, produciendo `MatchedInstruction[]`
2. **Group** — pliega cada `parallel … end` en una instrucción con hijas
3. **Resolve** — convierte `IF/ELSE/ENDIF` en `COND_JUMP` y `JUMP` con índices absolutos

El resultado final es `Instruction[]`: una unión discriminada por `type`.

Los pasos para añadir una instrucción están en `CONTRIBUTING.md`.

`outline(source)` devuelve lo mismo sin compilar: cada instrucción y nota con su lugar
exacto en el archivo y el de cada campo. Es lo que edita el editor.

El orden en `PARSE_RULES` importa. `INVENTORY_ADD` y `INVENTORY_REMOVE`
van antes que `SET_FLAG` porque ambas empiezan con `set`.

---

## Editor — el `.dan` es la única fuente

```
teclado, botones, ficha
  └─ dev/editor/editing.ts      funciones puras: (texto, instrucciones, cursor) → cambio
       └─ src/core/lang/        commands.ts (qué hay) · format.ts (cómo se escribe)
  └─ dev/editor/document.ts     CodeMirror: aplica el cambio y dibuja etiquetas encima
  └─ dev/editor/files.ts        → /__taller (dev/server/projectFiles.ts) → public/scripts/
```

- El documento de CodeMirror es siempre el texto del `.dan`. El modo Escritura solo oculta
  y decora; cambiar de modo no convierte nada, y las líneas no tocadas quedan intactas.
- Todo cambio pasa por `adaptEdit`, que impide romper la sintaxis oculta (comillas, unir líneas).
- `/__taller` existe solo en `npm run dev`. Acepta `.dan` dentro de `public/scripts/`, rechaza
  otros orígenes y no pisa un archivo que cambió desde que se abrió.

---

## Acertijos — un archivo por acertijo

```
public/puzzles/<ID>.json
  └─ src/modules/puzzle/load.ts       lee y valida al abrirlo
       └─ PuzzleSystem                pregunta → resolución → reintento; pistas y puntos
            └─ PuzzleFlow             pantallas puzzle (pieces.ts, answers.ts) y verdict
```

- `src/modules/puzzle/` es puro: `types`, `catalog` (qué piezas y respuestas hay y sus campos),
  `ciphers`, `answers` (si es correcta) y `validate`. Lo usan el juego, el editor y los tests.
- El editor (`dev/puzzles.ts`, `dev/puzzles/`) dibuja sus fichas a partir de `catalog.ts`. Su vista
  previa es un iframe con las pantallas reales; recibe el acertijo por `postMessage`.
- Las pistas abiertas van en el save (`hintsOpened`). Un acertijo que falta o está mal avisa y no
  bloquea la historia.

Cómo crear uno y cómo añadir un tipo: [`ACERTIJOS.md`](ACERTIJOS.md).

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
saveManager.exportToFile(state, nombre)
saveManager.importFromFile()    // null si se cancela; lanza si no es una partida
```

Si la persistencia migra de IndexedDB a otra solución, solo cambia
SaveManager. El resto del proyecto no se entera.

---

## Renderer — Sistema de animaciones

Todas las animaciones de la escena las reproduce `Director` (`src/modules/stage/`),
también las del DOM. Nada de transiciones CSS, `element.animate()` ni `setTimeout`
dentro de la escena: un clic no podría completarlas ni salir de ella detenerlas.
(El resto de pantallas sí usa CSS.)

- **Una animación por objeto y canal** (`tweens.ts`): empezar otra continúa desde donde iba la anterior.
- **Ritmo** en `stage/presets.ts`: duraciones por defecto, curvas, brillo en narración y cuánto destaca quien habla.
- **Entradas y salidas** en `stage/effects.ts`. Un efecto nuevo es un caso ahí.
- **Cámara** en `stage/camera.ts`: el encuadre se corrige para no enseñar nunca los bordes.
- **Posiciones en fracciones de pantalla**; `Stage` las pasa a píxeles al pintar.
- Los métodos que animan se resuelven cuando la animación **empieza** y devuelven
  `{ finished }`. Así `nowait` sigue sin esperar, pero con la imagen ya cargada.
- **Telón** entre escenas: `coverScreen()` cubre, y lo primero que muestre la escena nueva lo descubre. Las formas están en `stage/curtain.ts`: fundido, iris, líneas y párpados cubren con un color; las demás llevan una captura de lo que se veía y la retiran. Las de estilo anime se dibujan en un lienzo (`stage/cuts.ts`), siempre en función del avance. Qué admite cada una está en `core/parser/transitions.ts`. La galería del editor usa el mismo telón en pequeño. `bg.set` usa el mismo telón.

---

## SaveManager — Estructura de un save

```js
{
    slotId:        'autosave',
    savedAt:       1234567890,
    currentFile:   'cap01/scene_01',     // sin extensión .dan
    currentIndex:  4,                    // la frase en pantalla al guardar: se vuelve a mostrar
    highWaterMark: 12,                   // controla hasta dónde llega el skip
    saveVersion:   2,
    script:        'NARRATE.ksajo6 …',   // huellas de la escena: sitúan la partida si el guion cambia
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
  └─ SceneManager.goto(target, transition)
       └─ si transition → `coverScreen()` antes de cargar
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
  ├─ Deslizar → derecha: línea anterior · izquierda: siguiente · abajo: historial
  ├─ Atrás / ← / rueda → relee la línea anterior; la historia no se mueve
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

### Lo leído y «Saltar»

`ReadProgress` recuerda cada frase leída en cualquier partida, una entrada de `localStorage` por escena.
La identidad de una frase (`readingIds`, en `src/core/anchor.ts`) es quién la dice y qué dice, más qué vez es si se repite:

- Mover líneas, cambiar la pose o la voz no olvida nada. Corregir el texto la vuelve nueva.
- «Saltar» se detiene en la primera frase nueva, también al entrar en una rama o una escena que no se vio.
- `Engine.canSkip` mira hacia delante por todas las ramas; si ninguna lleva a algo leído, el jugador ve un aviso.

Lo guardado antes de DRM-091 (hasta qué instrucción se llegó) se convierte al abrir cada escena.

### Portada que cambia con la historia

`public/title.json` es una lista de portadas. Cada vez que se vuelve al título,
`pickTitle` elige **la última cuya condición se cumple**: haber llegado a una escena
(`ReadProgress`), que una marca haya tenido un valor (`FlagHistory`), o las dos.
Ambos registros son de todas las partidas: empezar de nuevo no la hace retroceder.
Lo que una portada no indica sale de `src/novel.ts` y del dibujo del motor.

En desarrollo, `/?portada=<id>` enseña una portada sin mirar su condición y sin
música; es la vista previa de `/dev/title.html`.

### Menús, paneles y aspecto propios

`public/interface.json` dice cómo quiere la novela su interfaz; se edita en `/dev/interface.html`.

- **`theme`**: colores, letras y marcos. `themeCss` (`src/ui/theme.ts`) calcula los tonos que derivan
  de cada color, repinta los marcos y escribe variables de `tokens.css`. Un color fijo en el CSS de una pantalla no cambia con el tema.
  Las letras van en el juego: `src/ui/styles/fonts.css` y `public/assets/fonts/`, con sus licencias. Para ofrecer otra hay que
  añadirla ahí y a `FONTS`; el navegador solo descarga las que se usan.
- **`menus`**: orden, texto y visibilidad de los botones de la portada, la pausa y la barra. Los del motor
  están en `MENUS` (`src/core/interface.ts`); los que la novela no nombra salen en su sitio.
- **`panels`**: pantallas propias hechas de títulos, textos, imágenes y botones a otros paneles. Un panel
  o una parte pueden esperar a una escena o una marca, con las mismas condiciones que las portadas.
- **`css`**: va el último y manda sobre todo.

En desarrollo, `/?interfaz=pause` (o `game`, `settings`, `panel:<id>`) enseña una parte con todo a la vista.

### Galería

`public/gallery.json` dice qué ilustraciones existen, en qué orden y con qué pista;
`db.gallery`, cuáles ha conseguido el jugador. `galleryItems` (`src/core/gallery.ts`)
une las dos cosas para la pantalla. Lo que falta se ve como una caja cerrada con su pista, sin título;
`text` y `note` son los textos que elige el autor para cuando se amplía. Al pulsar la imagen ampliada, se queda sola.

La pestaña «Finales» enseña `endings.json` igual: `endingItems` (`src/core/endings.ts`) junta los finales con los
alcanzados en cualquier partida (`localStorage`, por ID). Los apunta `App` cuando el motor avisa con `onEnding`.

---

## Ramas — mapa de la historia

`/dev/branches.html` no guarda nada: `buildMap()` (`dev/branches/map.ts`) lee todos los
guiones y saca las escenas, sus salidas (`goto` y `ending`, con lo que hace falta para llegar a cada
uno), las decisiones y los datos que se recuerdan (marcas, objetos y puntaje), con dónde
cambian y dónde se miran, también en portadas, tapiz, finales y acertijos.

Avisa de escenas a las que no se llega, saltos a escenas que no existen, datos que nadie
usa y condiciones que nunca se cumplen. No simula partidas: una condición solo es
imposible si ningún guion puede darle ese valor.

`/dev/editor.html?escena=cap01/scene_01&linea=12` abre el guion en esa línea.

---

## Partidas y cambios del guion

Cada partida guarda una huella de todas las instrucciones de su escena (`script`). Al cargar,
`relocate()` (`src/core/anchor.ts`) las compara con las de ahora y sitúa la frase que se leía:

- Se añadieron o quitaron líneas en otra parte: sigue en la misma frase.
- La frase se corrigió, o cambió de pose o de voz: sigue en ella.
- La frase ya no está: sigue por el punto más cercano y el jugador ve un aviso.

Solo se sitúa la lectura. Lo que hagan las líneas añadidas por encima (una marca, un fondo)
no ocurre en esa partida.

Las partidas sin huellas (`saveVersion` ausente) siguen por su índice. Al renombrar una escena,
el taller apunta el nombre antiguo en `public/moved.json`, y ninguna otra puede quedárselo.

`public/sw.js` pide primero a la red la página, los guiones y los JSON; sin conexión usa lo guardado.
Lo demás lo sirve de la caché, por su huella: el build escribe `dist/files.json`
(`dev/server/fileList.ts`) y un archivo solo se vuelve a descargar si su huella cambia.

Si una escena no se puede leer, `SceneManager.goto` no toca nada y el jugador elige reintentar o
quedarse. El handler devuelve `'retry'`: la instrucción se repetirá al avanzar.

---

## Escritorio (Tauri)

`src-tauri/` abre el juego compilado en una ventana. No lleva nada del juego: `npm run desktop:build` compila la web con
base `/` y la mete en un instalador (`src-tauri/target/release/bundle/nsis/`). `npm run desktop:dev` abre la ventana con el juego en desarrollo.

Hace falta una vez: Rust (`winget install --id Rustlang.Rustup`) y las herramientas de C++ de Visual Studio
(«Desarrollo para el escritorio con C++»). `npx tauri info` dice si falta algo.

- **Antes de publicar una novela**, cambiar `productName`, el título de la ventana y sobre todo `identifier` en `tauri.conf.json`:
  de él depende la carpeta de las partidas. Cambiarlo después, o activar `useHttpsScheme`, deja sin partidas a quien ya juega.
- Los iconos salen de una imagen: `npx tauri icon public/assets/icons/icon-512.png`.
- La versión es la de `package.json`. El service worker no se usa: los archivos ya están en el equipo.

---

## Idiomas

`t(texto)` (`src/core/i18n.ts`) devuelve el texto en el idioma del jugador. **La clave es el texto original**:
guiones, datos, huellas y partidas guardan siempre el original y solo se traduce al enseñarlo. Lo que falte se ve en el original.

- `public/languages.json`: idioma en que se escribió y traducciones que se ofrecen. Con una o más, sale el selector en Ajustes.
- `public/lang/<id>.json`: cada texto con su traducción. Se edita en `/dev/languages.html`.
- `src/ui/lang/en.ts`: la interfaz del motor en inglés. La novela puede cambiar cualquiera de sus textos.
- Qué campos se traducen: `src/core/texts.ts` y `src/modules/puzzle/texts.ts`. Los usan el juego y el taller.

Un texto nuevo de la interfaz va en `t('…')` y en `en.ts`; un test avisa si falta. Los huecos llevan nombre:
`t('Escena {n}', { n: 2 })`. Las pantallas toman sus textos al crearse, así que cambiar de idioma guarda, recarga y vuelve a la partida.

Límites: un mismo texto tiene una sola traducción en toda la novela, y las voces son las mismas en todos los idiomas.

---

## Actos y finales

`act` guarda su texto en `GameState.act`, que enseñan las ranuras y la pausa. `ending` pide
los finales a `content.endings` (`public/endings.json`, se editan en `/dev/endings.html`),
elige con `pickEnding()` (`src/core/endings.ts`) y navega como un `goto fade:black`.
`GameState.ending` recuerda su nombre para el mensaje de fin.

- Gana **el primero** de la lista que cumple todas sus reglas (en las portadas gana el
  último). Uno sin reglas sale siempre, así que va al final.
- Una regla es una condición de Koedan sin línea. `ruleHolds()` (`src/core/conditions.ts`)
  es el único evaluador: lo usan también `if` y `option`.
- Las reglas miran solo la partida en curso, no lo vivido en otras.
- Al cargar una partida guardada durante el fundido, `ending` se repite (`REPEATED_ON_LOAD`).
- Los avisos salen de `buildMap()` (`endingProblems`): los comparten «Finales» y «Ramas».

---

## Historia — el tapiz

`public/story.json` es la lista de momentos, en orden. Se editan en `/dev/story.html`.
`tapestry()` (`src/core/story.ts`) decide qué ve el jugador con las mismas condiciones que
las portadas (`conditionMet`: escena alcanzada y marca, entre todas las partidas). De un
momento sin vivir no sale nada: ni título, ni imagen, ni emblema.

- Los conseguidos desde la última visita llevan `fresh` y se tejen delante del jugador;
  los ya vistos se recuerdan en `localStorage` (`dramaturge.woven`).
- `src/ui/screens/story/`: el paño es una rejilla de 12 columnas (pequeño 4, mediano 6,
  grande 12). Sin imagen se borda un emblema de `emblems.ts`.
- «Historia» aparece en el título y en la pausa solo si hay algún momento.

---

## Elecciones

El parser compila `choice … endchoice` a una sola instrucción `CHOICE` con el índice
al que salta cada opción; al final de cada una, un `JUMP` lleva tras `endchoice`.

El executor filtra las opciones por su condición y espera a `engine.choiceResolver`,
que inyectan `main.ts` (vía `App.choose`) y la vista previa. Las dos usan `ChoicePanel`.
Devuelve la posición **entre las ofrecidas**, no la del guion.

Al guardar en una elección se apunta la frase anterior, si era justo la pregunta:
así se repite al cargar.

## Duelos

El parser pliega `duel … endduel` en una sola instrucción `DUEL` con sus rondas
(`#groupDuels`). Dentro, `option` es otra cosa: `DUEL_OPTION`.
Es el único bloque donde cuenta la sangría: separa lo de `hit` y `miss` de lo que se lee siempre.

- `src/modules/Duel.ts`: rondas, tiempo, reacción, lo que se cuenta y recuento. Puro; recibe
  el tiempo con `tick` y cada línea leída con `nextLine`.
- Cada fase es un `data-phase` en `.duel`; cómo ha salido la ronda, `data-outcome`. La puesta
  en escena está entera en `duel.css`: `--push` es el terreno que gana quien juega.
- `src/ui/screens/game/DuelPanel.ts`: lo dibuja y le cuenta los fotogramas. No descuenta
  tiempo si su pantalla está `inert` (hay otra encima).
- El executor espera a `engine.duelResolver`. Una ronda sin respuesta buena se salta:
  encerraría al jugador.

El duelo no toca la partida, así que al cargar en medio se repite desde el principio.

## Estilos del texto

`src/core/markup.ts` separa `{rojo}no{/rojo}` en tramos con estilo, sin tocar el DOM.
Lo usan `Typewriter`, el historial y las opciones a través de `richText.ts`, y el
editor para dibujar y para cortar o unir textos sin dejar etiquetas sueltas. Quien
necesite solo lo que se lee (modo Auto, doblaje, contar palabras) usa `plainText`.

---

## Configuración de slots

`src/config/slots.ts` es la fuente única de verdad para los IDs y
nombres de los slots de guardado: el autoguardado y 12 ranuras. Para
tener más, se cambia `MANUAL_SLOTS`.

Cada partida lleva una miniatura (`thumbnail`, un JPEG de 320 px de ancho)
que el motor saca del escenario al guardar. Una partida importada va a la
primera ranura libre.

---

## Capas z-index

Dentro de la pantalla de juego. Las demás pantallas no compiten por z-index:
`ScreenManager` oculta las que no están arriba de la pila.

| z-index | Elemento | Descripción |
|---|---|---|
| 5 | PixiJS canvas | Fondo y sprites |
| 13 | `#scene-weather` | Lluvia, nieve, niebla y brasas |
| 14 | `#scene-mood` | Luz, destellos y bordes de una emoción |
| 15 | `#fx-vignette-overlay` | Viñeta de bordes |
| 16 | `.scene-frame` | Marcos |
| 17 | `.splat` | Manchas |
| 18 | `.scene-card` | Tarjetas de presentación |
| 19 | `.scene-custom` | Capa de un comando propio (`run`) |
| 20 | `#fx-flash-overlay` | Destello de color |
| 30 | `#click-zone` | Cuadro de texto + área de avance |
| 32 | `.choice` | Opciones de una elección |
| 35 | `#scene-transition` | Fundido entre escenas |
| 36 | `.scene-video` | Vídeo a pantalla completa |
| 40 | `.duel` | Duelo |
| 50 | `.hud` | Botones en juego |

Por encima de todas las pantallas: carga (90), avisos (100) y el `<dialog>` de
confirmación, que usa la capa superior del navegador.

---

## DramaturgeDB — Schema Dexie v4

```js
db.version(1).stores({ characters: 'id, name', puzzles: 'puzzleId, type', inventory: 'itemKey' });
db.version(2).stores({ ...v1, saves: 'slotId, savedAt' });
db.version(3).stores({ ...v2, gallery: 'id, unlockedAt' });
db.version(4).stores({ characters: null, puzzles: null, inventory: null, saves: 'slotId, savedAt', gallery: 'id, unlockedAt' });
```

Regla: nunca modificar una versión ya publicada. Siempre añadir `version(N+1)`.

Solo se declaran como índices los campos usados en `.where()` o `.get()`.
El resto se guarda automáticamente sin declararlos.

Solo guarda lo del jugador. La versión 4 retira las tablas de cuando los personajes y los acertijos vivían aquí.