# PRD — Dramaturge 1.0

> Documento de requisitos del producto. Fuente de verdad para el alcance, las decisiones y el criterio de salida del MVP.
> Backlog derivado: [`BACKLOG.md`](BACKLOG.md) · Versión del documento: 1.1 (editor de bloques: K11, W8–W10) · Fecha: 2026-11-28 · Estado del motor al redactar: v0.0.7 (JS vanilla)

---

## 1. Visión

Dramaturge es un **motor propio para una novela visual de misterio concreta**. No compite con Ren'Py como herramienta genérica: existe porque la novela necesita dos cosas que un motor genérico no da con el nivel de control deseado:

1. **Puzzles integrados al estilo *Professor Layton*** — variados, interactivos, a veces únicos, con pistas y puntaje.
2. **Puesta en escena al estilo *Umineko*** — atmósfera, apariciones y movimientos de personajes, CGs completos con transiciones, efectos de texto.

El lenguaje **Koedan** (`.dan`) es la pieza que hace posible el producto: un guionista **no técnico** escribe la novela como si redactara un guion con acotaciones, y esas acotaciones se convierten en instrucciones del motor.

> La novela actual (Valeria / Miki) es **placeholder**. La novela real no empieza hasta que el motor cumpla el criterio de salida del MVP (§9).

## 2. Usuarios

| Persona | Rol | Necesita |
|---|---|---|
| **Guionista** (no técnico) | Escribe escenas, diálogos, puesta en escena, invoca puzzles | Lenguaje legible, errores claros en español con línea y sugerencia, autocompletado, preview inmediato. Nunca tocar código ni la DB. |
| **Dev** (autor del motor) | Construye motor, puzzles custom, herramientas | Contratos tipados, tests, API de plugins para puzzles, arquitectura documentada. |
| **Jugador** | Juega en web, móvil o desktop | Lectura fluida, saves fiables, puzzles justos con pistas, ambiente inmersivo, offline. |

## 3. Objetivos y no-objetivos

### Objetivos 1.0
- O1 — Un guionista no técnico puede escribir y probar un capítulo completo **sin ayuda del dev**.
- O2 — El motor soporta la gama de puzzles Layton: incorporados + custom vía plugin.
- O3 — La puesta en escena alcanza el nivel Umineko (ver §5.4).
- O4 — Progresión por actos con **múltiples finales** determinados por el resultado acumulado de puzzles y decisiones.
- O5 — Código migrado gradualmente a **TypeScript** con tests en CI.
- O6 — Jugable en web (GitHub Pages), PWA offline y desktop empaquetado.

### No-objetivos 1.0
- Motor genérico para terceros (documentación pública, estabilidad de API para externos).
- Multiidioma (1.0 es **solo español**; el formato no debe impedir i18n futuro, pero no se construye).
- Live2D / Spine (se usan spritesheets y capas; reevaluar post-1.0).
- Sistema de investigación libre / exploración de escenas tipo point-and-click fuera de puzzles.
- Accesibilidad avanzada (se mantienen velocidad de texto y volúmenes; el resto post-1.0).

## 4. Estado actual (diagnóstico v0.0.7)

**Fortalezas:** arquitectura limpia y documentada (Engine/InstructionExecutor/EngineHooks, parser table-driven, SaveManager encapsulado, regla de animación Ticker/WAAPI/rAF), JSDoc typedefs, saves con restauración visual, galería, auto/skip/backlog, PWA básica, CI de build y deploy.

**Problemas detectados en el análisis:**

