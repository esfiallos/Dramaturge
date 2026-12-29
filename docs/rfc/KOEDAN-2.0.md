# RFC — Koedan 2.0

> **Historia:** DRM-032 · **Estado:** 🟢 Aprobado por el usuario el 2026-11-28 (D1–D10) · **Fecha:** 2026-11-28
> **Cubre:** PRD K3–K9, K11, SC1–SC6 · Las historias de E3/E4 implementan este documento.
> Referencia del lenguaje actual (1.x): [`KOEDAN.md`](../KOEDAN.md).

---

## 0. Cómo revisar este documento

La sección 1 lista las **decisiones que necesitan tu visto bueno**. Cada una trae una recomendación. Puedes aprobarlas, cambiarlas o dejarlas abiertas. El resto del documento describe la sintaxis completa suponiendo que se aprueban las recomendaciones.

Lo que no esté en este RFC no cambia: sigue funcionando como en `KOEDAN.md`.

---

## 1. Decisiones para aprobar

| # | Decisión | Recomendación | Alternativa |
|---|---|---|---|
| **D1** | ¿Koedan 2.0 rompe los scripts 1.x? | **No.** 2.0 es un superconjunto. Todo `.dan` 1.x sigue funcionando. El formateador reescribe las variantes antiguas a la forma canónica. | Romper la sintaxis y migrar con un script. |
| **D2** | Idioma de las palabras clave (`show`, `if`, `goto`…) | **Inglés**, como hoy. El guionista usará el modo Escritura y no las verá. Los botones del editor van en español. | Pasar todo a español (`mostrar`, `si`, `ir`). |
| **D3** | Idioma del marcado de texto (`{rojo}`, `{temblor}`) | **Español.** El marcado va dentro de los textos que escribe el guionista, y a veces lo verá. | Inglés (`{red}`, `{shake}`). |
| **D4** | Variables numéricas | **Un solo espacio de nombres:** `flag.x` admite booleanos, números y textos, y ahora también `+=` / `-=`. Además hay dos variables propias del motor: `score` y `coins`. | Separar `flag.` (booleanos) y `var.` (números), como decía DRM-033. |
| **D5** | Animaciones: ¿esperan o no? | **Esperan por defecto.** El sufijo `nowait` no espera y un bloque `parallel … end` lanza varias juntas. Cambia el comportamiento actual (ver §11). | Mantener que no esperan y añadir `wait` explícitos. |
| **D6** | Salto de línea forzado dentro de un diálogo | **`{br}`**, como una etiqueta más del marcado. En el modo Escritura es solo pulsar Enter. | `\n`, como en programación. |
| **D7** | Diálogo sin pose | **Permitido:** `valeria "Texto."` mantiene la pose actual. | Pose siempre obligatoria, como hoy. |
| **D8** | `elif` (si no, si…) | **Sí**, para evitar `if` anidados en cascada. | Solo `if`/`else`. |
| **D9** | Duraciones | **Forma canónica en segundos** (`0.5s`). `500ms` sigue siendo válido y el formateador lo convierte. | Mantener las dos formas como canónicas. |
| **D10** | `fx shake` | **Pasa a ser `camera shake`.** `fx shake` sigue aceptado y el formateador lo reescribe. | Mantener los dos. |

---

## 2. Principios

1. **Superconjunto de 1.x** (D1): ningún script existente deja de funcionar.
2. **Una instrucción por línea.** Las excepciones son los textos multilínea (DRM-035) y los bloques (`if`, `choice`, `parallel`).
3. **Forma canónica única** (K11): cada construcción tiene una sola forma "oficial". El formateador (DRM-109) la produce siempre igual, así que alternar entre el modo Escritura y el modo Código no genera cambios en git.
4. **Cada instrucción es un bloque** del modo Escritura (§10).
5. **Errores en español**, con línea, columna y sugerencia (DRM-030).
6. **El contenido vive en archivos de contenido** (personajes, puzzles, CGs, finales). El script solo los nombra por ID.

---

## 3. Léxico

