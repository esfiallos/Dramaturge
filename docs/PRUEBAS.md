# Levantar el proyecto y probarlo

## Arrancar

Desde la carpeta `Dramaturge`:

```bash
npm install   # solo la primera vez, o si se borró node_modules
npm run dev
```

Se abre el editor de guion. La terminal debe seguir abierta; `Ctrl + C` apaga el servicio.

## Direcciones

| Qué | Dirección |
|---|---|
| Juego | <http://localhost:5173/> |
| Editor de guion | <http://localhost:5173/dev/editor.html> |
| Editor de acertijos | <http://localhost:5173/dev/puzzles.html> |
| Personajes | <http://localhost:5173/dev/characters.html> |
| Lugares | <http://localhost:5173/dev/places.html> |
| Objetos | <http://localhost:5173/dev/items.html> |
| Pantalla de título | <http://localhost:5173/dev/title.html> |
| Depurar | <http://localhost:5173/dev/debug.html> |
| Galería | <http://localhost:5173/dev/gallery.html> |
| Capítulo de prueba | <http://localhost:5173/?escena=pruebas/acertijos> |
| Actos y finales | <http://localhost:5173/?escena=pruebas/finales> |
| Transiciones de cine | <http://localhost:5173/?escena=pruebas/transiciones> |
| Cuentas, condiciones y preguntas | <http://localhost:5173/?escena=pruebas/logica> |
| Música y sonidos | <http://localhost:5173/?escena=pruebas/audio> |
| Texto animado, ilustraciones y filtros | <http://localhost:5173/?escena=pruebas/expresividad> |
| Comando y acertijo propios | <http://localhost:5173/?escena=pruebas/extensiones> |
| Objetos y acertijo de historia | <http://localhost:5173/?escena=pruebas/objetos> |
| Textos largos sobre la escena | <http://localhost:5173/?escena=pruebas/texto> |
| Duelo rápido | <http://localhost:5173/?escena=pruebas/duelo> |
| Estilos y elecciones | <http://localhost:5173/?escena=pruebas/elecciones> |

`/?escena=<carpeta>/<escena>` abre el juego en esa escena. Solo existe en desarrollo. Empieza una
partida nueva y reemplaza el autoguardado; si ya hay uno, avisa antes.

## Recorrido rápido

1. Juega el **capítulo de prueba**.
2. En **Acertijos**: **Nuevo** → plantilla → rellena las fichas hasta que Revisión diga «Todo en orden».
3. **Probar en grande** para jugarlo; después, **Guardar**.
4. En **Guion**: abre una escena, inserta un **Acertijo** y elige el tuyo.
5. **Jugar escena** la abre en el juego completo. Si hay cambios, los guarda antes.

Cómo se diseña un acertijo: [`ACERTIJOS.md`](ACERTIJOS.md).

## Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| La terminal muestra otro puerto | El 5173 está ocupado, normalmente por otra terminal con el servicio. Usa la dirección indicada o cierra la otra |
| No aparecen las partidas | Se guardan por navegador y por puerto: vuelve al mismo navegador y al 5173 |
| No se ve un cambio | Recarga con `Ctrl + F5` |
| El editor no guarda | Comprueba que `npm run dev` siga en marcha |

## Comprobar el código

```bash
npm test
npm run typecheck
npm run build     # tarda más; deja el juego en dist/
```
