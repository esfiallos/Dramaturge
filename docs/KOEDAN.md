# Koedan — Referencia del lenguaje

Koedan es el lenguaje de scripting de Dramaturge. Los archivos tienen extensión `.dan` y viven en `public/scripts/`. Una instrucción por línea. Las líneas vacías y las que empiezan con `#` son comentarios ignorados por el parser. Un comentario entre rayas, `# ── La llegada ──`, es un **título**: el editor lo muestra como tal para separar las partes de la escena.

**No hace falta aprenderlo para escribir.** El editor (`/dev/editor.html`) muestra el guion como un documento y escribe Koedan por debajo; esta referencia describe lo que guarda y lo que se ve en su modo *Código*.

Los nombres de actores, poses, flags e ítems van en `snake_case` sin espacios. Las rutas de escenas usan `/` como separador.

**Errores.** Si una línea no se entiende, el editor (`/dev/editor.html`) la marca en rojo y explica el problema en el panel *Revisión*: línea, columna y una sugerencia (por ejemplo, "¿Quisiste decir `narrate`?"). Al hacer clic en un error, el cursor salta a esa posición. Una línea con error se salta al jugar. También avisa si un personaje, pose, fondo, sonido, acertijo o escena no existe en el proyecto.

---

## Personajes

### Cargar actores en memoria

```
pawn valeria
pawn valeria, miki
pawn valeria, miki, aldric
```

Los personajes se crean en `/dev/characters.html`. `pawn` dice quién participa en la escena y los carga por adelantado. No es obligatorio: si falta alguien, el motor lo carga cuando habla o entra. En el editor se elige con el botón **Reparto**.

### Mostrar, ocultar y mover

```
show valeria:neutral at center
show valeria:neutral at left fade 0.8s
show miki:neutral at 0.7 slide right 0.6s
hide valeria slide left
hide miki silhouette 1s nowait

move valeria to center 0.8s ease-in-out
move valeria to 0.4 scale 1.2 0.6s
move valeria flip
move valeria front
```

**Sitio:** `left`, `center`, `right` o una fracción del ancho (`0.7`).

**Efecto** de `show` y `hide` (opcional, por defecto `fade`):

| Efecto | Qué hace |
|---|---|
| `fade` | Aparece o se desvanece |
| `slide [left\|right\|up\|down]` | Entra o sale por ese lado. Sin lado, por el más cercano |
| `zoom` | Crece al entrar y encoge al salir |
| `silhouette` | Aparece como sombra y toma color |
| `orbs` | Al salir se deshace de abajo arriba en esferas de luz; al entrar, las esferas lo forman. 1,5 s |
| `sweep [left\|right]` | Una pincelada oscura cruza la pantalla y lo descubre o se lo lleva. El lado es por donde llega. 1 s |
| `paper` | Gira sobre sí mismo como un recorte de papel, hasta quedar de frente al entrar o de canto al salir. 0,9 s |
| `none` | Corte, sin animación |

`show` de un personaje que ya está en escena lo desplaza y le cambia la pose, sin que desaparezca.

**Orden:** para `hide`, `move` o `camera zoom … at personaje`, el personaje tiene que haber entrado antes con `show`. Hablar no lo exige: quien no está a la vista habla igual, y la cámara se puede mover sin nadie en escena.

`move` admite, en este orden: `to` sitio, `scale` tamaño, `flip` (se da la vuelta) y `front` / `back` (delante o detrás de los demás).

### Tiempos

Todas las acciones de escena (`show`, `hide`, `move`, `bg.set`, `camera`) terminan igual: `[duración] [nowait]`. `move` y `camera` aceptan además una curva entre medias: `linear`, `ease-in`, `ease-out` o `ease-in-out`.

- **Cada acción espera a la anterior.** El cuadro de texto se retira, la acción se ve completa y la historia sigue.
- **`nowait`** no espera: la línea siguiente empieza ya y el cuadro se queda.
- **Un clic** del jugador completa la animación en marcha. Al saltar texto leído no hay animaciones.
- Sin duración se usa la del motor (`src/modules/stage/presets.ts`): entrada 0,6 s, salida 0,45 s, movimiento 0,7 s, fondo 1,2 s, cámara 1 s.

### Varias cosas a la vez

```
parallel
    show miki:feliz at right slide right 0.7s
    camera zoom 1.1 at center 0.7s
end
```

Todas empiezan juntas y la historia sigue cuando terminan. Dentro van personajes, fondo, cámara, efectos y audio; no diálogos ni condiciones.

---

## Diálogo y narración

### Diálogo

```
valeria:neutral "El mapa estaba mal. No es culpa mía."
valeria:triste  "Vine sola. Supongo que así tenía que ser." [001]
```