| Elemento | Forma | Ejemplo |
|---|---|---|
| Comentario | línea que empieza con `#` (fuera de un texto abierto) | `# Escena 2` |
| Identificador | `[a-z0-9_]`, snake_case | `valeria`, `llave_maestra`, `P01` |
| Texto | entre comillas dobles; `\"` y `\\` como escapes; puede ocupar varias líneas | `"Dijo \"hola\"."` |
| Número | entero o decimal | `3`, `0.4`, `-2` |
| Duración | número + `s` (canónico) o `ms` | `0.5s`, `2s`, `500ms` |
| Posición horizontal | slot `left` / `center` / `right`, o fracción `0`–`1` del ancho | `center`, `0.7` |
| Sangría | 4 espacios por nivel de bloque (canónica); el parser ignora la sangría | — |

**Palabras reservadas.** Ningún personaje puede llamarse como una palabra clave. Con D7, `narrate "…"` o `option "…"` se confundirían con un diálogo sin pose. Las palabras reservadas son: `pawn`, `show`, `hide`, `move`, `narrate`, `bg`, `cg`, `audio`, `wait`, `goto`, `puzzle`, `set`, `if`, `elif`, `else`, `endif`, `choice`, `option`, `endchoice`, `parallel`, `end`, `act`, `ending`, `mode`, `nvl`, `camera`, `fx`, `weather`, `filter`, `unlock`. El validador de contenido (DRM-020) rechaza un personaje con uno de estos IDs.

---

## 4. Texto: diálogo, narración y marcado

### 4.1 Diálogo y narración

```dan
valeria:triste "Vine sola." [001]     # con pose y voz (igual que 1.x)
valeria "Y aun así sigo aquí."        # D7: sin pose, mantiene la actual
narrate "La lluvia no paraba."
```

Si el diálogo cambia la pose de un personaje que está en pantalla, la pose cambia con un **fundido cruzado** (SC2).

### 4.2 Marcado dentro del texto (K5, D3)

Las etiquetas van entre llaves. Las de estilo se cierran con `{/nombre}`; las de pausa y salto de línea no se cierran.

| Etiqueta | Efecto |
|---|---|
| `{rojo}…{/rojo}` · `{azul}…{/azul}` · `{dorado}…{/dorado}` | Color con nombre. El significado de cada color lo decide la narrativa de la novela; el motor solo cambia el color. |
| `{color #a04040}…{/color}` | Color libre. |
| `{b}…{/b}` · `{i}…{/i}` | Negrita · cursiva. |
| `{temblor}…{/temblor}` | Letras que tiemblan. |
| `{onda}…{/onda}` | Letras que ondulan. |
| `{lento}…{/lento}` | El typewriter va más lento en ese tramo. |
| `{p 0.5}` | Pausa de 0.5 s en el typewriter. |
| `{br}` | Salto de línea forzado (D6). |
| `{flag.nombre}` · `{score}` · `{coins}` | Muestra el valor actual de una variable. |

Para escribir una llave literal se usa `\{`.

```dan
valeria:sorpresa "Eso {rojo}no{/rojo} pasó así.{p 0.6} {temblor}No puede ser.{/temblor}"
narrate "Primera línea.{br}Segunda línea, en el mismo cuadro."
```

El skip y el modo instantáneo ignoran las pausas y muestran el texto completo con sus estilos. El historial (backlog) conserva los colores y estilos, pero no las animaciones.

### 4.3 Modo NVL (K6)

```dan
mode nvl        # el texto se acumula a pantalla completa
narrate "La mansión estaba en silencio."
valeria "¿Hay alguien?"
nvl clear       # limpia la página
mode adv        # vuelve al cuadro de diálogo
```

En el modo NVL, los diálogos muestran el nombre del personaje delante del texto. `narrate` en el modo ADV mantiene su aspecto actual.

---

## 5. Estado: flags, puntaje, monedas e inventario (K3, D4)

```dan
set flag.miki_confio = true
set flag.intentos = 0
set flag.intentos += 1
set flag.nombre = aldric

set score += 10        # puntaje acumulado (picarats)
set coins += 1         # monedas de pista
set coins -= 1

set inventory.add llave_maestra
set inventory.remove llave_maestra
```

