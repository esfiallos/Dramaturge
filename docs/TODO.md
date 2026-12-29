# TODO — Dramaturge

Historial de versiones completadas. **Lo pendiente vive en [`BACKLOG.md`](BACKLOG.md)** (derivado de [`PRD.md`](PRD.md)).

---

## ✅ Completado — v0.0.5

- [x] Parser Table-Driven con Grammar de regex nombrados
- [x] Engine con despachador central (`Dramaturge`) y re-entrancy guard
- [x] Renderer PixiJS v8 — sprites, fondos, fade, slide, typewriter
- [x] Audio con 3 canales (bgm · voice · se) + ducking de voz y pausa
- [x] GameState + SaveManager — Dexie v4 + export/import JSON
- [x] PuzzleSystem
- [x] SceneManager — fetch `.dan` + caché de instrucciones
- [x] MenuSystem — splash · pausa · slots · audio · state machine
- [x] Herramientas dev — editor · characters · canvas · debug
- [x] Sistema de diseño completo (Cinzel · Crimson Pro · tokens CSS)
- [x] HUD en juego — guardar · pausa · salir · auto · skip · backlog
- [x] Sistema de condiciones — `if / else / endif` + `inventory.has`
- [x] Operadores de comparación — `== != > < >= <=`
- [x] seed.js — bootstrap de instalación fresca
- [x] Modo automático — avance sin clic a velocidad configurable
- [x] Modo skip — salta hasta highWaterMark, para solo, cancelable
- [x] Backlog — historial de diálogos (tecla `L`, máx 80 entradas)
- [x] Audio ducking — BGM baja al 35% cuando habla una voz
- [x] Audio ducking de pausa — BGM baja al 20% al abrir menú
- [x] InputGate centralizado — re-entrancy guard + cooldown anti-bounce
- [x] `reset()` — limpia estado para nueva partida, preserva audioSettings
- [x] `unlock cg_id` — galería de CGs como meta-progreso en `db.gallery`
- [x] Galería — grid + lightbox + navegación teclado desde el menú
- [x] Letterbox 16:9 — el juego mantiene ratio en cualquier pantalla
- [x] Responsive táctil — HUD y botones con touch targets adecuados
- [x] Indicador "gira tu dispositivo" en portrait táctil
- [x] PWA — `manifest.json` con `orientation: landscape`
- [x] Derivación automática de basePath/voicePrefix en el panel de personajes
- [x] Export seed.js desde `/dev/characters.html`

---

## ✅ Completado — v0.0.6

- [x] `fx shake` — Renderer con PixiJS Ticker
- [x] `fx flash` — overlay DOM con WAAPI
- [x] `fx vignette` — overlay DOM con WAAPI
- [x] `goto escena fade:black` / `fade:white` — SceneManager con transición DOM
- [x] Service Worker básico + iconos PWA (`public/sw.js` + `manifest.json`)

---

## ✅ Completado — v0.0.7 (refactor de arquitectura)

- [x] `InstructionExecutor` extraído de Engine — responsabilidad única (`dispatch()` con switch; el handler map tipado queda para DRM-012)
- [x] Evaluador de condiciones puro: `src/core/conditions.ts`
- [x] `EngineHooks` — contrato explícito entre Engine e InstructionExecutor
- [x] `engine.state` privado — escritura solo a través de métodos de Engine
- [x] `engine.updateAudioVolume()` — punto único de escritura de volúmenes
- [x] `engine.sessionElapsedMs` — getter público, corrige bug HUD de tiempo
- [x] `SaveManager.#db` privado — Dexie completamente encapsulada
- [x] `SaveManager.listUnlockedCGs()` — elimina violación Law of Demeter
- [x] `SLOT_CONFIG` en `src/config/slots.js` — fuente única de verdad de slots
- [x] `SlotPanel`, `AudioPanel`, `GalleryPanel` — `get isOpen()` en los tres
- [x] `MenuSystem.#bindClick()` — helper único para binding de eventos
- [x] `MenuSystem.#handleEscapeKey()` — usa `isOpen` de paneles, sin DOM queries
- [x] Renderer — todos los campos `_` migrados a `#`
- [x] Renderer — API pública formal (`activateInstantMode`, `isSkipLocked`, `applyNarrationMode`)
- [x] Renderer — sistema de animaciones con regla de 3 casos (Ticker / WAAPI / rAF)
- [x] Renderer — `EASING` centralizado, `applyEase()` para Ticker
- [x] Renderer — overlays creados en `init()`, sin creación lazy
- [x] Tests de integración con Vitest (Engine + Executor + Parser + GameState) — ejecutables desde v0.0.8 (DRM-001)

---

## ✅ Completado — v0.0.8 (Sprint 1)

- [x] Vitest instalado, `npm test` (DRM-001)
- [x] `highWaterMark` por escena y sin off-by-one en el skip (DRM-003)

