# Acertijos

Se crean en el editor (`npm run dev` → `/dev/puzzles.html`), sin escribir código. Cada uno es
un archivo `public/puzzles/<ID>.json`. En el guion se abren con su ID:

```
puzzle E01 pass:"La puerta cede." fail:"La puerta sigue cerrada."
```

## Crear uno

1. **Nuevo** → elige una plantilla → pon un ID (letras sin tilde, números y `_`).
2. Escribe el enunciado y añade **piezas**: lo que el jugador ve. Se ordenan arrastrando el
   rótulo o con las flechas.
3. Elige **cómo se responde** y rellena la solución.
4. Añade pistas, puntos y explicación.
5. Mira la **Revisión**: en rojo, lo que impide jugarlo; en ámbar, consejos.
6. **Probar en grande** lo juega entero. **Guardar** (Ctrl+S) lo escribe en el proyecto.
7. En el editor de guion, botón de acertijo → elígelo en la lista. La ficha también tiene
   **Editar** y **Crear acertijo**.

Lo que se deja a medias se recupera al volver a abrir el editor.

## Piezas

| Pieza | Para qué |
|---|---|
| Texto · Nota | Datos, cartas, páginas de un diario |
| Imagen | Se amplía al pulsarla |
| Tabla | Horarios, listas, medidas |
| Mensaje cifrado | Se escribe normal; el juego lo muestra cifrado |
| Tabla de claves | Qué signo es cada letra |
| Disco giratorio | Para César: al girarlo, el mensaje se va leyendo |
| Recuento de letras | Cuántas veces sale cada signo. Tocar uno lo señala en el mensaje |
| Cuaderno de pruebas | Se toca un signo, se le da una letra y se ve cómo queda todo |

**El mensaje y sus ayudas van unidos.** Con disco, cuaderno, recuento o tabla de claves, los signos
del primer mensaje cifrado se tocan, y lo señalado se marca en todas las piezas. El mensaje se queda
a la vista al bajar por la página.

- **Disco:** se arrastra, o se gira con los botones y las flechas. Tocar una letra de fuera la señala;
  tocar una de dentro la lleva hasta la señalada.
- **«Letra a letra»**, en la ficha del disco, lo hace más difícil: solo se leen las letras que se tocan.
- **Cuaderno:** también se escribe con el teclado sobre el mensaje. Una letra dada a dos signos sale en rojo.
  Sirve también para coordenadas.

**Cifrados:** César, Atbash, Polibio, al revés, por columnas, alfabeto con palabra clave y
símbolos. Alfabeto de 27 letras con Ñ; las tildes se quitan al cifrar.

## Respuestas

| Respuesta | `type` | Buena para |
|---|---|---|
| Elegir opciones | `choice` | Quién miente, cuál sobra. Una o varias correctas |
| Escribir | `text` | Adivinanzas. Varias respuestas válidas; no importan mayúsculas ni tildes |
| Teclado numérico | `number` | Cálculo, edades, series |
| Casillas de letras | `letters` | Mensajes cifrados, contraseñas |
| Candado de ruedas | `lock` | Combinaciones de números, letras o símbolos |
| Ordenar | `order` | Secuencias, pasos de un plan |
| Emparejar | `match` | Quién llevaba qué. Admite elementos que sobran |
| Cuadrícula | `grid` | Cuadros mágicos, crucigramas numéricos |
| Señalar en una imagen | `point` | Buscar un detalle. Las zonas se dibujan sobre la imagen |
| Presentar un objeto | `item` | Elegir, de lo que se lleva, lo que hace falta. Cada objeto equivocado puede tener su respuesta |

## De historia o de paso

Se elige en la ficha, en **Tipo**:

| Tipo | En el archivo | Qué pasa |
|---|---|---|
| **De paso** | nada | Se puede dejar sin resolver. No da premio y la historia sigue con el texto de `fail` |
| **De historia** | `"required": true` | Hay que resolverlo para seguir. Se falla sin límite; el premio baja, pero no se salta |

- Ponle pistas a los de historia: quien se atasque no tiene otra salida. La revisión avisa si no hay ninguna, y conviene que no todas cuesten monedas.
- En uno de historia el texto de `fail` del guion no se lee nunca, aunque hay que escribirlo.
- Si pide un objeto que el jugador no lleva, se puede dejar: así nadie queda encerrado. Dáselo antes en el guion.

## Presentar un objeto

Los objetos se crean en `/dev/items.html` y se dan con `set inventory.add`. El jugador los ve con su nombre, su imagen y lo que se lee al mirarlos.
En **Si presenta otra cosa** (`replies`) se escribe lo que se lee con cada objeto equivocado; con los demás solo sale «No era eso».

## Pistas, puntos e intentos

- Hasta tres pistas, de la más vaga a la más clara. Cada una resta «Resta por pista» del premio,
  sin bajar del mínimo. Quedan abiertas en la partida: salir y volver no las devuelve.
- Una pista también puede costar monedas (`hintCoins`), que la historia da con `coins +1`. Si no alcanzan, no se puede abrir.
  «Ramas» avisa si un acertijo las pide y ninguna escena las da.
- Cada acertijo tiene su valor (`score`). Cada fallo le resta `failCost`, y nunca da menos de `minScore`.
  Los fallos se guardan en la partida (`puzzleFails`): cargar no devuelve el premio entero. Dejarlo no cuenta como fallo.
- Fallar solo rebaja lo que se gana en ese acertijo: nunca quita puntos ya ganados.
- Sin `attempts` se puede fallar sin límite.
- El nombre de los puntos lo pone la novela en `/dev/interface.html` → «Puntos y monedas» (`points` y `coins` de `interface.json`).
- Los puntos se suman a `score` solo al acertar. El resultado queda en `flag.<ID>_result`.
- Al agotar los intentos, o al dejarlo, la historia sigue con el texto de `fail`.

## Quién acompaña

Un personaje piensa, y reacciona al resultado. Si no se elige, es `puzzleHost` de `src/novel.ts`.

## Añadir un tipo nuevo

Si es solo para tu novela, hazlo como extensión, sin tocar el motor: [`EXTENSIONES.md`](EXTENSIONES.md).
Para añadirlo al motor:

1. `src/modules/puzzle/types.ts`: su forma.
2. `catalog.ts`: nombre, ayuda y campos. Con eso ya aparece en el editor.
3. `validate.ts`: qué puede estar mal. Si es una respuesta, también `answers.ts`: cuándo es correcta.
4. `src/ui/screens/puzzle/pieces.ts` o `answers.ts`: cómo se dibuja. Debe funcionar con ratón,
   toque y teclado.
5. Un caso en `tests/puzzle-content.test.ts`.

## Ejemplos

`public/scripts/pruebas/acertijos.dan` pasa por E01 a E05. En el editor de guion, **Jugar escena**
la abre en el juego completo.
`pruebas/objetos.dan` pasa por E07: de historia, y con respuesta propia para cada objeto equivocado.