La pose es obligatoria. Si el actor está en pantalla, el sprite cambia a esa pose automáticamente.

Con dos o más personajes en escena, quien habla destaca solo: crece un poco y los demás se atenúan. Si habla alguien que no está a la vista, no destaca nadie. No hay que escribir nada.

El ID de voz entre corchetes es opcional. Si se incluye, el motor busca el archivo `{voicePrefix}{id}` en `/assets/audio/voice/` — por ejemplo `[001]` con Valeria busca `VAL_001` en MP3, WebM, OGG, M4A o WAV.

La voz va con su bloque: el texto empieza cuando empieza la voz y, al pasar a la línea siguiente, se corta. En modo automático se espera a que termine; al saltar texto leído no suena. El número es de cada personaje y no se repite entre escenas: el botón **Doblaje** del editor lo pone solo.

### Narración

```
narrate "La mansión Voss llevaba décadas abandonada. Nadie entraba por voluntad propia."
```

La narración activa el modo pantalla completa: el textbox ocupa más espacio, el texto va en cursiva y centrado, los personajes se atenúan. Al cambiar entre diálogo y narración solo se funde el cuadro de texto.

### Texto a página completa

```
mode nvl
narrate "La casa llevaba vacía desde el invierno."
valeria:triste "¿Hay alguien?"
nvl clear
narrate "Página nueva."
mode adv
```

`mode nvl` cubre la escena con una página donde las líneas se acumulan, diálogos incluidos. `nvl clear` empieza otra; si una línea no cabe, la página se pasa sola. `mode adv` vuelve al cuadro de siempre. Dura hasta entonces o hasta un `goto` con transición, y se guarda con la partida. Ensayo: `pruebas/clima`.

El jugador puede releer las líneas anteriores con «Atrás», ←, RePág o la rueda del ratón. Solo cambia el texto: la escena, la música y las decisiones no se mueven.

### Texto directo sobre la escena

```
mode screen
narrate "Una narración larga, sin cuadro que tape la imagen."
mode adv
```

`mode screen` funciona como `mode nvl`, pero sin página: el texto va sobre el fondo y los personajes, que se oscurecen un poco. Las letras son claras y llevan contorno, para leerse también sobre imágenes luminosas. Es lo indicado para narraciones largas; para frases cortas, `mode adv`. También admite `nvl clear`. Ensayo: `pruebas/texto`.

### Comillas dentro del texto

Para escribir comillas dentro de un texto, se antepone una barra invertida: `\"`. Para escribir una barra invertida, `\\`.

```
valeria:neutral "Dijo \"Aldric\" en voz baja."
narrate "El cartel decía \"Prohibido el paso\"."
```

Funciona en diálogo, narración, en `pass:` / `fail:` de `puzzle` y en `title:` de `unlock`.

### Colores y estilos

Se encierra el fragmento entre una etiqueta y su cierre. Funciona en diálogo, narración, `pass:` / `fail:` de `puzzle` y en las opciones de una elección.

```
valeria:neutral "Eso es {rojo}imposible{/rojo}. Lo vi con {b}mis propios ojos{/b}."
narrate "La carta decía {color #7a3fa0}{i}vuelve{/i}{/color}."
```

| Etiqueta | Se ve |
|---|---|
| `{rojo}` `{azul}` `{dorado}` | Con ese color. Lo que signifique lo decide la novela |
| `{color #a04040}` … `{/color}` | Con cualquier color, en hexadecimal |
| `{b}` | En negrita |
| `{i}` | En cursiva. En la narración, que ya va en cursiva, se ve recto |
| `{temblor}` | Con las letras temblando |
| `{onda}` | Con las letras subiendo y bajando, como una ola |
| `{lento}` | Escribiéndose más despacio |

Pueden ir unas dentro de otras. Los tonos de los colores con nombre están en `src/ui/styles/tokens.css`. Para escribir una llave, `\{`.

### Pausas y saltos de línea

```
valeria:neutral "Espera…{p 0.8} ¿lo has oído?{br}Viene de abajo."
```

`{p 0.8}` detiene la escritura ese tiempo, en segundos (30 como mucho). `{br}` empieza otra línea. No se cierran.

Al completar la línea con un clic, al saltar y con el texto instantáneo, las pausas no cuentan. En el historial se conservan los estilos, pero las letras no se mueven. Si el jugador tiene activado «reducir movimiento» en su sistema, tampoco se mueven al leerlas. Ensayo: `pruebas/expresividad`.

### Valores en el texto

```
valeria:neutral "Encantada, {flag.nombre}. Te quedan {coins} monedas."
```

`{flag.nombre}`, `{score}` y `{coins}` se cambian por lo que valgan al leerse. Funcionan donde los estilos y en la pregunta de `input`. Un dato que aún no existe no muestra nada.