| # | Hallazgo | Impacto |
|---|---|---|
| D1 | `tests/integration.test.js` importa `vitest`, pero vitest **no está en `package.json`** ni hay script `test`; CI solo hace build. | Los tests no corren; el TODO los marca como completados. |
| D2 | `highWaterMark` es un único índice por partida y **no se reinicia en `loadScript()`** (goto). | El skip trata como "leídas" líneas no vistas de la escena siguiente. Con múltiples finales, además, se necesita lectura **global entre partidas**. |
| D3 | Personajes y puzzles viven en IndexedDB vía `seed.js`, que solo corre con la DB vacía. | Jugadores existentes **no reciben** personajes/puzzles nuevos; el contenido queda fuera del control de versiones real. |
| D4 | Koedan no tiene menú de elecciones, variables numéricas/aritmética, condiciones compuestas, marcado de texto ni comillas escapadas. | Bloquea finales por puntaje y efectos de texto Umineko. |
| D5 | Errores del parser solo en `console.warn`; líneas desconocidas se ignoran. | Inaceptable para guionista no técnico. |
| D6 | Puzzles cerrados en 3 tipos, un intento, sin pistas ni puntaje. | No alcanza el modelo Layton. |
| D7 | `SPRITE_SHOW/HIDE` no esperan la animación; `resolveAudioPath` usa `fetch HEAD` (falla con SW). | Deuda conocida; bloquea la puesta en escena encadenada. |
| D8 | Deriva documental: README roadmap desactualizado, "HTMLAudioElement" vs Howler, enlaces `KOEDAN.md`/`WORKFLOW.md` con mayúsculas que no existen en Linux, `ConditionEvaluator` documentado como clase. | Confusión; enlaces rotos en GitHub. |
| D9 | Ramas ya mergeadas sin borrar; dos prototipos fuera del repo (`legacy novel/`, `intento de factorizacion novel/` en TS). | Ruido. El prototipo TS no se reutiliza (modelo distinto, 219 líneas). |

## 5. Requisitos funcionales

Prioridad MoSCoW: **M** = Must (MVP) · **S** = Should (1.0) · **C** = Could (post-1.0).

### 5.1 Lenguaje Koedan 2.0
| ID | Requisito | Prio |
|---|---|---|
| K1 | Diagnósticos: el parser devuelve una lista de errores/avisos `{línea, columna, mensaje en español, sugerencia}` (p. ej. "¿quisiste decir `valeria:triste`?"). Nada se ignora en silencio. | M |
| K2 | Validación semántica contra el contenido: actor no cargado con `pawn`, pose inexistente, asset inexistente, puzzle inexistente, `goto` a escena inexistente. | M |
| K3 | Variables numéricas y aritmética: `set score += 10`, `set var.x = 3`; comparación en `if`. | M |
| K4 | Condiciones compuestas `and` / `or` / `not` y bloques anidados. | M |
| K5 | Marcado en línea dentro de textos: color/estilo (`{rojo}…{/rojo}`, negrita, cursiva), animación (temblor, onda, lento), pausas (`{p 0.5}`). Sintaxis final a definir en el sprint de diseño del lenguaje. | M |
| K6 | Modo NVL / texto a pantalla completa (`mode nvl` / `mode adv`). | M |
| K7 | Estructura de actos y finales: `act "Acto I"`, `ending verdadero`. | M |
| K8 | Menú de elecciones del jugador (`choice` … `endchoice`) que fija flags. Rumbo general fijo; las elecciones suman/restan. | S |
| K9 | Comillas escapadas y texto multilínea. | S |
| K10 | Versionado del lenguaje y guía de migración `.dan` 1.x → 2.0 (los scripts actuales deben seguir parseando o tener migración automática). | S |
| K11 | **Sintaxis apta para el editor de bloques (W8):** cada instrucción corresponde a un bloque visual; existe una única forma canónica de escribir cada construcción; el parser expone el rango de columnas de cada campo (actor, pose, texto, voz…) para poder editarlo por separado. | M |

