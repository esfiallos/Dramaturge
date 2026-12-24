// dev/snippets.js — bloques que inserta la barra del editor. Koedan válido (hay un test).

export const SNIPPETS = [
    { label: 'Diálogo',     code: 'valeria:neutral "Texto del diálogo"' },
    { label: 'Narración',   code: 'narrate "Texto de la narración"' },
    { label: 'Personajes',  code: 'pawn valeria, miki' },
    { label: 'Mostrar',     code: 'show valeria:neutral at left fade' },
    { label: 'Ocultar',     code: 'hide valeria fade' },
    { label: 'Fondo',       code: 'bg.set forest fade 1.5s' },
    { label: 'Música',      code: 'audio.bgm play[track_01]' },
    { label: 'Sonido',      code: 'audio.se play[rain_ambience] 0.7' },
    { label: 'Pausa',       code: 'wait 1s' },
    { label: 'Efecto',      code: 'fx shake 0.4s' },
    { label: 'Acertijo',    code: 'puzzle P01 pass:"Texto si acierta" fail:"Texto si falla"' },
    { label: 'Objeto',      code: 'set inventory.add llave_maestra' },
    { label: 'Flag',        code: 'set flag.nombre = true' },
    { label: 'Condición',   code: 'if flag.nombre == true\n    narrate "Si se cumple"\nelse\n    narrate "Si no se cumple"\nendif' },
    { label: 'Ir a escena', code: 'goto cap02/scene_01 fade:black' },
];
