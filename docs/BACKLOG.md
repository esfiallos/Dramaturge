# Backlog — Dramaturge 1.0

> Derivado de [`PRD.md`](PRD.md). Sustituye la sección de pendientes de `TODO.md`.
> **Cadencia:** sprints de 1 semana · **Capacidad:** < 5 h/semana → **velocidad objetivo: 3 puntos/sprint**.
> **Escala:** 1 pt ≈ 1–1,5 h · 2 pts ≈ media sesión · 3 pts ≈ un sprint completo. Nada mayor de 3: si crece, se divide.

---

## Estado — 29 de diciembre de 2026

✅ hecha · 🟡 empezada: lo que falta va en negrita en su fila · sin marca, pendiente.

**En `main`:** todo lo hecho hasta hoy. Lo último en entrar:

- [Texto animado, ilustraciones, filtros y vídeo](https://github.com/esfiallos/Dramaturge/pull/58)

**En una rama, sin fusionar** (`feat/extensiones`): extensiones, cifrados más cómodos, limpieza interna, acertijos de historia y objetos.

**Por comprobar:** clima y transiciones en un móvil real; el instalador de escritorio, que necesita Rust.

## Plan hasta el MVP

| Paso | Qué | Historias |
|---|---|---|
| ✅ 1 | **Audio:** parar, fundir, bucles y varios sonidos a la vez | DRM-145 |
| ✅ 2 | **Lógica**, con la sintaxis ya aprobada en el [RFC](rfc/KOEDAN-2.0.md): sumar, `and`/`or`/`not`, `elif`, mostrar valores; y pedir texto al jugador | DRM-033, 034, parte de 037 |
| ✅ 3 | **Comodidad del jugador:** tamaño del texto, más ranuras y con miniatura, exportar partidas, botones táctiles y deslizar | DRM-110 y por definir |
| ✅ 4 | **Expresividad:** ilustraciones a pantalla completa, filtros, texto animado, pausas y vídeo | DRM-037, 054, 058 y 146 |
| ✅ 5 | **Extensiones:** acertijos y comandos propios sin tocar el motor; disco y cuaderno de cifrado más cómodos | DRM-070, 081 y 147 |
| ✅ | **Limpieza y objetos:** todo en TypeScript estricto, base sin tablas viejas, acertijos de historia y de paso, inventario y presentar | DRM-005, 015, 018, 019, 022, 073 y 148 |
| 6 | Capítulo demo, escrito por quien lleva la novela. **Al terminarlo empieza la novela real** | DRM-121 a 125 |

El guion de la demo (DRM-120) se escribe **en paralelo desde el paso 1**: enseña qué falta de verdad.

**Must sin paso asignado:** DRM-020, 055, 078, 104, 105 y 114, casi todas empezadas. Deshacer decisiones queda fuera por ahora. Entran si el guion de la demo las necesita.

**Después del MVP:** páginas nuevas del taller, escritorio (112), sprites animados (059) y archivo de acertijos (080). También buscar dentro del guion y volver a jugar una escena desde el tapiz.

---

## Proceso de sprint

| Momento | Qué | Duración |
|---|---|---|
| **Planning** (inicio) | Elegir ≤ 3 pts del tope del backlog. Revisar criterios de aceptación. | 10–15 min |
| **Trabajo** | Una rama por historia (`feat/DRM-0xx-slug`), un PR por historia. | — |
| **Review** (cierre) | Probar en el juego o en `/dev`: cada historia se demuestra funcionando, no solo "compila". | 10 min |
| **Retro** | Una línea: qué frenó, qué cambiar. Ajustar la velocidad real tras 3 sprints. | 5 min |

**Definition of Done:** criterios de aceptación cumplidos · tests añadidos o actualizados · typecheck + tests + build en verde en CI · docs (`KOEDAN.md`/`ARQUITECTURA.md`) actualizadas si cambia el lenguaje o un contrato · probado manualmente en navegador (y en táctil si afecta input/UI).

---

## Resumen y estimación inicial

> Estimación del 28 de noviembre, antes de empezar. Lo vigente es [«Plan hasta el MVP»](#plan-hasta-el-mvp).

| Épica | Must | Should | Could |
|---|---|---|---|
| E0 Fundaciones | 6 | — | — |
| E1 Migración TypeScript | 24 | — | — |
| E2 Contenido como datos | 13 | 2 | — |
| E3 Koedan 2.0 | 22 | 5 | — |
| E4 Director de escena | 23 | 5 | — |
| E5 Puzzles Layton | 26 | 3 | — |
| E6 Progresión y finales | 5 | 2 | — |
| E7 Editor del guionista | 27 | 7 | — |
| E8 Plataformas | 2 | 6 | — |
| E9 Vertical slice | 12 | — | — |
| **Total** | **~160** | **~30** | — |

A 3 pts/semana, **el MVP (solo Must) son ~53 sprints ≈ 12–13 meses** (el editor de bloques añadió ~12 pts Must). Formas de acortarlo, por orden de impacto: subir la capacidad semanal, recortar tipos de puzzle incorporados (el custom por plugin cubre los demás) o pasar las historias de ambiente (DRM-057/058) a Should. Se recalcula tras el sprint 3 con la velocidad real.

---

## E0 — Fundaciones y calidad

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-001 | Instalar Vitest, añadir `npm test` y hacer pasar los tests existentes | 2 | M | D1 | `vitest` en devDependencies; `npm test` en verde en local; tests rotos corregidos o marcados con issue. |
| ✅ DRM-002 | CI ejecuta tests en cada PR | 1 | M | D1 | `ci.yml` corre `npm test` antes de `build`; un test que falla bloquea el PR. |
| ✅ DRM-003 | Corregir `highWaterMark` entre escenas | 1 | M | D2 | `loadScript()` reinicia el progreso por escena; test de regresión: tras `goto`, el skip no salta líneas nuevas. (Solución provisional; la definitiva es DRM-091.) |
| ✅ DRM-004 | Limpiar deriva documental | 1 | M | D8 | README sin roadmap duplicado (apunta a BACKLOG); audio = Howler; archivos renombrados a `KOEDAN.md`/`WORKFLOW.md` o enlaces corregidos; `ConditionEvaluator` descrito como es; TODO.md enlaza a BACKLOG. |
| ✅ DRM-005 | Limpiar ramas mergeadas y prototipos | 1 | M | D9 | Ramas mergeadas borradas (las remotas, con confirmación previa); `legacy novel/` e `intento de factorizacion novel/` archivados fuera del flujo de trabajo. |

## E1 — Migración gradual a TypeScript

> Regla: un módulo se migra **justo antes** de tocarlo para una feature, salvo el núcleo (011–015), que se migra al inicio.

| ID | Historia | Pts | Prio | Criterios de aceptación |
|---|---|---|---|---|
| ✅ DRM-010 | Setup TS: `tsconfig` con `allowJs` + `checkJs`, `npm run typecheck`, CI | 2 | M | `.ts` y `.js` conviven; Vite compila; CI corre typecheck; JSDoc existente sin errores o con `// @ts-expect-error` documentado. |
| ✅ DRM-011 | Migrar `State` + `Character` + tipos de save | 2 | M | `GameState`, `SaveData` y `CharacterData` tipados; tests en verde. |
| ✅ DRM-012 | Migrar `Grammar` + `Parser`: `Instruction` como unión discriminada | 3 | M | Cada tipo de instrucción tiene interfaz propia; el `switch` de `dispatch()` pasa a un handler map tipado de forma exhaustiva (un tipo sin handler no compila). |
| ✅ DRM-013 | Migrar `SaveManager` + `db` | 2 | M | Dexie tipado; API pública con tipos de dominio. |
| ✅ DRM-014 | Migrar `Engine` + `InstructionExecutor` + `EngineHooks` | 3 | M | `EngineHooks` es una interfaz; tests de integración en verde. |
| ✅ DRM-015 | Migrar `SceneManager` + `Audio` | 2 | M | — |
| ✅ DRM-016 | Migrar `Renderer` (antes de E4) | 3 | M | API pública del renderer como interfaz; mocks de test tipados contra ella. |
| ✅ DRM-017 | Migrar `MenuSystem` + paneles | 3 | M | — |
| ✅ DRM-018 | Migrar herramientas `/dev` (antes de E7) | 2 | M | — `dev/server/` queda sin comprobar tipos (`@ts-nocheck`): necesita `@types/node`. |
| ✅ DRM-019 | Activar `strict`, quitar `allowJs` | 2 | M | Cero `.js` en `src/`; `strict: true`; CI en verde. |

## E2 — Contenido como datos

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| 🟡 DRM-020 | Diseñar formato de contenido y validador de esquema | 2 | M | C1, C2 | Decisión documentada (JSON o bloques `.dan`); `characters`, `puzzles`, `cgs` y `endings` definidos; el validador da errores en español con ruta del campo. **Los acertijos tienen validador; falta revisar el resto del contenido.** |
| ✅ DRM-021 | `ContentLoader`: el motor lee personajes/puzzles de archivos, no de la DB | 3 | M | C1 | `pawn` y `puzzle` funcionan con contenido de archivos; `seed.js` eliminado. |
| ✅ DRM-022 | Migración Dexie: la DB solo guarda datos del jugador | 2 | M | C3 | Nueva `version(N+1)` retira `characters`/`puzzles`/`inventory`; los saves y la galería existentes sobreviven (test). Hecho en la versión 4. |
| ✅ DRM-023 | `/dev/characters.html` edita `characters.json` en disco | 3 | M | C4 | Guardar escribe el archivo vía el endpoint del dev server (depende de DRM-100). |
| 🟡 DRM-024 | Manifiesto de assets generado en build | 2 | S | C5, D7 | `resolveAudioPath`/fondos usan el manifiesto; sin `fetch HEAD`; funciona offline con SW. **El build ya escribe `files.json` para jugar sin conexión; las imágenes aún prueban formatos.** |
| ✅ DRM-025 | Saves robustos: `saveVersion` + anclaje estable de línea | 3 | M | §6 | Un save hecho antes de editar un `.dan` (añadir líneas arriba) reanuda en la línea correcta o avisa; saves antiguos migrados. Hecho con huellas de la escena (`src/core/anchor.ts`); también siguen a una escena renombrada. |

## E3 — Koedan 2.0

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-030 | El parser devuelve `diagnostics[]` | 2 | M | K1 | `{línea, col, severidad, mensaje, sugerencia}`; "¿quisiste decir…?" por distancia de edición; sin `console.warn` como único canal. |
| ✅ DRM-032 | **RFC Koedan 2.0**: especificación de la sintaxis nueva | 2 | M | K3–K9, K11, SC1–SC6 | Documento con la sintaxis de marcado, variables, condiciones, `choice`, `act`/`ending`, `nowait`/`parallel`, `cg`, `move`, cámara, partículas/filtros. Cumple K11: tabla instrucción → bloque del modo Escritura, forma canónica de cada construcción y rangos de columna por campo; define el salto de línea forzado dentro de un diálogo. **Revisado y aprobado por el usuario** antes de implementar. |
| ✅ DRM-031 | Validación semántica contra el contenido | 3 | M | K2 | Actor sin `pawn`, pose inexistente, asset, puzzle y escena de `goto` inexistentes → diagnóstico. |
| ✅ DRM-033 | Variables numéricas y aritmética | 2 | M | K3 | `set flag.x += 1`, `set score += 10`, comparaciones en `if`; se guardan en el save. `coins +1` y `set coins += 1` valen igual. También `input flag.x "…"` para preguntar un texto. |
| ✅ DRM-034 | Condiciones compuestas `and`/`or`/`not` | 2 | M | K4 | Precedencia documentada; evaluador puro (`conditions.ts`) con tests de tabla. Incluye `elif` y paréntesis (RFC §6). |
| ✅ DRM-035 | Comillas escapadas y texto multilínea | 1 | S | K9 | `\"` y continuación de línea; tests. |
| ✅ DRM-036 | Marcado de texto: colores y estilos | 3 | M | K5 | Rojo/azul/dorado, negrita y cursiva dentro del typewriter y del backlog. |
| ✅ DRM-037 | Marcado de texto: animación y pausas | 3 | M | K5 | Temblor, onda, aparición lenta y `{p 0.5}`; el skip y el modo instantáneo los respetan. Incluye `{br}`. Hecho: mostrar valores, `{flag.x}`, `{score}`, `{coins}` (RFC §4.2). |
| ✅ DRM-038 | Modo NVL (texto a pantalla completa) | 3 | M | K6 | `mode nvl`/`mode adv`; acumulación de párrafos, limpiar página; se restaura desde el save. |
| ✅ DRM-039 | `act` y `ending` | 2 | M | K7 | `act` registra el acto actual (visible en el slot de guardado); `ending` dispara el flujo de finales (E6). |
| ✅ DRM-040 | Menú de elecciones `choice` … `endchoice` | 3 | S | K8 | Opciones con efectos sobre flags y variables; se integra con skip y rollback-safe. |
| ✅ DRM-140 | Releer hacia atrás | 2 | M | — | Solo el texto: escena, música y decisiones no se mueven. Botón, ←, RePág y rueda. |
| DRM-041 | Compatibilidad y migración `.dan` 1.x | 1 | S | K10 | Los scripts actuales parsean o un script los migra. |

## E4 — Director de escena (estilo Umineko)

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-050 | Modelo de bloqueo de animaciones: esperar por defecto, `nowait`, `parallel` | 3 | M | SC1, D7 | `show`/`hide` esperan su animación; bloques en paralelo terminan juntos; el skip lo acorta todo. |
| ✅ DRM-051 | Cambio de pose con fundido cruzado | 2 | M | SC2 | Sin parpadeo entre poses; duración configurable. |
| ✅ DRM-052 | Entradas/salidas: slide por cualquier lado, zoom, disolución, silueta | 3 | M | SC2 | Cada efecto disponible en `show`/`hide`; restauración correcta desde el save. |
| ✅ DRM-053 | `move`: posiciones libres, orden z, escala, voltear | 3 | M | SC3 | `move valeria to 0.7 0.6s easeOut`; el resize mantiene posiciones relativas. |
| ✅ DRM-054 | CG a pantalla completa con dissolve/wipe | 2 | M | SC4 | `cg show`/`cg hide`; desbloqueo automático en galería; restauración desde el save. |
| 🟡 DRM-055 | Transiciones con máscara (imagen de escala de grises) | 2 | M | SC4 | Usable en `bg`, `cg` y `goto`; máscaras en `assets/masks/`. Hechas sin imagen, en `bg.set` y `goto`: `iris`, `wipe`, `clock`, `burn`, `slash`, `shards`, `lines`, `eyes` y `whip`. Ideas para después: pétalos, pincelada de tinta, franjas diagonales. **Falta decidir si aún hace falta la máscara con imagen.** |
| ✅ DRM-056 | Cámara: zoom, paneo, enfoque, shake generalizado | 3 | M | SC5 | Afecta fondo y sprites (no la UI); `camera reset`. |
| ✅ DRM-057 | Partículas: lluvia, niebla, nieve, brasas | 3 | M | SC6 | `weather rain on/off` con intensidad; 60 fps en móvil medio. Falta medirlo en un móvil real. |
| ✅ DRM-058 | Filtros de color: sepia, desaturar, tinte, glitch | 2 | M | SC6 | Por capa (fondo / personajes / todo); con transición. |
| DRM-059 | Sprites animados: parpadeo y boca al hablar | 3 | S | SC7 | Spritesheet o capas declaradas en el contenido; boca sincronizada con el typewriter/voz. |
| 🟡 DRM-060 | Parallax de fondos | 2 | S | SC8 | Fondos por capas con desplazamiento ligado a la cámara. **El fondo se mueve con profundidad según la cámara; faltan fondos por capas.** |

## E5 — Puzzles al estilo Layton

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-070 | API de plugins de puzzle | 3 | M | P1 | `registerAnswer` y `registerPiece`: solo ven inventario, flags y sonido. Pistas, puntos e intentos los lleva el motor. También `registerCommand`, para órdenes propias (`run`). |
| ✅ DRM-071 | Portar MULTIPLE_CHOICE / FREE_TEXT / INVENTORY a plugins | 2 | M | P1 | Comportamiento idéntico; tests. |
| ✅ DRM-072 | Layout común de pantalla de puzzle | 3 | M | P4 | Enunciado, área interactiva, botones Pista/Enviar/Salir, animación de correcto/incorrecto; táctil y ratón. |
| ✅ DRM-073 | Configuración por puzzle | 3 | M | P2 | Intentos, obligatorio/opcional, puntaje base y penalización, política al agotar intentos; definidos en `puzzles.json`. De historia (obligatorio: fallar rebaja el premio, pero hay que resolverlo) o de paso (se puede dejar). |
| ✅ DRM-074 | Monedas de pista | 3 | M | P3 | Se ganan con `coins +1` (o hotspots) y se gastan por pista con coste por pista; persisten en el save; UI de pistas con 3 niveles. |
| ✅ DRM-079 | Puntaje acumulado (estilo *picarats*) | 1 | M | P7 | `PuzzleResult.score` se suma al estado; consultable en condiciones (`if score >= 100`). |
| ✅ DRM-075 | Tipo: candado / combinación | 2 | M | P5 | Ruedas numéricas o de símbolos configurables. |
| ✅ DRM-076 | Tipo: ordenar / arrastrar piezas | 3 | M | P5 | Arrastrar con ratón y táctil; validación del orden. |
| ✅ DRM-077 | Tipo: hotspot sobre imagen | 2 | M | P5 | Regiones definidas en contenido; tolerancia configurable. |
| 🟡 DRM-078 | Tipo: deducción / presentar evidencia / acusar | 3 | M | P6 | Elegir evidencia del inventario o un sospechoso de una lista; respuestas parciales con texto propio. **Se presenta un objeto, y cada equivocado puede tener su respuesta. Falta acusar: por ahora se hace con `choice`.** |
| ✅ DRM-081 | Guía "Cómo crear un puzzle custom" | 1 | M | P1 | `EXTENSIONES.md`, con «Interruptores» y «Latido» de ejemplo. |
| ✅ DRM-147 | Cifrados cómodos de jugar | 2 | S | — | El mensaje se lee al girar el disco; sus signos se tocan; el cuaderno tiene teclado propio y avisa de letras repetidas. |
| ✅ DRM-148 | Objetos con nombre, imagen y descripción | 3 | M | — | Página «Objetos»; inventario en la barra, en Pausa y con la tecla `I`; se eligen de una lista en el guion y en los acertijos; aviso si uno no existe. |
| ✅ DRM-149 | Duelos rápidos con tiempo límite | 3 | M | — | `duel` con rondas de 2 o 3 opciones; la escena cuenta si se acierta, sin mensajes; diálogos entre rondas; se gana con más de la mitad y, si no, se repite entero; la pausa detiene el tiempo; ajuste de más tiempo o sin límite; fichas en el editor. |
| ✅ DRM-150 | Texto directo sobre la escena | 2 | M | K6 | `mode screen`: sin cuadro, legible sobre fondos claros y oscuros; se acumula, se relee y se guarda como `mode nvl`. |
| DRM-080 | Archivo de puzzles en el menú | 3 | S | P8 | Lista de resueltos con su puntaje; rejugar sin afectar la partida. |

## E6 — Progresión y finales

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-090 | `endings.json` + evaluador de reglas | 2 | M | F1 | `ending` evalúa las reglas en orden (puntaje, flags) y salta a la escena final correspondiente; tests de tabla. |
| ✅ DRM-091 | Lectura global entre partidas | 3 | M | F3 | Registro persistente de líneas leídas por escena + ID estable; el skip solo salta texto leído en cualquier partida. |
| ✅ DRM-092 | Galería de finales | 2 | S | F2 | Finales alcanzados visibles en el menú; los no alcanzados como `?`. |

## E7 — Editor del guionista

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| ✅ DRM-100 | Plugin del dev server de Vite: API para listar/leer/escribir scripts y contenido | 2 | M | W3 | Solo activo en `npm run dev`; rutas restringidas a `public/scripts` y `content/`. |
| ✅ DRM-101 | Explorador de escenas + guardar en disco | 2 | M | W3 | Crear, abrir, renombrar y guardar `.dan` desde el editor. Hecho: panel por capítulos, `Ctrl+P`, título, orden, estado, duplicar, renombrar, mover y borrar. |
| ✅ DRM-102 | Panel de diagnósticos en vivo | 2 | M | W1 | Actualización al escribir (con debounce); clic → línea; subrayado en el texto. |
| ✅ DRM-103 | Resaltado de sintaxis (CodeMirror 6) | 3 | M | W2 | Gramática Koedan; tema acorde al diseño del motor. |
| 🟡 DRM-104 | Autocompletado contextual | 3 | M | W2 | Instrucciones, actores, poses del actor, assets, puzzles y escenas, según la posición del cursor. **Hechos el menú «/» y los desplegables de las fichas; falta completar al escribir en modo Código.** |
| 🟡 DRM-105 | Preview jugable desde una línea | 3 | M | W4 | "Jugar desde aquí" con flags/inventario/puntaje iniciales configurables. **Hecho «Probar desde aquí», que deduce el estado del guion; falta elegirlo a mano.** |
| ✅ DRM-106 | Editor de puzzles y finales | 3 | S | W5 | Formulario por tipo de puzzle con botón "Probar"; editor de reglas de finales. |
| 🟡 DRM-107 | Referencia Koedan integrada | 1 | S | W6 | Panel lateral con búsqueda y ejemplos insertables. **El menú «/» e «Insertar» explican cada acción; falta el panel con ejemplos.** |
| ✅ DRM-108 | Exportador de voz adaptado a 2.0 | 1 | S | W7 | CSV con el ID estable de línea. |
| ✅ DRM-109 | Formateador canónico de `.dan` | 2 | M | K11 | `format(parse(x))` es idempotente; los scripts de ejemplo no cambian de significado; alternar modos no genera diffs. |
| ✅ DRM-113 | Modo Escritura: render de bloques sobre CodeMirror | 3 | M | W8 | Diálogo, narración, fondo y puzzle se dibujan como bloques; la línea con el cursor muestra el código real; botón "Ver código / Ver escritura"; los diagnósticos se marcan sobre el bloque. |
| 🟡 DRM-114 | Modo Escritura: condiciones y bloques anidados | 2 | M | W8 | `if`/`else`/`endif` como bloque plegable con zonas "Si" / "Si no" donde se añaden bloques; no se puede dejar un bloque sin cerrar. **Se insertan ya cerrados y con sangría; falta plegarlos.** |
| ✅ DRM-115 | Barra de bloques: insertar | 3 | M | W9 | Botones Diálogo, Narración, Condición, Puzzle, Fondo, Audio, Efecto; insertan la forma canónica en el cursor; comillas escapadas solas. |
| ✅ DRM-116 | Edición de campos dentro del bloque | 2 | M | W9 | Personaje, pose, puzzle, asset y escena se cambian con desplegables del contenido real (reusa DRM-104); el texto se edita en línea. |
| ✅ DRM-117 | Estilos de texto desde la selección | 2 | S | W10 | Seleccionar un fragmento + botón aplica el marcado de DRM-036/037; se ve con el estilo en el modo Escritura. |

> El aspecto y el catálogo exacto de bloques de DRM-113–117 se pulen en cada review con el guionista; los criterios de arriba son el mínimo.

## E8 — Plataformas

| ID | Historia | Pts | Prio | Ref | Criterios de aceptación |
|---|---|---|---|---|---|
| 🟡 DRM-110 | Táctil: tocar para avanzar, deslizar para el backlog | 2 | M | X2 | Pasa por el InputGate; probado en móvil real. **Hecho: tocar, deslizar y botones más grandes; falta probarlo en un móvil real.** |
| 🟡 DRM-111 | PWA offline con precache generado en build | 3 | S | X3 | Hecho sin `vite-plugin-pwa`: instalable en móvil y lo ya visto se juega sin conexión. Falta descargar la novela entera de una vez y el aviso de "nueva versión". |
| 🟡 DRM-112 | Empaquetado desktop con Tauri | 3 | S | X4 | Ejecutable de Windows; saves en almacenamiento persistente. Preparado en `src-tauri/`; falta compilarlo y probarlo (necesita Rust). |
| ✅ DRM-141 | Traducciones | 5 | S | — | Selector en Ajustes, interfaz en inglés, página «Idiomas» con lo que falta; las partidas valen en todos los idiomas. |
| ✅ DRM-142 | Menús, paneles y aspecto propios | 5 | S | — | Página «Interfaz»: colores, letras, marcos, orden de botones, paneles y CSS. |
| ✅ DRM-143 | Galería con cajas cerradas y texto propio | 2 | S | — | Se ve cuántas hay sin revelarlas; al ampliar, pantalla entera, descripción y texto aparte. |
| ✅ DRM-144 | Tapiz a toda la pantalla | 2 | S | — | Bordado en oro sobre la noche de la novela, sin marco; sigue los colores de «Interfaz». |

## E9 — Vertical slice (criterio de salida del MVP)

| ID | Historia | Pts | Prio | Criterios de aceptación |
|---|---|---|---|---|
| DRM-120 | Guion de la escena demo (lo escribe la persona guionista en el editor) | — | M | ~15 min de juego; tarea del guionista, fuera de la velocidad del dev. |
| DRM-121 | Puzzle custom de la demo como plugin | 3 | M | Implementado solo con la API pública de DRM-070. |
| DRM-122 | Integración de assets de la demo | 3 | M | Fondos, sprites, CG, máscara, música y efectos en su sitio; sin diagnósticos pendientes. |
| DRM-123 | Test de integración de la vertical slice | 2 | M | Recorre los dos finales de forma automatizada. |
| DRM-124 | Playtest + ronda de correcciones | 3 | M | ≥ 2 testers; hallazgos convertidos en historias. |
| DRM-125 | Prueba de saves entre builds | 1 | M | Guardar en el build N, actualizar al N+1 y reanudar correctamente. |

---

## Audio

| ID | Historia | Pts | Prio | Criterios de aceptación |
|---|---|---|---|---|
| ✅ DRM-145 | Audio completo | 3 | M | Módulo en TypeScript; parar y fundir la música; sonidos en bucle y varios a la vez; la partida guarda los bucles; el volumen del jugador se respeta siempre; fichas en el editor. |
| ✅ DRM-146 | Vídeo a pantalla completa | 2 | S | `video nombre [volumen]`, WebM o MP4; se salta con dos clics; se detiene en las pausas; si falta el archivo, la historia sigue. |

---

## Rendimiento y tiempos

| ID | Historia | Pts | Prio | Criterios de aceptación |
|---|---|---|---|---|
| ✅ DRM-130 | Música de fondo en streaming | 1 | M | Suena sin esperar a descargar el archivo completo. |
| ✅ DRM-131 | Duraciones unificadas | 1 | M | Una sola regla (`2s`, `500ms`) para `bg.set`, `wait` y `fx`. |
| ✅ DRM-132 | Recordar el formato de cada imagen | 1 | M | Cada imagen prueba formatos una sola vez por sesión. |
| ✅ DRM-133 | Animaciones que no se pisan | 2 | M | Una animación nueva cancela la anterior sobre el mismo objeto. |
| DRM-134 | Medir el rendimiento | 1 | M | FPS y tiempos de carga medidos y anotados aquí. |

---

## Plan de sprints inicial

> Se conserva como referencia. Lo vigente es [«Plan hasta el MVP»](#plan-hasta-el-mvp).

### Detallado (sprints 1–8)

| Sprint | Meta (se prueba en la review) | Historias | Pts |
|---|---|---|---|
| **S1** | Los tests corren y el skip no se salta texto nuevo | DRM-001, DRM-003 | 3 |
| **S2** | CI fiable y repo limpio | DRM-002, DRM-004, DRM-005 | 3 |
| **S3** | TypeScript convive con JS; RFC del lenguaje arrancado | DRM-010, DRM-035 | 3 |
| **S4** | Sintaxis de Koedan 2.0 aprobada | DRM-032 (+ revisión del usuario) | 2 |
| **S5** | Estado y saves tipados | DRM-011, DRM-079* | 3 |
| **S6** | Instrucciones tipadas de forma exhaustiva | DRM-012 | 3 |
| **S7** | El guionista ve errores claros (en tests/consola del editor) | DRM-030, DRM-013** | 4 |
| **S8** | Núcleo del motor tipado | DRM-014 | 3 |

\* DRM-079 se adelanta porque es pequeña y define el campo `score` del estado tipado.
\** S7 queda en 4 pts a propósito; si la velocidad real de S1–S6 es menor, DRM-013 pasa a S8.

### Hoja de ruta por fases (a partir de S9; se replanifica cada 3 sprints)

| Fase | Sprints aprox. | Épicas | Hito demostrable |
|---|---|---|---|
| F1 — Núcleo tipado y contenido | S9–S15 | DRM-015, E2 (020–023, 025), DRM-100 | Personajes/puzzles en archivos; saves robustos. |
| F2 — Editor de bloques + lenguaje | S16–S28 | DRM-018, 031, 033, 034, 101–104, 109, 113–116, 039 | El guionista escribe una escena en el modo Escritura, con bloques, desplegables y errores en vivo, sin ver la sintaxis. |
| F3 — Puesta en escena | S29–S39 | DRM-016, E4 (050–058), 036–038 | Escena de prueba con CG, máscara, cámara, lluvia y texto rojo. |
| F4 — Puzzles Layton | S40–S49 | E5 (070–078, 081), DRM-017 | 4 tipos de puzzle con pistas y puntaje. |
| F5 — Finales + preview | S50–S52 | DRM-090, 091, 105, 110, 019 | Dos finales según el puntaje; jugar desde cualquier línea. |
| F6 — Vertical slice | S53–S57 | E9 | **MVP: empieza la novela real.** |
| Post-MVP | — | Should restantes (040, 059, 060, 080, 092, 106–108, 111, 112, 117, 024, 041) | Versión 1.0 publicable. |

DRM-018 (migrar `/dev` a TS) pasa de F5 a F2: el editor de bloques se construye sobre `/dev`, así que conviene tiparlo antes.
