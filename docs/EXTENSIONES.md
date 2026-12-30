# Extensiones

Añaden a tu novela acertijos y comandos propios **sin tocar el motor**. Viven en `src/extensions/`:
cada archivo registra lo suyo y se importa en `src/extensions/index.ts`. Desde ese momento
aparecen en el editor, se revisan y se juegan como los del motor.

| Quiero… | Función | Ejemplo |
|---|---|---|
| Una forma nueva de responder un acertijo | `registerAnswer` | [`interruptores.ts`](../src/extensions/interruptores.ts) |
| Algo nuevo que ver en su enunciado | `registerPiece` | — |
| Una orden nueva en el guion | `registerCommand` | [`latido.ts`](../src/extensions/latido.ts) |

Ensayo: <http://localhost:5173/?escena=pruebas/extensiones>. Los ejemplos se pueden borrar:
quita su línea de `index.ts`, el acertijo `E06` y esa escena.

## Un acertijo propio

```ts
import { registerAnswer } from '../modules/puzzle/plugins.ts';
import { h } from '../ui/dom.ts';

interface Contador { type: 'contador'; total: number }

registerAnswer<Contador, number>('contador', {
    label: 'Contador',                       // en el editor
    help: 'Pulsar el número justo de veces.',
    fields: [{ key: 'total', label: 'Veces', kind: 'number' }],
    create: () => ({ type: 'contador', total: 3 }),

    check: ({ total }, report) => { if (!(total > 0)) report('Hace falta al menos una vez.'); },
    isCorrect: ({ total }, answer) => answer === total,

    draw(_spec, { set }) {
        let times = 0;
        const button = h('button', { type: 'button', 'data-focus': true, on: { click: () => {
            button.textContent = String(++times);
            set(times);
        } } }, '0');
        return button;
    },
});
```

| Parte | Qué es |
|---|---|
| `fields` | La ficha del editor. Tipos de campo: los de `FieldKind` en `src/modules/puzzle/catalog.ts` |
| `create` | Los datos de uno recién creado. Se guardan en `public/puzzles/<ID>.json` |
| `check` | Opcional. Lo que impide jugarlo, o `report(texto, 'warning')` si es un consejo |
| `texts` | Opcional. Copia con los textos para el jugador pasados por `map`, para traducirlos |
| `isCorrect` | Si la respuesta vale. Solo en respuestas |
| `draw` | El elemento que se ve. Se llama una vez por acertijo; tras un fallo se conserva |

`draw` recibe `inventory`, `flags` (solo para leer) y `playSound(nombre, volumen)`. En las respuestas,
también `set`: llámalo en cada cambio con la respuesta, o con `null` si aún no está completa.

Del título, las pistas, los puntos, los intentos y la resolución se encarga el motor.

**Para que se pueda jugar siempre:** ratón, dedo y teclado; `data-focus` en lo primero que se usa;
`aria-label` en lo que no lleva texto. Los textos, con `t('…')`. El CSS, en un archivo al lado que
importa la extensión, con las clases empezando por el nombre del tipo.

## Un comando propio

```
run latido 3 "#a8323e"
```

`run`, el nombre y los datos separados por espacios. Lo que lleve espacios o `#`, entre comillas.

```ts
import { registerCommand } from '../core/storyCommands.ts';

registerCommand('latido', {
    label: 'Latido',
    help: 'Los bordes de la pantalla laten en un color.',
    usage: '[veces] ["#color"]',
    async run([times = '2', color = '#a8323e'], { layer, signal }) { /* … */ },
});
```

| Recibe | Para qué |
|---|---|
| `layer` | Una capa vacía sobre la escena, bajo el cuadro de texto. Se quita sola al acabar |
| `signal` | Se corta con un clic, al saltar texto o al salir. La historia sigue en ese momento |
| `getFlag`, `setFlag`, `hasItem` | Los datos de la partida. `setFlag('visto', true)` se consulta con `if flag.visto == true` |
| `playSound` | Un sonido de `assets/audio/se/` |

- Si `run` devuelve una promesa, la historia espera a que acabe. Si no, sigue y la capa se quita.
- Al saltar texto se llama igual, con `signal` ya cortado: guarda los datos primero y no animes nada.
- Si falla, se anota en la consola y la historia sigue.
- Lo que se ve no se guarda con la partida: es para efectos de un momento, no para dejar algo puesto.
- «Probar desde aquí» no repite los comandos propios anteriores.