- `+=` y `-=` solo valen con números. Si el flag no existía, se toma como `0`.
- Las monedas ya existen con otra forma, más corta: `coins +1`. Si se acepta `+=`, habrá que decidir cuál queda.
- `score` y `coins` son números del motor. Empiezan en `0`, se guardan en el save y también los modifican los puzzles (DRM-074, DRM-079).

---

## 6. Condiciones (K4, D8)

```dan
if flag.miki_confio and not inventory.has llave_maestra
    valeria "Miki la tiene."
elif score >= 100 or coins > 3
    valeria "Puedo pagar la pista."
else
    valeria "Sigo sola."
endif
```

| Elemento | Forma |
|---|---|
| Comparación | `flag.x == true` · `score >= 100` · `coins > 0` · `flag.nombre != aldric` |
| Flag a secas | `flag.x`, verdadero si existe y no es `false`, `0` ni vacío |
| Inventario | `inventory.has item` |
| Resultado de un puzzle | `flag.P01_result` (igual que 1.x) |
| Lógica | `not` > `and` > `or` (en ese orden de precedencia), con paréntesis `( )` |
| Operadores | `==` `!=` `>` `<` `>=` `<=` |

Los valores se pueden escribir sin comillas (`aldric`) o con ellas (`"Aldric Voss"`). Lo nuevo se evalúa en un `ConditionEvaluator` aparte (DRM-034).

---

## 7. Flujo, actos, finales y elecciones

### 7.1 Actos y finales (K7)

```dan
act "Acto I — La mansión"   # el slot de guardado muestra el acto
ending                      # evalúa las reglas de endings.json y salta al final que toque
ending verdadero            # fuerza un final concreto (útil para probar)
```

### 7.2 Elecciones del jugador (K8)

```dan
choice
    option "Confiar en Miki"
        set flag.miki_confio = true
        set score += 5
    option "Ir sola"
        set flag.miki_confio = false
    option "Pagar una pista (1 moneda)" if coins > 0
        set coins -= 1
        narrate "Miki susurra un nombre: Aldric."
endchoice
```

- Cada `option` lleva su texto y, si hace falta, una condición `if …` que la oculta cuando no se cumple.
- El bloque de una opción termina en la siguiente `option` o en `endchoice`. Dentro va cualquier instrucción, incluso `goto`.
- El skip se detiene siempre en un `choice`.

### 7.3 Sin cambios

`goto`, `wait` y `puzzle` siguen como en 1.x. `goto` también acepta las transiciones de §8.1:

```dan
goto cap02/scene_01 fade:black
goto cap02/scene_01 mask:espiral 1.5s
puzzle P02 pass:"El nombre resonó." fail:"Silencio."
```

---

## 8. Puesta en escena (SC1–SC6)

### 8.1 Transiciones comunes

Las instrucciones `show`, `hide`, `bg.set`, `cg` y `goto` comparten un mismo formato de transición: `<transición> [duración]`.

| Transición | Dónde |
|---|---|
| `fade` | Todas |
| `dissolve` | `bg.set`, `cg` |
| `fade:black` · `fade:white` | `goto`, `bg.set`, `cg` |
| `mask:<nombre>` | `bg.set`, `cg`, `goto` (imagen en `assets/masks/`) |
| `slide left` · `slide right` · `slide up` · `slide down` | `show`, `hide` |
| `zoom` · `silhouette` | `show`, `hide` |

Si no se indica duración, se usa la de cada efecto (hoy unos 0.5 s).

### 8.2 Bloqueo de animaciones (SC1, D5)

```dan
show valeria:neutral at left fade        # espera a que termine el fundido
show miki:neutral at right slide right nowait
bg.set mansion dissolve 2s nowait        # no espera: la línea siguiente arranca ya

parallel                                  # todo junto; continúa cuando terminan todas
    move valeria to 0.3 0.8s
    move miki to 0.7 0.8s
    camera zoom 1.2 at center 0.8s
end
```

El skip acorta todas las animaciones a su estado final.

### 8.3 Personajes

