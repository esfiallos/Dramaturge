# Workflow de producción — Dramaturge

Guía de referencia para incorporar assets y contenido al proyecto. La regla general: cuantos menos pasos, menos errores. La mayoría de los assets se incorporan simplemente copiando archivos al lugar correcto.

---

## Assets que solo necesitan copiarse

No requieren tocar código ni base de datos. Solo el archivo en su carpeta.

### Fondos (bg)

```
public/assets/bg/
    mansion_entrada.webp
    bosque_noche.webp
    sala_reloj.webp
```

En el script: `bg.set mansion_entrada` o `bg.set mansion_entrada fade 1.5s`

El renderer prueba automáticamente `webp → png → jpg → jpeg`. Usar webp siempre — mejor compresión.

### Música (bgm)

```
public/assets/audio/bgm/
    track_01.mp3
    tension_01.mp3
```

En el script: `audio.bgm play[track_01]` o `audio.bgm play[track_01] 0.4`

### Efectos de sonido (se)

```
public/assets/audio/se/
    rain_ambience.mp3
    clock_tick.mp3
    door_open.mp3
```

En el script: `audio.se play[rain_ambience]` o `audio.se play[rain_ambience] 0.5`


### CGs (imágenes de escena)

```
public/assets/cg/
    cg_01.webp
    cg_reunion.webp
```

En el script: `unlock cg_01` o `unlock cg_reunion title:"La reunión"`

El CG se registra en la galería permanente al ejecutarse esa línea por primera vez. Las siguientes veces el motor lo ignora. El jugador puede verlo desde Galería en el menú principal en cualquier momento.

Usar webp siempre. El renderer también prueba png si webp falla.

### Voces

Cada grabación es de un diálogo: `valeria:neutral "Texto." [001]` suena con `public/assets/audio/voice/VAL_001.mp3` (también WebM, OGG, M4A o WAV). El prefijo `VAL_` es del personaje; el número lo pone el editor y no se repite entre escenas.

En el editor hay tres sitios para trabajar con ellas:

- **El guion:** cada diálogo lleva su voz a la derecha: verde si está grabada (con ▶ para oírla), naranja si falta y «+ Voz» si no tiene. Al pulsarla se elige el siguiente nombre libre, una grabación sin usar, grabar o subir. También con el botón **Voz**, con `/voz` debajo del diálogo o soltando un audio encima.
- **La ficha de un diálogo:** escuchar, grabar con el micrófono, subir un archivo o quitar la voz.
- **El botón Doblaje:** todas las líneas de la escena con su estado (*Grabada*, *Falta grabar*, *Sin voz*), con filtros por personaje y por lo que falta.

Para grabar fuera del editor:

1. Filtrar por personaje y pulsar **Guion para grabar (CSV)**. Numera las líneas que falten y da el nombre que debe tener cada archivo.
2. Arrastrar todos los audios al panel. Los que se llamen como dice la tabla van a su línea; los demás se reparten en orden entre lo que falta. Antes de guardar se enseña el reparto.
3. Guardar la escena: los audios se guardan al momento, pero los números van en el guion.

Las grabaciones que ninguna escena usa salen debajo de la zona de arrastrar, para asignarlas o borrarlas.

---

## Lugares y fondos

En `/dev/places.html` cada lugar tiene su nombre, la frase de su tarjeta (`card place bosque`) y sus fondos. Se arrastra cada fondo a su lugar, o se elige en su lista; uno solo puede estar en un lugar. Se guarda solo, en `public/places.json`. En el guion, los fondos salen agrupados por lugar.

Las imágenes nuevas se dejan en `public/assets/bg/` y aparecen en **Sin lugar**.

---

## Objetos

En `/dev/items.html` cada objeto tiene su nombre, su imagen y lo que se lee al mirarlo. La imagen se elige o se suelta encima, y se copia a `public/assets/items/`; mejor con fondo transparente. Se guarda solo, en `public/items.json`.

En el guion se dan con **Dar objeto** y se quitan con **Quitar objeto**. En un acertijo se piden con **Presentar un objeto**. Dónde sale el botón **Objetos** del jugador se elige en `/dev/interface.html`.

---

## Personajes

Están en `public/characters.json`, que viaja con el proyecto. Se editan en `/dev/characters.html`; no hay que tocar el archivo ni exportar nada.

1. **Nuevo personaje** y escribir el nombre. El ID y el prefijo de voces se rellenan solos, sin chocar con los que ya hay. El ID da nombre a su carpeta, `public/assets/sprites/<id>/`, que es solo suya: nadie más ve sus imágenes.
2. Arrastrar las imágenes al formulario. Se copian a su carpeta y cada una pasa a ser una pose con el nombre del archivo, que se puede cambiar. También se pueden dejar a mano en la carpeta: aparecen como *Imágenes sin usar*.
   **Nuevo estilo** crea una carpeta dentro de la suya (`valeria/uniforme`), para otra ropa u otra época. Las imágenes van al estilo elegido, y sus poses llevan el nombre delante: `valeria:uniforme_feliz`. En el guion, las poses salen agrupadas por estilo.