### 5.2 Contenido como datos
| ID | Requisito | Prio |
|---|---|---|
| C1 | Personajes, puzzles, CGs y finales se definen en **archivos de contenido versionados** (`content/*.json` o equivalente) incluidos en el build. | M |
| C2 | Esquema validado al cargar (dev: error claro; prod: fallo controlado). | M |
| C3 | IndexedDB queda **solo para datos del jugador**: saves, galería, puzzles resueltos, lectura global, ajustes. Migración Dexie que retira las tablas `characters`/`puzzles` sin perder saves. | M |
| C4 | `/dev/characters.html` edita los archivos de contenido (no exporta `seed.js`). | M |
| C5 | Manifiesto de assets generado en build (formatos disponibles), que sustituye `fetch HEAD` (D7). | S |

### 5.3 Puzzles al estilo Layton
| ID | Requisito | Prio |
|---|---|---|
| P1 | **API de plugins de puzzle**: registro por tipo, ciclo de vida `mount(container, config, ctx) → Promise<Resultado>` / `unmount()`, acceso controlado a inventario, flags y audio. Los tipos actuales se reescriben como plugins. | M |
| P2 | **Configuración por puzzle**: intentos (n o ilimitados), obligatorio/opcional, puntaje base con penalización por fallo, pistas (n, coste), política al agotar intentos (ramificar con `fail:` o forzar reintento). | M |
| P3 | Sistema de pistas con moneda (equivalente a las monedas de pista de Layton): se ganan en escenas/puzzles, se gastan en pistas, persisten en el save. | M |
| P4 | Layout de pantalla de puzzle común: enunciado, área interactiva, botones de pista/enviar/salir, pantallas de correcto/incorrecto con animación. Táctil y ratón. | M |
| P5 | Tipos incorporados nuevos: **candado/combinación**, **ordenar/arrastrar piezas**, **hotspot sobre imagen** (señalar el punto correcto). | M |
| P6 | **Deducción / presentar evidencia**: elegir del inventario/evidencias o acusar a un sospechoso en una lista. | M |
| P7 | Puntaje acumulado (equivalente a los *picarats*) que alimenta la lógica de finales (§5.5). | M |
| P8 | Archivo de puzzles en el menú: rejugar puzzles resueltos (meta-progreso). | S |
| P9 | Más tipos: puzzle deslizante, conectar puntos/líneas, balanzas/lógica. | C |

### 5.4 Director de escena (puesta en escena estilo Umineko)
| ID | Requisito | Prio |
|---|---|---|
| SC1 | Las animaciones bloquean o no de forma explícita: por defecto se espera a que terminen; `parallel … end` / sufijo `nowait` para simultáneas (resuelve D7). | M |
| SC2 | Cambio de pose con fundido cruzado; apariciones/salidas: fade, slide desde cualquier lado, zoom, disolución, silueta. | M |
| SC3 | Movimiento de personajes: `move valeria to right 0.6s ease`, posiciones libres además de slots, orden z, escala, voltear. | M |
| SC4 | CGs a pantalla completa (`cg show cg_01 dissolve 1s`) con transiciones: disolución, cortinilla, **transiciones con máscara** (imagen en escala de grises como en los VN clásicos). | M |
| SC5 | Cámara: zoom, paneo, enfoque sobre un punto, sacudida (generaliza `fx shake`). | M |
| SC6 | Ambiente: partículas (lluvia, niebla, nieve, brasas) y filtros de color (sepia, desaturar, tinte, glitch) por capa. | M |
| SC7 | Sprites animados por spritesheet: parpadeo automático y boca al hablar (sincronizada con el typewriter/voz). | S |
| SC8 | Parallax de fondos en capas. | S |
| SC9 | Biblioteca de "presets" de puesta en escena reutilizables (macros del guionista). | C |

### 5.5 Progresión y finales
| ID | Requisito | Prio |
|---|---|---|
| F1 | Estructura de actos con rumbo fijo; puntaje de puzzles + flags de elecciones determinan el final mediante reglas declaradas en contenido (`endings.json`: condiciones → escena final). | M |
| F2 | Galería de finales alcanzados (meta-progreso). | S |
| F3 | **Lectura global entre partidas**: el skip salta solo texto leído en cualquier partida, por escena y línea (corrige D2). | M |
| F4 | Rollback real (deshacer pasos de diálogo). | C |