Una etiqueta que no existe se ve tal cual, y el editor avisa. Si falta el cierre, el estilo llega al final del texto.

### Texto en varias líneas

Si una comilla queda abierta al final de la línea, el texto continúa en las siguientes hasta que se cierra. Las líneas se unen con un espacio y la sangría se ignora.

```
narrate "La mansión llevaba décadas abandonada,
    y aun así alguien encendía las velas
    cada noche."

valeria:neutral "Aldric. Ese nombre
    aparece en todos los marcos." [001]
```

Dentro de un texto abierto, una línea que empieza con `#` es parte del texto, no un comentario. Si una comilla nunca se cierra, el parser marca el error en la línea donde empezó el texto.

---

## Escena y audio

### Fondo

```
bg.set forest
bg.set mansion_entrada fade 2s
bg.set void fade 500ms
bg.set void none
bg.set mansion_entrada page
```

El nombre es el archivo sin extensión en `/assets/bg/`. El efecto y el tiempo son opcionales. Sin efecto, el fondo cambia con un fundido de 1,2 s; con `none`, de golpe. La imagen se recorta para cubrir la pantalla sin deformarse. El renderer prueba automáticamente webp, png, jpg, jpeg.

`page` pasa la página: lo que se veía, personajes incluidos, se va como una hoja de papel y debajo está el fondo nuevo (1,5 s). Quien siga en escena también está en la página nueva. Para que no esté, o para que ya haya alguien esperando en ella, se pone todo a la vez con `none`:

```
parallel
    bg.set mansion_entrada page
    hide miki none
    show valeria:neutral at left none
end
```

El separador entre efecto y tiempo puede ser espacio (`fade 2s`) o dos puntos (`fade:2s`) — ambas formas son equivalentes.

### Transiciones de cine

Sirven igual para cambiar de fondo (`bg.set`) y de escena (`goto`):

```
bg.set mansion iris at valeria
goto cap02/scene_01 iris at valeria 1.2s
goto cap02/scene_01 wipe right
goto cap02/scene_01 clock
goto cap02/scene_01 burn at center 2s
bg.set mansion shards at miki
goto cap02/scene_01 whip right
```

| Transición | Qué hace | Opciones | Sin duración |
|---|---|---|---|
| `iris` | Un círculo se cierra, se detiene un instante sobre algo y termina; lo nuevo se abre igual, desde el centro. Como el final de los dibujos animados. | `at` | 1,1 s para cerrar y otro tanto para abrir |
| `wipe` | Cortinilla: una línea cruza la pantalla y trae lo nuevo. | lado: `left` (por defecto), `right`, `up`, `down` | 1 s |
| `clock` | Barrido en círculo, como la cuenta atrás de una bobina. | — | 1,4 s |
| `burn` | La película se quema desde un punto y debajo aparece lo nuevo. | `at` | 2 s |
| `slash` | Un tajo diagonal parte la imagen y las dos mitades se separan. | — | 1,1 s |
| `shards` | La imagen se agrieta desde un punto y cae en trozos, como un cristal. | `at` | 1,5 s |
| `lines` | Líneas de velocidad que se cierran sobre alguien hasta el negro y se abren en lo nuevo. | `at` | 0,9 s para cerrar y otro tanto para abrir |
| `eyes` | Unos párpados que pesan, se cierran y se abren parpadeando. | — | 1,3 s para cerrar y otro tanto para abrir |
| `whip` | La cámara sale disparada hacia un lado y deja una estela. | lado: `left` (por defecto), `right`, `up`, `down` | 0,75 s |

`at` recibe un personaje en escena (se centra en su cara), un sitio (`left`, `center`…) o una fracción (`0.3`). Sin él, el centro. El orden es siempre transición, lado o `at`, duración y, en `bg.set`, `nowait`.

En `bg.set`, quien está en escena sigue en ella. Al saltar texto son instantáneas. Ensayo: `pruebas/transiciones` y `pruebas/transiciones_3`. En el editor, el campo «Transición» las enseña en movimiento.

### Ilustración a pantalla completa

```
cg show reunion
cg show reunion iris at valeria 1s
cg hide fade 1s
```

Cubre la escena con una ilustración, por delante de los personajes, y la añade a la galería del jugador. El diálogo sigue encima. Debajo todo continúa como estaba, y `cg hide` lo devuelve a la vista; un `goto` con transición también la quita.