---

## Sin versión asignada — interfaz por pantallas

- [x] `MenuSystem` y sus paneles sustituidos por `src/ui/` en TypeScript (DRM-017)
- [x] Nuevo estilo visual de misterio y fantasía, con tokens en `src/ui/styles/`
- [x] Herramientas de `/dev` rediseñadas, con vista previa integrada en el editor
- [x] Aviso al llegar al final del guion
- [x] Pantallas propias de acertijo y resolución, con pose según el resultado (parte de DRM-072)
- [x] Intentos por puzzle con `attempts` (parte de DRM-073)
- [x] Datos de la novela separados del motor en `src/novel.ts`

---

## Pendiente

Todo el trabajo pendiente (prioridades, deuda técnica y milestones) se
gestiona en [`BACKLOG.md`](BACKLOG.md).

## Puesta en escena

- [x] Las animaciones esperan por defecto; `nowait` y `parallel … end` (DRM-050)
- [x] Cambio de pose con fundido cruzado (DRM-051)
- [x] Entradas y salidas: `fade`, `slide` por cualquier lado, `zoom`, `silhouette` (DRM-052)
- [x] `move`: sitio libre, tamaño, espejo y orden (DRM-053)
- [x] Cámara: `zoom`, `pan`, `roll`, `shake`, `reset` (DRM-056)
- [x] Renderer en TypeScript y dividido: Director, Stage, Typewriter (DRM-016)
- [x] Cargar vuelve a la frase o al acertijo en que se guardó
- [x] Las partidas aguantan cambios del guion y escenas renombradas (DRM-025)
- [x] Quien ya jugó recibe los guiones nuevos: el service worker los pide a la red
- [x] Velocidad del texto en Ajustes; modo automático según la longitud
- [x] Transiciones de cine en `bg.set` y `goto`: `iris`, `wipe`, `clock`, `burn` (parte de DRM-055)
- [x] Transiciones de estilo anime: `slash`, `shards`, `lines`, `eyes`, `whip`
- [ ] Ajustar tiempos por defecto tras probarlos en un navegador a 60 fps

## Pantalla de título

- [x] Portadas que cambian con la historia: título, fondo, personaje y música
- [x] Página «Título» del taller, con vista previa

## Historia

- [x] Tapiz de momentos en el título y en la pausa, que se teje al vivirlos
- [x] Página «Historia» del taller, con vista previa
- [x] Página «Ramas»: mapa de escenas, qué cambia cada elección y avisos
- [x] Actos y finales, con la página «Finales» (DRM-039, DRM-090)
- [ ] Galería de finales alcanzados (DRM-092)
- [ ] Volver a jugar una escena desde el tapiz

## Editor de escritura

- [x] Escritura visual sobre el `.dan`, con modo Código (CodeMirror 6)
- [x] Catálogo de comandos, formateador y posición de cada campo (DRM-109)
- [x] Fichas, botones y menú `/`
- [x] Guardar, abrir y crear escenas en `public/scripts/`
- [x] Avisos de contenido inexistente (parte de DRM-031; falta actor sin `pawn`)
- [x] «Probar desde aquí»
- [x] Organizador de escenas: capítulos, orden, estado y buscador `Ctrl+P` (DRM-101)
- [x] Renombrar y mover escenas, corrigiendo todo lo que las usa
- [x] «Insertar» (`Ctrl+K`), favoritos en la barra y búsqueda por lo que hace cada acción
- [x] Galería de transiciones con miniaturas en movimiento
- [x] Estilos de texto en el juego y desde la selección: menú «Estilo», Ctrl+B, Ctrl+I (DRM-036 y DRM-117)
- [x] Elecciones: `choice`, con ficha para escribir, ordenar y condicionar las opciones (DRM-040)
- [x] Página «Galería»: qué ilustraciones se desbloquean, con qué pista y en qué escena
- [ ] Buscar dentro del guion: necesita `@codemirror/search`

## Acertijos

- [x] Un archivo por acertijo en `public/puzzles/`, con validador en español (DRM-020 y DRM-021, solo acertijos)
- [x] Ocho piezas, siete cifrados y diez formas de responder (DRM-071, 075, 076, 077)
- [x] Hasta tres pistas que restan puntos, guardadas en la partida (parte de DRM-073 y DRM-074)
- [x] Editor con plantillas, vista previa real y «Probar en grande» (DRM-106)
- [x] Editar y crear desde el guion; «Jugar escena» abre el juego completo
- [x] Capítulo de prueba `pruebas/acertijos.dan` con cinco acertijos
- [ ] Monedas de pista (DRM-074)
- [ ] Simulaciones: jarras, cruzar el río, cerillas, piezas deslizantes
- [ ] Poner nombre definitivo al personaje «Detective»