### 5.6 Editor del guionista (web, evolución de `/dev/editor.html`)
| ID | Requisito | Prio |
|---|---|---|
| W1 | Panel de diagnósticos en vivo (K1, K2) con clic para ir a la línea. | M |
| W2 | Resaltado de sintaxis y autocompletado de instrucciones, actores, poses, assets, puzzles y escenas. | M |
| W3 | Guardado directo en los archivos del proyecto (endpoint del dev server de Vite) y explorador de escenas. | M |
| W4 | Preview jugable desde cualquier línea, con estado inicial configurable (flags, inventario). | M |
| W5 | Editor de puzzles (formulario por tipo + prueba inmediata) y de finales. | S |
| W6 | Hoja de referencia Koedan integrada con ejemplos. | S |
| W7 | Exportador de líneas de voz (existente) adaptado. | S |
| W8 | **Modo Escritura (editor de bloques):** el guionista ve la escena renderizada como documento (diálogos con personaje y pose, narración en cursiva, condiciones plegables, tarjetas de puzzle/fondo/audio) y nunca necesita ver la sintaxis. El `.dan` es la única fuente: cada bloque es una vista de sus líneas, no un formato aparte. Un botón alterna con el modo Código. | M |
| W9 | **Barra de bloques:** botones para insertar Diálogo, Narración, Condición, Puzzle, Fondo, Audio y Efecto; los campos se eligen en desplegables alimentados por el contenido real (personajes, poses, puzzles, assets, escenas). Las comillas se escapan solas y las condiciones se insertan ya cerradas. | M |
| W10 | Estilos de texto (color, temblor, pausa…) aplicados seleccionando un fragmento y pulsando un botón. | S |

> **Diseño iterativo de W8–W10:** el aspecto visual, los bloques exactos y la interacción se pulen sprint a sprint con pruebas del guionista. Lo que no cambia es el principio: el `.dan` es la fuente y el editor solo lo dibuja.

### 5.7 Plataformas
| ID | Requisito | Prio |
|---|---|---|
| X1 | Web en GitHub Pages (existente). | M |
| X2 | Táctil completo: toque para avanzar, deslizar para backlog, puzzles táctiles. | M |
| X3 | PWA offline robusta: precache generado en build (assets + scripts + contenido), actualización controlada. | S |
| X4 | Desktop empaquetado con **Tauri** (ligero; Electron como alternativa) para itch.io/Steam. | S |

## 6. Requisitos no funcionales

- **Rendimiento:** 60 fps en escena con 3 sprites + partículas en un portátil medio y un móvil de gama media; carga de escena < 500 ms con caché.
- **Fiabilidad de saves:** los saves incluyen `saveVersion`; un save antiguo se migra o se rechaza con mensaje, nunca corrompe la partida. Actualizar el juego no rompe saves (los índices no deben ser la única referencia: anclar a etiquetas/IDs de línea).
- **Calidad:** TypeScript `strict` al cierre de la migración; tests unitarios de parser, condiciones, estado y executor; test de integración de la vertical slice; CI ejecuta typecheck + tests + build en cada PR.
- **Mantenibilidad:** añadir una instrucción sigue siendo "gramática + regla + handler" (ahora con tipos); añadir un puzzle es un plugin aislado.
- **Errores para humanos:** todo error visible al guionista está en español, con ubicación y sugerencia.

## 7. Decisiones técnicas

