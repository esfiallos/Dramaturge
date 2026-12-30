# Dramaturge

Motor propio de novela visual (misterio, aventura, mundo fantástico). **Dramaturge es solo el motor**: la historia de Valeria y Miki es contenido de prueba y la novela real se hará con él. No meter en `src/core`, `src/modules` ni `src/ui` nada propio de una historia; eso va en `src/novel.ts`, `src/extensions/`, `public/`. TypeScript/JS sin frameworks, Vite, PixiJS, Dexie, Howler. Textos de UI, docs y commits en español.

## Comandos

- `npm run dev` (editor en `/dev/editor.html`, juego en `/`) · `npm test` · `npm run typecheck` · `npm run build` (tarda más de 1 min)
- Un solo test: `npx vitest run tests/parser.test.ts`

## Dónde está cada cosa

| Quiero tocar… | Ir a |
|---|---|
| Una pantalla del juego | `src/ui/screens/<nombre>/` (su `.ts` y su `.css`, nada más) |
| Título, primera escena y personaje de los acertijos | `src/novel.ts` |
| Acertijos: contenido / tipos, cifrados y revisión / ciclo / pantallas | `public/puzzles/<ID>.json` / `src/modules/puzzle/` / `PuzzleSystem.ts` / `src/ui/PuzzleFlow.ts`, `screens/puzzle`, `screens/verdict` |
| Mensajes cifrados en pantalla: lo que comparten / disco / cuaderno / signos que se tocan | `src/ui/screens/puzzle/desk.ts` / `disk.ts` / `notebook.ts` / `letters.ts` |
| Extensiones de la novela: los archivos / acertijos propios / comandos propios (`run`) | `src/extensions/` / `src/modules/puzzle/plugins.ts` / `src/core/storyCommands.ts` (guía: `docs/EXTENSIONES.md`) |
| Editor de acertijos (`/dev/puzzles.html`) | `dev/puzzles.ts`, `dev/puzzles/` (fichas a partir de `catalog.ts`) |
| Personajes: datos / panel y sus reglas (`/dev/characters.html`) | `public/characters.json` / `dev/characters.ts`, `dev/characters/rules.ts` |
| Doblaje: reglas / panel, ficha y grabadora | `dev/voices/lines.ts` / `dubbing.ts`, `recorder.ts` |
| Logo del motor | `src/ui/styles/art/logo.svg`, `public/assets/icons/` |
| Flujo entre pantallas, teclado, guardar/cargar | `src/ui/App.ts` |
| Colores, fuentes / marcos y botones / archivos de letra | `src/ui/styles/tokens.css` / `components.css` / `fonts.css`, `public/assets/fonts/` |
| Avance del guion / ejecutar una instrucción | `src/core/Engine.ts` / `src/core/InstructionExecutor.ts` |
| Partidas que aguantan cambios del guion / escenas renombradas | `src/core/anchor.ts` / `src/core/moved.ts`, `public/moved.json` |
| Lo leído entre partidas y hasta dónde llega «Saltar» | `src/core/ReadProgress.ts`, `Engine.canSkip` |
| Lenguaje `.dan` (Koedan) | `src/core/parser/` |
| Condiciones con `and`/`or`/`not`: leerlas / evaluarlas y decirlas · valores en el texto (`{flag.x}`) | `src/core/parser/conditionParser.ts` / `src/core/conditions.ts` · `src/core/values.ts` |
| Comandos que ofrece el editor (nombre, campos, ayuda) y cómo se escriben | `src/core/lang/commands.ts` / `format.ts` |
| Editor: dibujo / qué hace cada tecla y cambio / ficha / guardar | `dev/editor/document.ts` / `editing.ts` (puro, con tests) / `inspector.ts` / `files.ts` y `dev/server/` |
| Organizador de escenas: datos (nombre, orden, estado) / panel, elegir escena y reglas / buscador común | `public/scenes.json` / `dev/scenes/panel.ts`, `picker.ts`, `rules.ts` (puro, con tests) / `dev/shared/finder.ts` |
| Herramientas de escritura: búsqueda, palabras y favoritos / barra | `dev/editor/tools.ts` (puro, con tests) / `toolbar.ts` |
| Quién está en escena en cada punto del guion / panel «Reparto» | `src/core/lang/stage.ts` / `dev/editor/cast.ts` |
| Duraciones y curvas de las animaciones | `src/modules/stage/presets.ts` |
| Marcos / tarjetas y avisos / su CSS | `src/modules/stage/frames.ts` / `cards.ts` / `src/ui/screens/game/overlays.css` |
| Manchas / emociones / pasar la página | `src/modules/stage/splats.ts` / `moods.ts` / `paper.ts` (CSS en `overlays.css`) |
| Fichas: pantalla / datos | `src/ui/screens/cast/` / `public/characters.json` |
| Lugares y sus fondos: datos / página (`/dev/places.html`) y sus reglas | `public/places.json` / `dev/places.ts`, `dev/places/rules.ts` |
| Objetos del jugador: datos / buscarlos / pantalla / página (`/dev/items.html`) | `public/items.json` / `src/core/items.ts` / `src/ui/screens/inventory/`, `src/ui/itemPicture.ts` / `dev/items.ts` |
| Portadas y cuándo sale cada una: datos / página (`/dev/title.html`) y sus reglas / cuál toca | `public/title.json` / `dev/title.ts`, `dev/title/rules.ts` / `src/core/titles.ts` |
| Mapa de ramas y avisos (`/dev/branches.html`): análisis de los guiones / página | `dev/branches/map.ts` (puro, con tests) / `dev/branches.ts` |
| Finales: datos / página (`/dev/endings.html`) y sus reglas / cuál toca / evaluador de condiciones (también `if`) | `public/endings.json` / `dev/endings.ts`, `dev/endings/rules.ts` / `src/core/endings.ts` / `src/core/conditions.ts` |
| Tapiz de la historia: datos / página (`/dev/story.html`) y sus reglas / qué se teje / pantalla | `public/story.json` / `dev/story.ts`, `dev/story/rules.ts` / `src/core/story.ts` / `src/ui/screens/story/` |
| Galería: datos / página (`/dev/gallery.html`) y sus reglas / qué ve el jugador | `public/gallery.json` / `dev/gallery.ts`, `dev/gallery/rules.ts` / `src/core/gallery.ts` |
| Estilos del texto (`{rojo}`, `{b}`): reglas / pintarlos / colores | `src/core/markup.ts` / `src/modules/richText.ts` / `tokens.css`, `rich.css` |
| Elecciones: panel del juego / ficha del editor | `src/ui/screens/game/ChoicePanel.ts`, `choice.css` / `dev/editor/inspector.ts` |
| Duelos: rondas y tiempo / pantalla / escena de prueba | `src/modules/Duel.ts` (puro) / `src/ui/screens/game/DuelPanel.ts`, `duel.css` / `pruebas/duelo.dan` |
| Transiciones: cuáles hay y qué admiten / telón / las de estilo anime / galería del editor | `src/core/parser/transitions.ts` / `src/modules/stage/curtain.ts` / `cuts.ts` / `dev/editor/transitions.ts` |
| Ilustraciones (`cg`) y filtros / vídeo / texto animado y pausas | `src/modules/stage/Stage.ts`, `looks.ts`, `lookFilter.ts` / `video.ts` / `src/core/markup.ts`, `src/modules/Typewriter.ts`, `richText.ts` |
| Clima (`weather`) / texto a página completa (`mode nvl`) o sobre la escena (`mode screen`) y releer hacia atrás | `src/modules/stage/weather.ts` / `Engine.lookBack`, `InstructionExecutor.#typeOnPage`, `Renderer.showLine` |
| Idiomas: `t()` / qué campos se traducen / interfaz en inglés / página (`/dev/languages.html`) y sus reglas | `src/core/i18n.ts`, `src/ui/language.ts` / `src/core/texts.ts`, `src/modules/puzzle/texts.ts` / `src/ui/lang/en.ts` / `dev/languages.ts`, `dev/languages/rules.ts` |
| Interfaz de la novela: datos y menús / tema / pantalla de paneles / página (`/dev/interface.html`) y sus reglas | `public/interface.json`, `src/core/interface.ts`, `src/ui/components/menu.ts` / `src/ui/theme.ts` / `src/ui/screens/panel/` / `dev/interface.ts`, `dev/interface/rules.ts` |
| Aplicación de escritorio (`npm run desktop:build`, necesita Rust) | `src-tauri/`, «Escritorio» en `ARQUITECTURA.md` |
| Jugar sin conexión / lista de archivos con su huella | `public/sw.js` / `dev/server/fileList.ts` |
| Esferas y barrido / fondo vivo y parallax | `src/modules/stage/veils.ts` / `ambient.ts` |
| Música, sonidos y voz: mezcla, fundidos y bucles / volúmenes y tiempos por defecto | `src/modules/Audio.ts` / `src/core/audio.ts` |
| Personajes, fondo, cámara / cuadro de texto y fundidos | `src/modules/stage/` / `src/modules/Renderer.ts`, `Typewriter.ts` |
| Herramientas de desarrollo | `dev/` (piezas comunes en `dev/shared/`) |

