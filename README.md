# Dramaturge

> Motor de novelas visuales para web con scripting propio y puzzles integrados.  
> La historia incluida (Valeria y Miki) es solo de prueba.  
> JavaScript vanilla · Vite · PixiJS v8 · Dexie v4.

---

## Índice

- [Stack](#stack)
- [Setup](#setup)
- [Documentación](#documentación)
- [Archivos de código fuente](#archivos-de-código-fuente)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Koedan — scripting](#koedan--scripting)
- [Assets](#assets)
- [Base de datos](#base-de-datos)
- [Características del motor](#características-del-motor)
- [Herramientas de desarrollo](#herramientas-de-desarrollo)
- [Roadmap y deuda técnica](#roadmap-y-deuda-técnica)
- [GitHub — configuración del repositorio](#github--configuración-del-repositorio)
- [Contribución](#contribución)

---

## Stack

| Capa | Tecnología |
|---|---|
| Bundler | Vite (MPA mode) |
| Render 2D | PixiJS v8 |
| UI / Texto | DOM puro |
| Persistencia | Dexie v4 (IndexedDB) |
| Estilos | CSS puro · Almendra / Alegreya |
| Scripting | Koedan — lenguaje `.dan` propio (Table-Driven Parser) |

---

## Setup

```bash
npm install
npm run dev       # localhost:5173 — abre /dev/editor.html automáticamente
npm test          # tests con Vitest (npm run test:watch en modo watch)
npm run build
npm run preview
```

Node.js 22.12+ o 24 (requisito de Vitest 5). Sin otras dependencias de sistema.

`npm run dev` abre el editor de scripts en `/dev/editor.html`, no el juego. Para ver el juego en desarrollo ir a `localhost:5173/` manualmente. Direcciones, recorrido de prueba y problemas frecuentes: [`docs/PRUEBAS.md`](docs/PRUEBAS.md).

**Dependencias principales** — no requieren configuración adicional más allá de `npm install`:
- `pixi.js ^8` — importado directamente como ESM, Vite lo bundlea sin plugins
- `dexie ^4` — importado directamente como ESM, la DB se inicializa en el primer uso
- `howler ^2` — audio de los 3 canales (BGM · voz · efectos)

---

## Documentación

`README.md` y `CONTRIBUTING.md` están en la raíz; el resto, en `docs/`.

| Archivo | Descripción |
|---|---|
| [`README.md`](README.md) | Este archivo — setup, índice, contribución |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Guía de contribución — Issues, PRs, convenciones, reglas del engine |
| [`docs/PRUEBAS.md`](docs/PRUEBAS.md) | Levantar el proyecto, direcciones y recorrido de prueba |
| [`docs/ACERTIJOS.md`](docs/ACERTIJOS.md) | Crear acertijos en el editor y añadir tipos nuevos |
| [`docs/KOEDAN.md`](docs/KOEDAN.md) | Referencia completa del lenguaje de scripting `.dan` |
| [`docs/rfc/KOEDAN-2.0.md`](docs/rfc/KOEDAN-2.0.md) | Especificación aprobada de Koedan 2.0 (se implementa en E3/E4) |
| [`docs/WORKFLOW.md`](docs/WORKFLOW.md) | Incorporación de assets, personajes, voces, PWA |
| [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) | Diagramas de módulos, flujo de ejecución, z-index, DB schema |
| [`docs/PRD.md`](docs/PRD.md) | Requisitos del producto 1.0 — visión, alcance, decisiones, criterio de MVP |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Backlog priorizado (historias DRM-0xx) y plan de sprints |
| [`docs/TODO.md`](docs/TODO.md) | Historial de versiones completadas (lo pendiente vive en `BACKLOG.md`) |
| [`docs/SINTAXIS.md`](docs/SINTAXIS.md) | ⚠️ Deprecado — ver `docs/KOEDAN.md` |

---

## Archivos de código fuente

### Motor principal (`src/`)

| Archivo | Clase / Módulo | Responsabilidad |
|---|---|---|
| `src/main.ts` | — | Bootstrap · crea los servicios y arranca `App` |
| `src/novel.ts` | `NOVEL` | Datos de la novela: título, primera escena, acompañante de los acertijos |
| `src/ui/PuzzleFlow.ts` | `PuzzleFlow` | Pantallas de acertijo y resolución |
| `src/ui/App.ts` | `App` | Flujo entre pantallas · teclado · guardar y cargar |
| `src/ui/ScreenManager.ts` | `ScreenManager` | Pila de pantallas: solo la superior es visible e interactiva |
| `src/ui/screens/<nombre>/` | `TitleScreen` · `GameScreen` · `PuzzleScreen` · `VerdictScreen` · `PauseScreen` · `SlotsScreen` · `SettingsScreen` · `BacklogScreen` · `GalleryScreen` | Una carpeta por pantalla, con su `.ts` y su `.css` |
| `src/ui/components/` | `Modal` · `Toast` · `Loading` · `sheet` | Piezas compartidas entre pantallas |
| `src/ui/styles/` | — | `tokens.css` (colores y fuentes) · `base.css` · `components.css` (marcos, placas, botones) |
| `src/core/Engine.ts` | `Dramaturge` | Bucle de avance (CUÁNDO avanzar) · skip/auto · autosave |
| `src/core/InstructionExecutor.ts` | `InstructionExecutor` | Ejecución de cada instrucción (CÓMO) · condiciones · backlog |
| `src/core/State.ts` | `GameState` | Tipos del save (`GameStateSnapshot`, `SaveData`, `SaveSlotId`) · flags · inventario · `highWaterMark` · `visualState` |
| `src/core/SaveManager.ts` | `SaveManager` | Lectura/escritura a Dexie · export/import JSON |
| `src/core/SceneManager.ts` | `SceneManager` | Fetch de `.dan` · caché de instrucciones · goto vs continuar |
| `src/core/models/Character.ts` | `Character` | Modelo de actor cargado en memoria |
| `src/core/parser/Instruction.ts` | — | Tipos de las instrucciones: unión discriminada `Instruction` + `InstructionHandlers` |
| `src/core/parser/Grammar.ts` | — | Regex nombrados por tipo de instrucción Koedan |
| `src/core/parser/Parser.ts` | `KParser` | Table-Driven · 3 pases: match, `parallel`, if/else/endif → COND_JUMP/JUMP · `outline()` para el editor |
| `src/core/lang/` | — | Catálogo de comandos · formato canónico · avisos de contenido inexistente · «Probar desde aquí» |
| `src/core/database/db.ts` | `db` | Schema Dexie v4 tipado (`CgEntry`…) · tablas: saves · gallery |
| `public/characters.json` | — | Personajes y sus poses · se edita en `/dev/characters.html` · lo lee `src/core/content.ts` |
| `public/places.json` | — | Lugares, sus fondos y su tarjeta (`card place`) · se editan en `/dev/places.html` |
| `public/items.json` | — | Objetos del jugador: nombre, imagen y descripción · se editan en `/dev/items.html` · los busca `src/core/items.ts` |
| `public/gallery.json` | — | Ilustraciones desbloqueables, su orden y su pista · se editan en `/dev/gallery.html` |
| `public/story.json` | — | Momentos del tapiz · se editan en `/dev/story.html` · los decide `src/core/story.ts` |
| `public/endings.json` | — | Finales y sus reglas · se editan en `/dev/endings.html` · elige `src/core/endings.ts` |
| `public/scenes.json` | — | Nombre, orden y estado de las escenas en el taller · se editan en el panel «Escenas» del editor · el juego no lo lee |
| `public/moved.json` | — | Escenas renombradas: de la ruta antigua a la de ahora · lo escribe el taller · las partidas guardadas lo siguen con `src/core/moved.ts` |
| `public/languages.json` · `public/lang/` | — | Idiomas de la novela y sus traducciones · se editan en `/dev/languages.html` |
| `public/interface.json` | — | Colores, menús y paneles propios · se editan en `/dev/interface.html` |
| `public/title.json` | — | Portadas y cuándo sale cada una · se editan en `/dev/title.html` · elige `src/core/titles.ts` |
| `src/modules/Renderer.ts` | `Renderer` | Lo que se ve en la escena: cuadro de texto, fundidos, efectos · letterbox 16:9 |
| `src/modules/stage/` | `Director` · `Stage` | Reproducción de animaciones · fondo, personajes y cámara (PixiJS v8) · tiempos por defecto |
| `src/modules/Typewriter.ts` | `Typewriter` | Texto carácter a carácter con pausas en la puntuación |
| `src/modules/Audio.ts` | `AudioManager` | Música, sonidos y voz sobre Howler.js · bucles · fundidos · atenuación por voz y pausa |
| `src/modules/PuzzleSystem.ts` | `PuzzleSystem` | Ciclo de un acertijo: pregunta, resolución, intentos, pistas y puntos |
| `src/modules/puzzle/` | — | Tipos, catálogo, cifrados, comprobación y validación de acertijos |
| `src/core/ReadProgress.ts` | `ReadProgress` | Hasta dónde se leyó cada escena, para el modo saltar |
| `src/core/FlagHistory.ts` | `FlagHistory` | Valores que ha tenido cada marca en cualquier partida, para la portada |
| `src/config/slots.js` | `SLOT_CONFIG` | Fuente única de verdad de los slots de guardado |

### Herramientas de desarrollo (`dev/`)

| Archivos | URL | Función |
|---|---|---|
| `editor.html` / `editor.ts`, `editor/` | `/dev/editor.html` | Editor de guiones: escritura visual o código · fichas · menú `/` · guarda en `public/scripts/` · revisión · vista previa · guion de voces (CSV) |
| `characters.html` / `characters.ts` | `/dev/characters.html` | Personajes: subir imágenes, elegir poses, revisión de errores y guardado en el proyecto |
| `places.html` / `places.ts` | `/dev/places.html` | Lugares: nombre, frase de su tarjeta y fondos de cada uno |
| `items.html` / `items.ts` | `/dev/items.html` | Objetos que el jugador puede llevar y presentar |
| `gallery.html` / `gallery.ts` | `/dev/gallery.html` | Galería: ilustraciones que se desbloquean, su pista y dónde se consiguen |
| `branches.html` / `branches.ts` | `/dev/branches.html` | Ramas: mapa de escenas, qué cambia cada elección y avisos. Sale de los guiones |
| `story.html` / `story.ts` | `/dev/story.html` | Tapiz de la historia: momentos, cuándo se tejen y vista previa |
| `endings.html` / `endings.ts` | `/dev/endings.html` | Finales: su escena, sus reglas y prueba de cuál saldría |
| `title.html` / `title.ts` | `/dev/title.html` | Pantalla de título: portadas, su condición, su aspecto y vista previa |
| `interface.html` / `interface.ts` | `/dev/interface.html` | Interfaz: colores, letras, marcos, menús, paneles propios y CSS |
| `languages.html` / `languages.ts` | `/dev/languages.html` | Idiomas: traducir la novela y ver qué falta |
| `canvas.html` / `canvas.ts` | `/dev/canvas.html` | Vista previa de una escena; la usa el editor y se puede abrir aparte |
| `debug.html` / `debug.ts` | `/dev/debug.html` | Consola de estado del engine en tiempo real |

### Configuración y entrada

| Archivo | Descripción |
|---|---|
| `index.html` | Contenedor del juego (`#stage`) · meta PWA |
| `public/manifest.json` | PWA · `orientation: landscape` · `display: standalone` |
| `public/sw.js` | Service Worker: red primero para guiones y datos, caché por huella para lo demás |
| `vite.config.ts` | Config Vite MPA mode |
| `package.json` | Dependencias: `pixi.js ^8`, `dexie ^4`, `howler ^2` · dev: `vite`, `vitest` |
| `tests/integration.test.js` | Tests de integración Engine + Executor + Parser (Vitest) |

---

## Estructura del proyecto

```
/
├── index.html
├── vite.config.ts
├── package.json
├── README.md · CONTRIBUTING.md
├── .github/                      ← CI (tests + build), deploy a Pages, plantillas
├── docs/
│   ├── PRD.md · BACKLOG.md
│   ├── KOEDAN.md · WORKFLOW.md
│   ├── ARQUITECTURA.md · TODO.md
│   └── SINTAXIS.md  ← deprecado
├── tests/
│   └── integration.test.js
├── public/
│   ├── manifest.json · sw.js
│   ├── scripts/                  ← Archivos .dan del juego
│   │   └── cap01/scene_01.dan
│   └── assets/
│       ├── bg/                   ← Fondos  (webp → png → jpg)
│       ├── cg/                   ← CGs de galería  (webp → png)
│       ├── sprites/{id}/         ← Sprites por personaje
│       ├── icons/                ← icon-192.png · icon-512.png  (PWA)
│       └── audio/
│           ├── bgm/              ← Música  (mp3)
│           ├── se/               ← Efectos  (mp3)
│           └── voice/            ← Voces  {voicePrefix}{id}.mp3
├── src/
│   ├── main.ts · novel.ts · globals.d.ts
│   ├── config/slots.js
│   ├── core/
│   │   ├── Engine.ts · InstructionExecutor.ts · EngineHooks.ts · State.ts
│   │   ├── SaveManager.ts · SceneManager.ts
│   │   ├── models/Character.ts
│   │   ├── parser/Instruction.ts · Grammar.ts · Parser.ts
│   │   ├── lang/commands.ts · format.ts · content.ts · startAt.ts
│   │   └── database/db.ts · content.ts
│   ├── modules/
│   │   ├── Renderer.ts · Typewriter.ts · Audio.ts · PuzzleSystem.ts
│   │   └── stage/       ← Director · Stage · camera · effects · presets
│   └── ui/
│       ├── App.ts · ScreenManager.ts
│       ├── components/  ← Modal · Toast · Loading · sheet
│       ├── screens/     ← title · game · puzzle · verdict · pause · slots · settings · backlog · gallery
│       └── styles/      ← tokens.css · base.css · components.css · art/
└── dev/
    ├── editor.html · editor.ts · editor/ · project.ts
    ├── server/projectFiles.ts   ← guardar escenas; solo en npm run dev
    ├── characters.html · characters.js
    ├── canvas.html · canvas.ts
    └── debug.html · debug.ts
```

---

## Koedan — scripting

Scripts en `public/scripts/`, extensión `.dan`. Una instrucción por línea. `#` inicia un comentario.

```dan
pawn valeria, miki

bg.set forest fade 2s
audio.bgm play[track_01] 0.4

narrate "La mansión llevaba décadas abandonada."

show valeria:neutral at center fade

if flag.miki_confio == true
    valeria:neutral "Miki dijo que la respuesta estaba aquí."
else
    valeria:triste "Vine sola."
endif

valeria:neutral "Aldric. Ese nombre aparece en todos los marcos." [001]

puzzle P02 pass:"El nombre resonó en la sala." fail:"No era ese nombre."

if flag.P02_result == true
    set flag.conoce_aldric = true
    unlock cg_mansion title:"La sala de los retratos"
endif

set flag.cap02_completo = true
goto cap02/scene_02
```

Ver [`docs/KOEDAN.md`](docs/KOEDAN.md) — referencia completa de todas las instrucciones, operadores y convenciones.

---

## Assets

| Tipo | Carpeta | En el script |
|---|---|---|
| Fondos | `public/assets/bg/` | `bg.set nombre` |
| CGs | `public/assets/cg/` | `cg show nombre` · `unlock nombre` |
| Vídeos | `public/assets/video/` | `video nombre` (WebM o MP4) |
| BGM | `public/assets/audio/bgm/` | `audio.bgm play[nombre]` · `audio.bgm stop` |
| Efectos | `public/assets/audio/se/` | `audio.se play[nombre]` · `loop` · `stop` |
| Voces | `public/assets/audio/voice/` | `[001]` al final del diálogo |
| Sprites | `public/assets/sprites/{id}/` | se registran en `/dev/characters.html` |

Sin extensión en el script. El renderer prueba `webp → png → jpg` automáticamente.  
Ver [`docs/WORKFLOW.md`](docs/WORKFLOW.md) para el proceso completo de incorporación.

---

## Base de datos

`DramaturgeDB` — Dexie v4, IndexedDB. Schema en `src/core/database/db.ts`.

| Tabla | PK | Notas |
|---|---|---|
| `characters` | `id` | Sin uso: los personajes son `public/characters.json` |
| `puzzles` | `puzzleId` | Sin uso: los acertijos son archivos en `public/puzzles/` |
| `saves` | `slotId` | 3 slots + autosave |
| `gallery` | `id` | CGs desbloqueados — **meta-progreso, sobrevive a todo** |

Los personajes no están en la DB: son `public/characters.json`, que guarda `/dev/characters.html`.  
Ver [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) para el schema completo y reglas de migración.

---

## Características del motor

**Lectura:**
- Modo automático — avanza solo a velocidad configurable
- Modo skip — salta hasta el punto de mayor progreso y para solo
- Backlog — historial de diálogos estilo Umineko (tecla `L`, máx 80 entradas)
- Duelos — responder a tiempo, con ajuste de más tiempo o sin límite
- Objetos — lo que lleva el jugador, con imagen y descripción (tecla `I`)

**Audio:**
- 3 canales independientes: BGM · voces · efectos
- La voz va con su bloque: empieza con el texto, se corta al avanzar, y el modo automático la espera
- Ducking automático de BGM al 35% cuando habla una voz
- Ducking de pausa al 20% al abrir el menú
- Volúmenes persistentes en save

**Saves:**
- 3 slots + autosave con debounce de 2.5s
- Restauración visual completa — fondo, sprites, modo de textbox
- Export / import JSON desde el menú de ajustes

**Visual:**
- Letterbox 16:9 en cualquier pantalla — barras negras fuera del viewport
- Sprites reposicionados automáticamente al hacer resize
- Indicador de "gira tu dispositivo" en portrait táctil

**Galería:**
- CGs desbloqueados con `unlock` en el script
- Meta-progreso — persiste entre partidas
- Las que faltan se ven como un hueco con su pista
- Grid con lightbox · navegación por teclado `←` `→`

---

## Herramientas de desarrollo

| URL | Función |
|---|---|
| `/dev/editor.html` | Editor de scripts `.dan` con vista previa, revisión y guion de voces (CSV) |
| `/dev/characters.html` | Personajes: subir imágenes, elegir poses, revisión de errores y guardado en el proyecto |
| `/dev/places.html` | Lugares y los fondos de cada uno |
| `/dev/items.html` | Objetos del jugador |
| `/dev/gallery.html` | Galería: ilustraciones que se desbloquean |
| `/dev/branches.html` | Ramas: mapa de la historia, decisiones y avisos |
| `/dev/story.html` | Historia: tapiz con los momentos importantes |
| `/dev/endings.html` | Finales y sus reglas |
| `/dev/title.html` | Pantalla de título: portadas que cambian con la historia |
| `/dev/canvas.html` | Vista previa de una escena; la usa el editor y se puede abrir aparte |
| `/dev/debug.html` | Consola de estado del engine en tiempo real |

---

## Roadmap y deuda técnica

El plan vive en [`docs/BACKLOG.md`](docs/BACKLOG.md) (historias priorizadas y sprints) y se deriva de [`docs/PRD.md`](docs/PRD.md). La deuda técnica conocida está en la §4 del PRD.

---

## GitHub — configuración del repositorio

Una vez subido el código, estas son las pestañas y opciones a configurar:

### Pages + Actions (deploy automático)

El proyecto incluye dos workflows en `.github/workflows/`:

- **`ci.yml`** — corre en cada PR, verifica que el build no se rompe antes de permitir el merge
- **`deploy.yml`** — corre en cada push a `main`, despliega automáticamente a GitHub Pages

Para activar Pages:
1. `Settings` → `Pages` → `Build and deployment` → seleccionar **GitHub Actions**
2. `Settings` → `Actions` → `General` → `Workflow permissions` → **Read and write permissions**
3. Hacer push a `main` — el primer deploy corre automáticamente

El juego quedará disponible en `https://tu-usuario.github.io/dramaturge/`.

Si el repo tiene un nombre distinto de `dramaturge`, cambiar `VITE_BASE` en `vite.config.ts` o añadir un secreto de repositorio `VITE_BASE` con el nombre correcto.

### Discussions

Para separar preguntas de bugs. Activar en `Settings` → `Features` → **Discussions**.
Una vez activo, añadir dos categorías desde la pestaña Discussions:
- **Q&A** — dudas de uso del motor y del lenguaje Koedan
- **Ideas** — propuestas que no son bugs ni features concretas todavía

### Branch protection en `main`

Impide pushes directos — cualquier cambio pasa por PR y verifica el build.

`Settings` → `Branches` → `Add branch ruleset`:
- Branch name pattern: `main`
- ✅ Require a pull request before merging
- ✅ Require status checks to pass → añadir el check `Build` (del workflow `ci.yml`)
- ✅ Block force pushes

### Projects (tablero Kanban)

Para seguimiento activo de features y bugs. Desde la pestaña `Projects` → `New project` → **Board**. Columnas sugeridas: `Backlog` · `En progreso` · `En revisión` · `Hecho`. Vincular Issues al proyecto para que se muevan automáticamente entre columnas.

### Labels recomendados

GitHub trae algunos por defecto. Añadir estos desde `Issues` → `Labels`:

| Label | Color | Uso |
|---|---|---|
| `bug` | rojo `#d73a4a` | Algo no funciona |
| `enhancement` | azul `#a2eeef` | Feature nueva |
| `question` | lila `#d876e3` | Pregunta de uso |
| `documentation` | verde `#0075ca` | Cambio solo en docs |
| `good first issue` | verde `#7057ff` | Tarea fácil para colaboradores nuevos |
| `wontfix` | gris `#ffffff` | No se implementará |
| `koedan` | dorado `#e4a11b` | Afecta el lenguaje de scripting |

## Contribución

Ver [`CONTRIBUTING.md`](CONTRIBUTING.md) para la guía completa — setup del fork, convenciones, reglas del engine, formato de commits y qué PRs se aceptan.

El resumen en una línea: **abre un Issue antes de escribir código**. Espera confirmación. Luego sigue el proceso descrito en `CONTRIBUTING.md`.