Admite las mismas transiciones, tiempos y `nowait` que `bg.set`. La cámara no la encuadra, pero los temblores sí la mueven. Se guarda con la partida. La imagen y el título salen de la [galería](#desbloquear-cg); si no está allí, se usa la de `/assets/cg/` con el nombre del ID.

### Filtros

```
filter sepia
filter desaturate bg 2s
filter tint #304080 all 1s
filter glitch chars
filter off bg
filter off 1s
```

Cambia el color de la escena: `sepia`; `desaturate`, en blanco y negro; `tint`, teñida del color que se diga; `glitch`, con interferencias. Se aplica al fondo (`bg`), a los personajes (`chars`) o a todo (`all`, lo normal). El tiempo es lo que tarda en notarse; sin él, 0,8 s.

Cada capa tiene un filtro y el de `all` se suma encima de los otros. `filter off bg` quita solo el del fondo; `filter off`, todos. No detiene la historia, no afecta al cuadro de texto ni al clima, y se guarda con la partida. Sigue hasta `off` o hasta un `goto` con transición.

### Vídeo

```
video intro
video intro 0.8
```

Un vídeo a pantalla completa. El nombre es el archivo sin extensión en `/assets/video/`, en WebM o MP4. El número es el volumen, de 0 a 1, y se ajusta con el de los efectos del jugador.

La historia sigue cuando acaba. Un clic avisa y otro lo salta. Al terminar, la pantalla se queda en negro hasta lo siguiente que se muestre, así que después va el `bg.set` de la escena nueva. La música no se para sola: si estorba, `audio.bgm stop` antes. Al saltar texto leído no se ve. Si el archivo no existe, la historia sigue.

### Comandos propios

```
run latido 3 "#a8323e"
```

Ejecuta algo que esta novela añade al motor. Después del nombre van sus datos, separados por espacios; lo que lleve espacios o `#`, entre comillas. La historia espera a que acabe, y un clic lo corta. Cómo se programan: [`EXTENSIONES.md`](EXTENSIONES.md).

### Fondo vivo

```
bg.motion drift
bg.motion sway
bg.motion off
```

`drift` lo desplaza y acerca muy despacio; `sway` lo mece, como en un barco. No detiene la historia: sigue hasta `off` o hasta un `goto` con transición, y se conserva al cambiar de fondo.

### Clima

```
weather rain
weather snow 0.4
weather fog 0.8 4s
weather embers
weather off
```

`rain`, lluvia; `snow`, nieve; `fog`, niebla; `embers`, brasas. La intensidad va de 0 a 1 y el tiempo es lo que tarda en llegar o en irse. Cae delante de los personajes y detrás del cuadro de texto, no detiene la historia y se guarda con la partida. Sigue hasta `off` o hasta un `goto` con transición. Ensayo: `pruebas/clima`.

### Marcos

```
frame lace
frame ornate 1.5s
frame torn
frame cinema
frame off
```

Rodea la escena: `lace`, encaje; `ornate`, ornamentado; `torn`, papel rasgado; `cinema`, bandas negras. Queda por debajo del cuadro de texto y no detiene la historia. Sigue hasta `off` o hasta un `goto` con transición, y se guarda con la partida. Al pedir otro, el anterior se va a la vez.

### Emociones

```
mood joy
mood sadness 4s
mood anxiety
mood off
```

Tiñe la escena entera: `joy`, luz cálida, colores vivos y destellos que suben; `sadness`, colores apagados, bordes que se cierran y un ritmo más lento (también el texto y los movimientos sin duración escrita); `anxiety`, latidos en los bordes, un temblor ligero y la imagen algo desdoblada. El tiempo es lo que tarda en notarse del todo; sin él, 2 s. No detiene la historia: sigue hasta `off` o hasta un `goto` con transición, y se guarda con la partida. Al pedir otra, una se va mientras llega la otra.

Si el jugador tiene activado «reducir movimiento» en su sistema, la ansiedad no tiembla: quedan los bordes y la imagen desdoblada.

### Presentar a un personaje o un lugar

```
card valeria
card valeria 4s
card place mansion
card place mansion 3s nowait
```

Una tarjeta que entra, se deja leer y sale. El tiempo es lo que se ve; sin él, depende de cuánto haya que leer. Un clic adelanta cada paso. El título de un personaje se escribe en su ficha, en `/dev/characters.html`, y los lugares, en `/dev/places.html`.

Desde que se le presenta, el personaje tiene ficha en Pausa → Personajes.

### Descubrir un dato

```
reveal valeria.secreto
```

Enseña en la ficha de Valeria el dato `secreto` y avisa al jugador sin detener la historia. Hasta entonces se lee `???`. Los descubrimientos son de cada partida: una nueva empieza sin ninguno. Si aún no se había presentado, también abre su ficha.

### Música de fondo

```
audio.bgm play[track_01]
audio.bgm play[track_01] 0.4
audio.bgm play[track_02] 0.4 fade 2s
audio.bgm stop
audio.bgm stop 3s
```

El nombre es el archivo sin extensión en `/assets/audio/bgm/`. Suena en bucle hasta que otra la sustituya o se pare, también al cambiar de escena.

- **Volumen** (0.0–1.0): opcional, por defecto 0.5. Es relativo a lo que el jugador elija en Ajustes. `vol:0.4` también vale.
- **`fade 2s`**: la pista nueva entra poco a poco mientras la anterior se va. Sin él, entra de golpe y la anterior se va en 0,5 s.
- **La misma pista otra vez** no la reinicia: solo cambia su volumen, con `fade` si se quiere.
- **`stop`** la apaga en 1 s, o en lo que se indique.

### Sonidos

```
audio.se play[thunder] 0.9
audio.se loop[rain_ambience] 0.5 fade 2s
audio.se stop[rain_ambience] 2s
audio.se stop
```

El nombre es el archivo sin extensión en `/assets/audio/se/`. Volumen por defecto, 0.8.

- **`play`** suena una vez. Pueden sonar varios a la vez, hasta ocho. Al saltar texto leído no suenan.
- **`loop`** se repite hasta que se pare, también al cambiar de escena. La partida lo guarda. Admite varios a la vez con distinto nombre.
- **`stop[nombre]`** para ese sonido; **`stop`**, todos. Tarda 0,5 s, o lo que se indique.

Mientras alguien habla con voz, la música baja; en la pausa bajan la música y los bucles.
Formatos: `mp3`, `ogg`, `webm`, `m4a` y `wav`. Un bucle en `mp3` puede dejar un hueco mínimo al repetirse: para ellos, mejor `ogg` o `wav`.

---

## Control de flujo

### Pausa

```
wait 2s
wait 500ms
wait 1.5s
```

Bloquea el avance durante el tiempo indicado, con el cuadro de texto retirado. Un clic la termina antes. En modo skip la pausa se omite automáticamente.

### Salto de escena

```
goto cap01/scene_02
goto cap02/final_bueno
goto cap02/scene_01 fade:black
goto cap02/scene_01 fade:white 2s
goto cap02/scene_01 iris at valeria
```

Carga otro archivo `.dan`. La ruta es relativa a `public/scripts/` y no incluye la extensión.

La transición es opcional: `fade:black`, `fade:white` o una de las [transiciones de cine](#transiciones-de-cine). Con ella, el motor cierra la escena antes de cargar la nueva. Con un fundido:

- La pantalla se funde al color indicado (~800ms, o la duración escrita)
- Los sprites, fondo y estado visual del capítulo anterior se limpian mientras el color cubre la pantalla
- La escena nueva carga, y la pantalla se descubre con lo primero que muestre: su fondo, un personaje o un texto
- Un clic completa el fundido en marcha

Usar una transición para cambios de capítulo o saltos narrativos importantes. Los `goto` sin transición son instantáneos, conservan lo que hay en escena y son adecuados para ramificaciones dentro del mismo capítulo.

### Actos y finales

```
act "Acto I — La mansión"
ending
ending verdadero
```

`act` dice en qué acto está el jugador: lo ve en sus partidas guardadas y en la pausa. Sigue hasta el siguiente `act`.

`ending` mira los finales de la página «Finales» de arriba abajo y va, con un fundido a negro, a la escena del primero que cumple sus reglas (puntaje, marcas y objetos). Si no se cumple ninguno, la historia sigue en la línea siguiente. Con un nombre, `ending verdadero`, va a ese final aunque no se cumplan sus reglas: útil para probarlo.

Al acabar la escena del final, el juego enseña su nombre. Para probarlo: `pruebas/finales`.

### Elecciones

```
narrate "¿Confías en Miki?"
choice
    option "Confiar en él"
        set flag.miki_confio = true
        miki:feliz "Sabía que podía contar contigo."
    option "Enseñarle la llave" if inventory.has llave_maestra
        goto cap02/sala_secreta
    option "Callar"
        set flag.miki_confio = false
endchoice
narrate "Aquí se llega con cualquiera, salvo por el goto."
```

Muestra las opciones y espera. Solo ocurre lo que hay bajo la elegida, hasta la siguiente `option` o `endchoice`; después la escena sigue. Dentro cabe cualquier instrucción, también otra elección.

- **Condición:** `if` tras el texto, con lo mismo que en los condicionales: `flag.x == valor`, `score >= 50`, `inventory.has objeto` o varias unidas con `and`, `or` y `not`. Si no se cumple, la opción no aparece. Si no queda ninguna, la escena sigue tras `endchoice`.
- **Pregunta:** es la frase anterior. Un diálogo sigue en su cuadro; una narración se lee encima de las opciones.
- **Saltar texto** se detiene siempre en una elección. En el historial queda «Elegiste…».
- **Al cargar** una partida guardada en una elección, se vuelve a la frase que hace la pregunta.
- **Teclado:** flechas y Enter, o el número de la opción.

### Duelos

```
duel valeria vs detective 4s
    poses valeria ok:sorpresa fail:triste
    poses detective ok:idea fail:pensativa
    round "¡Va a por tu izquierda!"
        option "Esquivar" ok
        option "Bloquear"
        hit
            detective:pensativa "Vaya… lo has visto venir."
        miss
            detective:idea "Demasiado lento."
    narrate "El farol parpadea. Ninguno aparta la mirada."
    round detective:idea "¡Ahora por arriba!" 2.5s
        option "Agacharse" ok
        option "Saltar"
    round "¡Último golpe!"
        option "Desarmarla" ok
        option "Retroceder"
endduel
```

La pantalla se parte en dos, un personaje a cada lado; quien juega es el de la izquierda. Una cinta anuncia cada ronda, se lee un ataque y hay que responder antes de que se vacíe la barra.

Ningún mensaje dice si se ha acertado: lo cuentan los gestos, el golpe y quién gana terreno. Se juegan todas las rondas y al final hay un recuento. **Se gana con más de la mitad: 2 de 3, 3 de 5.** Es obligatorio: al perder, **Intentar de nuevo** vuelve a la primera ronda.

- **Respuesta buena:** `ok` detrás de la opción. Puede haber varias; sin ninguna, el editor avisa.
- **Tiempo:** el de `duel` vale para todas las rondas; cada `round` puede llevar el suyo. Sin nada, 4 s. Empieza a contar cuando salen las opciones.
- **Quién ataca:** el de la derecha. Para que sea el otro, o para cambiar su pose: `round valeria:triste "…"`.
- **Reacciones:** `poses` dice qué gesto pone cada uno cuando le sale bien (`ok`) y cuando le sale mal (`fail`). Es opcional: sin él, reaccionan solo con el movimiento.
- **Contar algo entre rondas:** diálogos y narración, sin límite de tiempo. Bajo `hit`, si acierta; bajo `miss`, si falla o se acaba el tiempo; a la altura de `round`, siempre. Antes de la primera ronda también se puede, y al reintentar no se repite.
- **La sangría cuenta aquí**, y solo aquí: tras un `miss`, una línea a la altura de `round` ya no es suya.
- **Pose de entrada:** `duel valeria:triste vs detective:idea`. Sin pose, la que tengan en escena. No hace falta que hayan entrado.
- **Las opciones cambian de orden** en cada intento: la pista tiene que estar en el texto o en la pose.
- **La pausa** detiene el tiempo. Al cargar una partida guardada en un duelo, empieza de nuevo.
- **Ajustes:** el jugador puede pedir el doble de tiempo o jugar sin límite.
- Lo que pase al ganar se escribe detrás de `endduel`.

Para probarlo: `pruebas/duelo`.

### Puzzle

```
puzzle P01 pass:"¡Lo lograste!" fail:"Casi. Sigue pensando."
```

Abre el acertijo con ese ID: el archivo `public/puzzles/P01.json`, que se crea en `/dev/puzzles.html`. El texto de `pass` o `fail` se muestra como narración al resolver. El resultado queda en `flag.P01_result` como `true` o `false`, disponible para condicionales inmediatamente después.

Si tiene puntos, resolverlo los suma al **puntaje acumulado** de la partida, menos lo que resten los fallos y las pistas abiertas. Fallarlo no suma nada. El puntaje se guarda en el save y se consulta con `if score` (ver Condicionales).

El acertijo ocupa su propia pantalla. Al responder se pasa a la de resolución, donde un personaje piensa y reacciona según el resultado; después la escena sigue con el texto de `pass` o `fail`. Dejarlo sin resolver cuenta como fallo. Uno **de historia** no se puede dejar: `fail` hay que escribirlo, pero no se lee.

Tipos, piezas, pistas y acompañante: [`ACERTIJOS.md`](ACERTIJOS.md).

---

## Estado del juego

### Flags

```
set flag.bosque_visitado = true
set flag.capitulo = 2
set flag.nombre_npc = aldric
set flag.nombre_completo = "Aldric Voss"
```

Los valores `true`/`false` se guardan como booleanos. Los números como números. Cualquier otra cosa como string. Los flags persisten en el save. Un texto con espacios o acentos va entre comillas.

### Cuentas

```
set flag.confianza += 1
set flag.confianza -= 2
set score += 10
set coins -= 1
```

Suman o restan un número. Un flag que no existe empieza en 0. `score` y `coins` nunca bajan de 0.

### Preguntar al jugador

```
input flag.nombre "¿Cómo te llamas?"
input flag.nombre "¿Cómo te llamas?" default:"Val"
```

El jugador escribe hasta 40 caracteres y se guardan en ese flag. Con `default`, puede dejarlo vacío y vale esa respuesta; sin él, tiene que escribir algo. Lo que escribe siempre es texto: si pone `{b}`, se ve `{b}`.

### Inventario

```
set inventory.add    llave_maestra
set inventory.remove llave_maestra
```

El jugador ve un aviso al conseguir algo nuevo. Lo que lleva está en **Objetos**: en la barra, en Pausa o con la tecla `I`.

El nombre, la imagen y la descripción se escriben en `/dev/items.html`. Un objeto que no esté allí también funciona: se ve con su ID (`llave_maestra` → «Llave maestra») y el editor avisa.

No hay duplicados y se guarda en la partida.

### Monedas de pista

```
coins +1
coins +3
```

Da monedas al jugador, que ve un aviso breve. `set coins += 1` hace lo mismo, y `set coins -= 1` las gasta sin aviso. Se gastan solas al abrir pistas en los acertijos que las piden (ver [`ACERTIJOS.md`](ACERTIJOS.md)). Se guardan en la partida. Su nombre se elige en `/dev/interface.html` → «Puntos y monedas».

---


### Desbloquear CG

```
unlock cg_01
```

Desbloquea una imagen en la galería permanente sin enseñarla; `cg show` la enseña y la desbloquea. El CG queda disponible en la pantalla de Galería del menú principal y sobrevive a cualquier acción del jugador — nueva partida, borrar saves, cambiar de navegador no aplica (ver limitaciones de IndexedDB).

El título, la imagen, la pista y el orden de cada ilustración están en `public/gallery.json`, que se edita en `/dev/gallery.html`. El jugador ve un hueco con su pista por cada una que le falta.

Una ilustración que no está en esa lista también se puede desbloquear: usa la imagen de `/assets/cg/` con el nombre del ID, y el título de `unlock cg_01 title:"La reunión"` o, si no lo lleva, el ID.

A diferencia de `set flag.*`, el desbloqueo es irreversible por diseño — no hay instrucción para bloquear de nuevo un CG.

## Efectos de pantalla

### Cámara

```
camera zoom 1.3 at valeria 1.2s
camera pan to 0.3 0.5 1s
camera roll 4 0.8s
camera shake 0.4s
camera shake 0.8s 1
camera reset 0.8s
```

Mueve el fondo y los personajes, nunca el cuadro de texto. El fondo está más lejos y se mueve menos que ellos (parallax), sin escribir nada. El encuadre se mantiene hasta otro `camera` y se guarda en la partida.

- **`zoom`**: 1 es el plano general; más, se acerca. `at` indica a qué: un personaje (enfoca su cara), un sitio o una fracción del ancho. Para alejarse, un valor menor.
- **`pan to x y`**: mira a otro punto, en fracciones de la pantalla. La cámara nunca enseña los bordes, así que **solo se nota con zoom**: cuanto más cerca, más recorrido.
- **`roll`**: inclina los grados indicados (negativo, al otro lado). Se acerca lo justo para no enseñar los bordes.
- **`shake`**: temblor que se apaga solo. La intensidad va de 0 a 1 (0.5 por defecto). `fx shake 0.4s` es la forma antigua y sigue funcionando.
- **`reset`**: vuelve al plano general.

### Flash

```
fx flash white 0.3s
fx flash black 0.5s
```

Destello de color sobre toda la pantalla. Sube rápido y se apaga despacio. Bloquea hasta que el destello desaparece completamente.

Colores soportados: `white` · `black`

### Vignette

```
fx vignette on
fx vignette off
```

Activa o desactiva un oscurecimiento de bordes sobre el canvas. La transición de encendido/apagado es suave (~600ms) pero no bloquea — la siguiente instrucción se ejecuta inmediatamente.

Útil para sostener tensión durante una secuencia sin interrumpir el flujo de diálogo.

### Manchas

```
fx splat ink
fx splat petals 0.8
fx splat blood 0.3 6s
```

Algo salpica la pantalla, escurre y se va: `ink` (tinta), `blood` (sangre), `mud` (barro), `rain` (gotas de lluvia) o `petals` (pétalos). El número es la cantidad, de 0 (unas gotas) a 1 (casi todo); sin él, 0,5. El tiempo es lo que se ve; sin él, 6 s.

Queda por debajo del cuadro de texto, no detiene la historia y un clic no la borra. Es pasajera: no se guarda con la partida. Al saltar texto leído no aparece.

---

## Condicionales

```
if flag.miki_confio == true
    valeria:neutral "Miki dijo que la respuesta estaba aquí."
else
    valeria:triste "Vine sola."
endif
```

```
if flag.intentos > 3
    narrate "Demasiados intentos. El tiempo se acaba."
endif
```

```
if score >= 100
    narrate "Resolviste casi todo. Aldenmoor no tiene secretos para ti."
endif
```

```
if inventory.has llave_maestra
    goto sala_secreta
else
    narrate "La puerta no cede. Te falta algo."
endif
```

### Varios casos

```
if flag.confianza >= 5
    miki:neutral "Te lo cuento todo."
elif flag.confianza >= 2
    miki:neutral "Te cuento una parte."
else
    miki:neutral "No hay nada que contar."
endif
```

Ocurre solo el primer caso que se cumple. Puede haber varios `elif`, siempre antes del `else`.

### Combinar condiciones

```
if flag.miki_confio and not inventory.has llave_maestra
if (score >= 100 or coins > 3) and flag.nombre != "Aldric Voss"
```

- `not` va antes que `and`, y `and` antes que `or`. Los paréntesis cambian el orden.
- `flag.x` a secas se cumple si existe y no es `false`, `0` ni vacío.
- `coins` se compara como `score`, siempre con un número.
- Vale igual en `if`, `elif` y `option`.

Una condición mal escrita no se cumple nunca, y el editor señala dónde falla.

El `else` es opcional. Siempre cerrar con `endif`. Los bloques pueden anidarse. El motor evalúa `true`/`false` como booleanos, números como números, el resto como strings.

**Operadores soportados:** `==` `!=` `>` `<` `>=` `<=`

`score` es el puntaje acumulado de la partida (la suma de los puzzles resueltos). Se compara siempre con un número. No confundir con `flag.score`, que sería un flag cualquiera.

---

## Convenciones

| Elemento | Formato | Ejemplo |
|---|---|---|
| ID de personaje | minúsculas, snake_case | `valeria`, `guardian_norte` |
| Alias de pose | minúsculas | `neutral`, `triste`, `sorpresa` |
| ID de puzzle | mayúsculas + número | `P01`, `P02` |
| Flag | snake_case | `bosque_visitado`, `cap2_iniciado` |
| Ítem de inventario | snake_case | `llave_maestra`, `mapa_viejo` |
| ID de voz | 3 dígitos entre corchetes | `[001]`, `[042]` |
| Nombre de audio/bg | snake_case sin extensión | `track_01`, `mansion_entrada` |
| Ruta de escena | carpeta/nombre sin extensión | `cap01/scene_02` |

---

## Ejemplo de escena completa

El siguiente script es funcional y cubre las instrucciones principales del lenguaje.

```
# cap02/scene_01.dan — La mansión Voss

pawn valeria, miki

bg.set forest fade 2s
audio.bgm play[track_01] 0.35

narrate "La mansión Voss llevaba décadas abandonada. Nadie entraba por voluntad propia."

narrate "Valeria entró."

show valeria:neutral at center fade

if flag.miki_confio == true
    valeria:neutral "Miki dijo que la respuesta estaba aquí. Confío en eso."
else
    valeria:triste "Vine sola. Supongo que así tenía que ser."
endif

narrate "Las paredes guardaban retratos de una familia que el pueblo prefería olvidar."

valeria:neutral "Aldric. Ese nombre aparece en todos los marcos." [001]

audio.se play[rain_ambience] 0.5
puzzle P02 pass:"El nombre resonó en la sala." fail:"Silencio. No era ese nombre."

if flag.P02_result == true
    set flag.conoce_aldric = true
    narrate "Algo se desbloqueó. No una puerta — una memoria que no era suya."
    valeria:sorpresa "¿Cómo sé ese nombre? Nunca lo había escuchado."
else
    set flag.conoce_aldric = false
    valeria:triste "Me estoy perdiendo algo importante."
endif

if flag.miki_confio == true
    show miki:neutral at right slide
    miki:neutral "Te dije que estarías aquí."
    valeria:sorpresa "¿Cómo sabes lo de la llave?"
    miki:neutral "Porque yo la puse ahí."
    wait 0.6s
    hide miki fade
    narrate "Valeria se quedó sola con esa respuesta."
endif

if inventory.has llave_maestra
    puzzle P03 pass:"El mecanismo cedió. Detrás del reloj, un pasadizo." fail:"La llave no giró."
else
    narrate "La ranura estaba ahí, esperando algo que Valeria no tenía."
    valeria:triste "Necesito encontrar la llave primero."
endif

if flag.P03_result == true
    set flag.pasadizo_abierto = true
    valeria:sorpresa "Ahí estás. Finalmente."
else
    valeria:triste "Volveré. Y esta vez traeré lo que necesito."
endif

set flag.cap02_completo = true

wait 1s

narrate "Aldenmoor guarda sus muertos con cuidado. Pero los vivos son más difíciles de contener."
```