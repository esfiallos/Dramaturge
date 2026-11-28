## Qué hace este PR

Descripción breve. Si resuelve una Issue, ponla aquí: `Closes #123`

## Tipo de cambio

- [ ] Bug fix
- [ ] Feature nueva
- [ ] Documentación
- [ ] Refactor (sin cambio de comportamiento)
- [ ] Otro:

## Archivos modificados

Lista los archivos principales que tocaste y por qué.

## Cómo probarlo

Pasos concretos para verificar que el cambio funciona. Si añadiste una instrucción Koedan, incluye un fragmento `.dan` de prueba.

## Checklist

- [ ] Probado en Chrome o Firefox
- [ ] `npm test` en verde (tests añadidos o actualizados si cambia el comportamiento)
- [ ] Si toca el lenguaje Koedan → `docs/KOEDAN.md` actualizado en este PR
- [ ] Si toca el workflow de assets → `docs/WORKFLOW.md` actualizado en este PR
- [ ] Si añade una tabla o cambia el schema de la DB → versión incrementada en `db.js`
- [ ] El código interno de Engine/InstructionExecutor avanza con `#advance()` / `hooks.advance()`, nunca con `next()`
- [ ] Un PR — un cambio (no mezcla features no relacionadas)