// src/core/database/seed.js
//
// Seed de producción.
// En cada arranque se añaden los personajes que falten en la DB; los que ya están no se tocan.
//
// PARA AUDITAR / EDITAR PERSONAJES EN DEV → usar /dev/characters.html
//
// PARA AÑADIR UN PERSONAJE NUEVO:
//   1. Añadir su entrada en CHARACTERS
//   2. Poner sus sprites en /public/assets/sprites/{carpeta}/
//
// Para corregir uno que ya está en tu navegador, edítalo en ese panel.
//
// Los acertijos no están aquí: son archivos de public/puzzles/, y se crean en /dev/puzzles.html.

// ─── Personajes ───────────────────────────────────────────────────────────────
//
// Estructura de cada personaje:
//   id          {string}  Identificador único. Usado en scripts: pawn valeria
//   name        {string}  Nombre mostrado en los diálogos.
//   basePath    {string}  Carpeta de sprites. Debe empezar y terminar con /
//   voicePrefix {string}  Prefijo de archivos de voz. Ej: VAL_ → VAL_001.mp3
//   poses       {Array}   Lista de { alias, file }
//                           alias → nombre usado en el script: valeria:triste
//                           file  → archivo relativo a basePath

const CHARACTERS = [
    {
        id:          'valeria',
        name:        'Valeria',
        basePath:    '/assets/sprites/v/',
        voicePrefix: 'VAL_',
        poses: [
            { alias: 'neutral',  file: 'v_idle'       },
            { alias: 'triste',   file: 'v_sad'         },
            { alias: 'sorpresa', file: 'v_surprised'   },
        ],
    },
    {
        id:          'miki',
        name:        'Miki',
        basePath:    '/assets/sprites/m/',
        voicePrefix: 'MIK_',
        poses: [
            { alias: 'neutral', file: 'm_idle'  },
            { alias: 'feliz',   file: 'm_happy' },
        ],
    },

    {
        id:          'detective',
        name:        'Detective',
        basePath:    '/assets/sprites/detective/',
        voicePrefix: 'DET_',
        poses: [
            { alias: 'neutral',   file: 'd_idle'     },
            { alias: 'pensativa', file: 'd_thinking' },
            { alias: 'idea',      file: 'd_idea'     },
            { alias: 'explica',   file: 'd_explains' },
        ],
    },

    // ── Añadir nuevos personajes aquí ─────────────────────────────────────────
    // {
    //     id:          'guardian',
    //     name:        'El Guardián',
    //     basePath:    '/assets/sprites/g/',
    //     voicePrefix: 'GRD_',
    //     poses: [
    //         { alias: 'neutral', file: 'g_idle.png' },
    //     ],
    // },
];

// ─── Función principal ────────────────────────────────────────────────────────

/**
 * Añade los personajes de CHARACTERS que falten. Los que ya están no se tocan:
 * pudieron editarse en /dev/characters.html.
 *
 * @param {import('../database/db.ts').DramaturgeDB} db
 */
export async function seedProductionDB(db) {
    const known = await db.characters.toCollection().primaryKeys();
    const missing = CHARACTERS.filter(({ id }) => !known.includes(id));
    if (!missing.length) return;
    // `put`: dos pestañas pueden arrancar a la vez.
    await db.characters.bulkPut(missing);
    console.log(`[Seed] ✓ Personajes añadidos: ${missing.map(({ id }) => id).join(', ')}.`);
}