| Decisión | Elección | Motivo |
|---|---|---|
| Migración TS | **Gradual y temprana**: `allowJs` + `checkJs`, módulo a módulo, antes de los sistemas grandes. Orden: modelos/State → Grammar/Parser (instrucciones como unión discriminada) → SaveManager → Engine/Executor → Renderer → menús/paneles → dev tools. | Los JSDoc typedefs ya existentes abaratan el paso; los contratos de plugins de puzzle y del director se benefician desde el día uno. No se reutiliza el prototipo TS externo. |
| Tests | Vitest (ya usado por los tests existentes). | Nativo de Vite. |
| Fuente de contenido | Archivos versionados en build; IndexedDB solo para el jugador. | Resuelve D3. |
| Render | Se mantiene PixiJS v8 (filtros, partículas y máscaras nativos). | Cubre SC1–SC8 sin cambiar de stack. |
| Audio | Se mantiene Howler; crossfade de BGM con su API de fade. | Suficiente para 1.0. |
| Desktop | Tauri. | Binario pequeño, web-first. |
| Editor | Web propio + plugin del dev server de Vite para escribir archivos. | El guionista no instala nada más que el proyecto. |
| Editor de bloques | CodeMirror 6 con decoraciones (*live preview*) sobre el texto `.dan`, no un editor visual con modelo propio (ProseMirror/Notion). | Una sola fuente: no hay conversión de ida y vuelta que pierda comentarios o formato, git sigue mostrando diffs legibles y el parser/diagnósticos se reutilizan tal cual. |

## 8. Métricas de éxito

- El guionista escribe la escena demo con **0 intervenciones del dev** por errores del lenguaje.
- 100 % de errores de script detectados en el editor antes de ejecutar (prueba con un conjunto de errores sembrados).
- 0 saves corruptos tras actualizar el juego entre versiones.
- Typecheck + tests en verde en CI en cada PR.

## 9. Criterio de salida del MVP — *Vertical slice*

El motor está "listo para la novela real" cuando existe un **capítulo demo de ~15 minutos** que:

1. Fue **escrito por una persona no técnica** usando el editor web.
2. Usa la puesta en escena Umineko: crossfade de poses, movimientos, CG con transición de máscara, cámara, partículas, efectos de texto, un tramo NVL.
3. Incluye **≥ 4 puzzles**: al menos uno incorporado, uno de deducción, uno con pistas pagadas y **uno custom implementado como plugin**.
4. Termina en **≥ 2 finales** distintos según el puntaje/flags.
5. Funciona en web y en móvil táctil; los saves sobreviven a una actualización del build.
6. Pasa CI (typecheck, tests, build).

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| **Capacidad < 5 h/semana** frente a un alcance grande. | Recorte MoSCoW estricto; sprints de 1 semana con 1–2 historias; cada sprint deja algo probado. Estimación honesta en el backlog. |
| Desborde de alcance en la puesta en escena (Umineko) y los puzzles (Layton). | Cada efecto/tipo nuevo entra solo si la vertical slice lo usa. |
| Migración TS en paralelo a features. | Migrar el módulo que se va a tocar antes de tocarlo; nunca reescritura en bloque. |
| Saves anclados a índices de instrucción. | IDs de línea estables + `saveVersion` (§6). |
| Escritura de archivos desde el navegador. | Solo en dev server local; en producción el editor no se publica. |

## 11. Preguntas abiertas (resolver en el sprint indicado)

- Sintaxis exacta del marcado de texto y de las elecciones (sprint de diseño Koedan 2.0).
- Aspecto y catálogo de bloques del modo Escritura (W8–W10): se itera con el guionista a partir de un primer boceto en F2.
- Salto de línea forzado dentro de un mismo diálogo: en el modo Escritura sería Enter; falta su representación en `.dan` (sprint de diseño Koedan 2.0).
- Formato de los archivos de contenido: JSON puro o bloques declarativos en `.dan` (decidir en el sprint de contenido como datos).
- Política de reintento por defecto en puzzles obligatorios.
- ¿El guionista diseña puzzles incorporados él mismo, o solo los invoca y el dev los crea?
- Arte: ¿los sprites se entregan por capas (base + ojos + boca) para E7?