3. Guardar. El personaje queda disponible en el editor y en el juego.

En **Ficha** se escriben el título que sale en su tarjeta (`card valeria`), la descripción y los datos que el jugador lee en Pausa → Personajes. Un dato **secreto** se ve como `???` hasta que el guion lo descubre con la línea que aparece debajo (`reveal valeria.miedo`).

El panel no deja guardar datos que romperían el juego (ID o prefijo repetido, poses sin imagen…) y avisa antes de quitar una pose o un personaje que alguna escena usa. El prefijo queda fijo cuando ya hay grabaciones.

Los personajes creados con versiones anteriores estaban en el navegador: si hay alguno distinto, el panel ofrece pasarlo al proyecto.

---

## Scripts (lenguaje Koedan)

Los scripts viven en `public/scripts/` organizados por capítulo:

```
public/scripts/
    cap01/
        scene_01.dan
        scene_02.dan
        scene_02_pass.dan
        scene_02_fail.dan
    cap02/
        scene_01.dan
```

El goto usa la ruta relativa sin extensión: `goto cap01/scene_02_pass`

Para escribir y probar escenas sin ejecutar el juego completo: `/dev/editor.html`

- **Escribir:** en una línea vacía, lo que se teclea es narración. Enter tras un diálogo sigue con el mismo personaje; Enter en uno vacío sale de él.
- **Insertar:** con «Insertar» (`Ctrl+K`), que busca por nombre o por lo que hace, o con `/` en una línea vacía (`/zoom`, `/entra`…). La estrella pone o quita una acción de la barra.
- **Cambiar datos:** clic en una etiqueta o en un diálogo abre su ficha, con lo que hay en el proyecto.
- **Reparto:** encima de la página se ve siempre cuántos son y quiénes, con su retrato. Al añadir o quitar a alguien se resalta y se avisa. El botón, o pulsar esa tira, abre los personajes con su cara para marcar quién participa, y permite crear uno nuevo. Quien habla o entra se añade solo.
- **Quién está en escena:** «Mover» y «Sale» ofrecen solo a quien ha entrado. Si no ha entrado, la revisión avisa y «Que entre antes» añade su entrada. Hablar *fuera de escena* es válido y no da aviso.
- **Automático:** las comillas y el cierre de los bloques.
- **Guardar** (Ctrl+S) escribe en `public/scripts/`. Si el archivo cambió fuera, pregunta antes.
- **Probar escena** (Ctrl+Enter) o **desde aquí** (Ctrl+Mayús+Enter), que monta el fondo y los personajes de ese punto. Supone que las condiciones anteriores se cumplieron.
- **Código** muestra el `.dan` tal cual.

---


## PWA — instalación como app

El juego incluye `manifest.json` con `orientation: landscape` y `display: standalone`. Para que el navegador ofrezca el botón "Instalar aplicación" se necesitan dos pasos pendientes:

1. Crear los iconos en `public/assets/icons/`:
   - `icon-192.png` — 192×192 px, logo del juego
   - `icon-512.png` — 512×512 px, misma imagen

2. Añadir un Service Worker. Sin SW la instalación no es posible. Un SW básico de cache-first para los assets es suficiente — hay plantillas en Vite con el plugin `vite-plugin-pwa`.

Sin completar estos pasos el juego funciona normalmente en el navegador — solo no aparece la opción de instalar.

## Errores comunes

**Sprite no aparece:**  
El alias en el script (`valeria:triste`) no coincide con el alias registrado en la DB. Abrir `/dev/characters.html`, verificar que el alias existe y que el archivo también existe en la carpeta.

**Audio no suena:**  
El nombre en el script no coincide con el nombre del archivo. El motor no da error visible — simplemente no reproduce. Verificar nombre exacto en la carpeta.

**Personaje no encontrado:**  
`pawn aldric` fallará si `aldric` no está en la DB. Registrarlo en `/dev/characters.html` antes de escribir la escena.

**CG no aparece en galería:**
La instrucción `unlock` solo escribe en la DB si el CG no estaba desbloqueado. Si el archivo se añadió después de que el jugador ya pasó por esa línea, el CG está desbloqueado pero la imagen no existía. Solución: borrar la entrada en `/dev/debug.html` o usar el panel de IndexedDB del navegador (DevTools → Application → IndexedDB → DramaturgeDB → gallery).

**bg.set no cambia el fondo:**  
El archivo no existe en `public/assets/bg/` o el nombre difiere (mayúsculas, extensión). El renderer prueba todos los formatos pero el nombre base debe coincidir exactamente.

---

## Herramientas de desarrollo

| URL | Función |
|-----|---------|
| `/dev/editor.html` | Editor de scripts con preview, exportador de VO |
| `/dev/characters.html` | Gestión de personajes |
| `/dev/places.html` | Lugares y sus fondos |
| `/dev/items.html` | Objetos del jugador |
| `/dev/canvas.html` | Vista del renderer PixiJS con HUD de prueba |
| `/dev/debug.html` | Consola de estado del engine en tiempo real |