## Reglas que rompen cosas si se ignoran

1. **Pantallas aisladas.** Solo una visible a la vez, la gestiona `ScreenManager`. Una pantalla no importa ni busca en el DOM a otra: avisa a `App` con callbacks. Su CSS empieza siempre por `.screen--<nombre>`.
2. **Executor:** cada handler devuelve `'next'`, `'wait'` (tras `hooks.setBlocked(true)`) o `{ jump }`. Nunca llama a `engine.next()`. Tras un `await`, comprobar `#epoch` antes de tocar el estado: el jugador pudo salir.
3. **`engine.isBlocked` es del motor.** La UI no lo escribe; el input se filtra en `App`.
4. **Instrucción nueva:** `Instruction.ts` → `Grammar.ts` → `Parser.ts` → `InstructionExecutor.ts` → `src/core/lang/format.ts` y `commands.ts` → `docs/KOEDAN.md`.
5. **Dexie:** nunca editar una `version(N)` publicada; añadir `version(N+1)`.
6. **Animaciones de la escena:** siempre con `Director` (Pixi y DOM); el texto, con `Typewriter`. Sin transiciones CSS, `element.animate()` ni `setTimeout`: un clic no podría completarlas. Lo que no termina nunca (fondo vivo), con `Director.loop`.
7. **La voz pertenece a su bloque:** la corta `Engine` al avanzar. `playVoice` recibe el nombre sin extensión.
8. **Páginas de `dev/`:** su CSS va con `<link>` en el HTML, no con `import`; si no, se ven un instante sin estilos.
9. **Textos de la interfaz:** siempre `t('…')`, con su inglés en `src/ui/lang/en.ts`. Al estado se guarda el original, sin traducir.
10. Módulos nuevos en `.ts`. Sin dependencias nuevas ni cambios de sintaxis Koedan sin confirmarlo antes.

## Para gastar menos tokens

- No leer `dist/`, `node_modules/`, `package-lock.json`, `public/assets/` ni `docs/SINTAXIS.md` (obsoleto).
- Los docs son largos: buscar la sección con grep y leer solo esa. `ARQUITECTURA.md` (motor), `KOEDAN.md` (lenguaje), `ACERTIJOS.md` (crear acertijos y añadir tipos), `BACKLOG.md` (historias `DRM-xxx`), `PRD.md` (producto), `rfc/KOEDAN-2.0.md`.
- `InstructionExecutor.ts`, `Engine.ts` y `tests/integration.test.ts` son grandes: leer por rangos.