```dan
show valeria:neutral at center fade 0.4s
show miki:neutral at 0.8 slide left
hide valeria silhouette 1s

move valeria to right 0.6s ease-out
move valeria to 0.4 scale 1.2 0.5s
move valeria flip
move valeria front            # al frente (orden z); también "back"
```

Las curvas de animación son `linear`, `ease-in`, `ease-out` y `ease-in-out` (por defecto, `ease-in-out`).

### 8.4 Fondo y CG (SC4)

```dan
bg.set mansion_entrada dissolve 2s
cg show cg_reunion mask:diagonal 1s   # pantalla completa; se desbloquea en la galería sola
cg hide fade 1s
```

El título del CG pasa a estar en el archivo de contenido `cgs` (C1). `unlock cg_id` se mantiene para desbloquear un CG sin mostrarlo, y su `title:"…"` sigue aceptado por compatibilidad.

### 8.5 Cámara (SC5, D10)

```dan
camera zoom 1.5 at valeria 0.8s
camera pan to 0.3 0.6 1s       # punto (x, y) en fracciones de la pantalla
camera shake 0.4s
camera shake 0.4s 0.8          # con intensidad 0–1
camera reset 0.5s
```

La cámara mueve el fondo y los personajes, pero nunca la interfaz. `fx flash` y `fx vignette` no cambian.

### 8.6 Ambiente: partículas y filtros (SC6)

```dan
weather rain 0.6               # rain | fog | snow | embers, con intensidad 0–1
weather off 2s

filter sepia all 1s            # capa: bg | chars | all
filter tint #304080 bg 1s
filter glitch chars 0.3s
filter off all 1s
```

### 8.7 Audio

Se mantiene la sintaxis de 1.x y se añaden la parada y el fundido:

```dan
audio.bgm play[track_02] 0.4 fade 2s   # fundido cruzado con la pista anterior
audio.bgm stop 2s                       # detener con fundido
audio.se play[thunder] 0.9
```

---

## 9. Forma canónica (K11)

El formateador (DRM-109) aplica estas reglas, y `format(format(x)) == format(x)`.

| Regla | Antes | Canónico |
|---|---|---|
| Palabras clave en minúscula, un espacio entre partes | `show  valeria:neutral   at center` | `show valeria:neutral at center` |
| Sangría de 4 espacios por nivel de bloque | — | — |
| Duración en segundos | `500ms` | `0.5s` |
| Efecto y tiempo separados por espacio | `bg.set forest fade:2s` | `bg.set forest fade 2s` |
| Volumen sin prefijo | `play[track_01] vol:0.4` | `play[track_01] 0.4` |
| Shake de cámara | `fx shake 0.4s` | `camera shake 0.4s` |
| Textos multilínea | se respetan tal como están escritos | se respetan tal como están escritos |
| Comentarios y líneas vacías | se conservan | se conservan |

Los textos no se reformatean nunca: lo que escribe el guionista se queda como lo escribió.

### 9.1 Rangos de cada campo

Cada instrucción que devuelve el parser incluye su ubicación y la de cada campo, para que el editor pueda editar o subrayar un campo concreto:

```ts
{
  type: 'DIALOGUE',
  line: 12,                        // línea donde empieza
  span: { from: 340, to: 389 },    // posición absoluta en el archivo
  fields: {
    actor: { from: 340, to: 347 },
    pose:  { from: 348, to: 354 },
    text:  { from: 356, to: 382 },
    vo:    { from: 385, to: 388 },
  },
  // …valores (actor, pose, text, vo) como hoy
}
```

---

## 10. Correspondencia con el modo Escritura (K11, W8)

| Instrucción | Bloque | Campos editables |
|---|---|---|
| `actor:pose "texto" [vo]` | Diálogo | personaje ▾, pose ▾, texto, voz |
| `narrate "texto"` | Narración | texto |
| `show` / `hide` / `move` | Personaje en escena | personaje ▾, pose ▾, posición, transición ▾, duración |
| `bg.set` | Fondo | fondo ▾, transición ▾, duración |
| `cg show` / `cg hide` | CG | CG ▾, transición ▾ |
| `audio.*` | Audio | pista ▾, volumen, fundido |
| `camera`, `fx`, `weather`, `filter` | Efecto | tipo ▾ y sus parámetros |
| `wait` | Pausa | duración |
| `set …` | Cambiar estado | variable ▾, operación ▾, valor |
| `if` / `elif` / `else` / `endif` | Condición (plegable) | condición; zonas para bloques hijos |
| `choice` / `option` / `endchoice` | Elección (plegable) | texto de cada opción, condición opcional |
| `parallel` / `end` | A la vez (plegable) | bloques hijos |
| `puzzle` | Puzzle | puzzle ▾, textos de acierto y fallo |
| `goto` | Ir a escena | escena ▾, transición ▾ |
| `act` / `ending` | Acto / Final | nombre · final ▾ |
| `mode` / `nvl clear` | Modo de texto | ADV / NVL |
| `pawn` | *(oculto: el editor lo gestiona solo)* | — |
| `# comentario` | Nota del guionista | texto |

`pawn` sigue existiendo en el `.dan`, pero el modo Escritura lo añade y lo actualiza solo según los personajes que use la escena.

---

## 11. Compatibilidad y migración (K10)

**Cambios de comportamiento** que se notarán en los scripts actuales:

- `show`, `hide` y `bg.set` con efecto **ahora esperan** a que termine la animación (D5). Puede que algunas escenas se sientan un poco más lentas. Para recuperar el comportamiento anterior en una línea, se le añade `nowait`.

**Reescrituras del formateador** (sin cambio de significado): `fade:2s` → `fade 2s`, `vol:0.4` → `0.4`, `500ms` → `0.5s`, `fx shake` → `camera shake`.

Los dos `.dan` actuales (`cap01/scene_01`, `cap02/scene_01`) se usarán como test de regresión: tienen que producir las mismas instrucciones antes y después de cada historia de E3.

---

## 12. Fuera de alcance

- Macros o presets del guionista (SC9, Could).
- Subescenas con `call` / `return`.
- Etiquetas y saltos dentro de una escena (`label` / `jump`): los bloques `if` y `choice` los hacen innecesarios.
- Varios idiomas (1.0 solo en español).
- IDs estables de línea para saves y voz: se definen en DRM-025 / DRM-108.

---

## 13. Ejemplo completo

```dan
# cap03/scene_01.dan — El retrato

pawn valeria, miki
act "Acto II — El retrato"

bg.set galeria dissolve 2s
audio.bgm play[tension] 0.4 fade 2s
weather rain 0.3

mode nvl
narrate "La galería olía a polvo y a cera vieja.{br}Alguien había encendido las velas."
narrate "Todas menos una."
nvl clear
mode adv

show valeria:neutral at left fade
valeria "Aldric otra vez. Siempre él."

parallel
    show miki:neutral at right slide left
    camera zoom 1.1 at center 0.6s
end

miki:seria "No es Aldric. {rojo}Nunca fue Aldric.{/rojo}"
camera shake 0.3s

choice
    option "Creerle"
        set flag.cree_a_miki = true
        set score += 5
    option "Exigir pruebas"
        set flag.cree_a_miki = false
    option "Pagar una pista (1 moneda)" if coins > 0
        set coins -= 1
        narrate "En el marco, una fecha: 1893."
endchoice

puzzle P04 pass:"El mecanismo del marco cedió." fail:"El marco no se movió."

if flag.P04_result and flag.cree_a_miki
    cg show cg_retrato mask:diagonal 1s
    valeria:sorpresa "Es… ella."
    cg hide fade 1s
elif flag.P04_result
    valeria "Lo abrí. Pero sigo sin entender."
else
    valeria:triste "{lento}Se me escapa algo.{/lento}"
endif

weather off 2s
goto cap03/scene_02 fade:black
```

---

## 14. Aprobación

- [x] D1–D10 aprobadas por el usuario (2026-11-28), tal como se recomendaban.
- [x] Ajuste en la revisión: los colores del marcado (`{rojo}`, `{azul}`…) son solo colores. No se copia ninguna mecánica de otra obra; el significado narrativo de cada color lo define la novela.
- [ ] `KOEDAN.md` se actualiza en cada historia de E3/E4 conforme se implementa cada parte.
