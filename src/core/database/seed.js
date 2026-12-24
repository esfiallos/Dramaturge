// src/core/database/seed.js
//
// Seed de producción.
// Los personajes se insertan UNA SOLA VEZ, cuando la DB está vacía. Los puzzles, en cada arranque.
//
// PARA AUDITAR / EDITAR PERSONAJES EN DEV → usar /dev/characters.html
//
// PARA AÑADIR UN PERSONAJE NUEVO:
//   1. Añadir su entrada en CHARACTERS
//   2. Poner sus sprites en /public/assets/sprites/{carpeta}/
//   3. Si ya corriste el juego antes, borrar la DB en DevTools → Application → IndexedDB
//      o añadir una nueva versión en db.ts para migrar automáticamente.
//
// PARA AÑADIR UN PUZZLE NUEVO:
//   1. Añadir su entrada en PUZZLES con un puzzleId único (P01, P02, ...)
//   2. Referenciarlo en el script .dan con: puzzle P01 pass:"..." fail:"..."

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

// ─── Puzzles ──────────────────────────────────────────────────────────────────
//
// Tipos soportados:
//   MULTIPLE_CHOICE  { options: string[], answer: number (índice) }
//   FREE_TEXT        { answer: string (comparación case-insensitive) }
//   INVENTORY        { requiredItem: string (itemKey que hay que elegir) }
//
// Campos comunes opcionales:
//   score            puntos que suma al resolverlo (puntaje acumulado, DRM-079)
//   attempts         intentos antes de darlo por fallado (1 por defecto)
//   host             quién aparece y con qué poses; por defecto el de src/novel.ts
//                    { character: 'miki', poses: { thinking: 'neutral', pass: 'feliz', fail: 'neutral' } }

/** @type {import('./db.ts').PuzzleData[]} */
const PUZZLES = [
    {
        puzzleId:    'P01',
        type:        'MULTIPLE_CHOICE',
        title:       'El Código del Bibliotecario',
        description: '¿Cuántos sellos tiene el sello mayor de la biblioteca antigua?',
        options:     ['Tres sellos', 'Siete sellos', 'Doce sellos'],
        answer:      1,
        score:       10,
        attempts:    2,
    },
    {
        puzzleId:    'P02',
        type:        'FREE_TEXT',
        title:       'La Contraseña Olvidada',
        description: 'En el margen del diario encontraste una pista: «el nombre del primer guardián».',
        answer:      'aldric',
        score:       20,
        attempts:    3,
    },
    {
        puzzleId:    'P03',
        type:        'INVENTORY',
        title:       'La Puerta Sellada',
        description: 'El reloj tiene una ranura. ¿Qué objeto usarás?',
        requiredItem: 'llave_maestra',
    },

    // ── Añadir nuevos puzzles aquí ────────────────────────────────────────────
];

// ─── Función principal ────────────────────────────────────────────────────────

/**
 * Los personajes se insertan solo si la DB está vacía: después se editan en
 * /dev/characters.html. Los puzzles se definen en este archivo, así que se
 * actualizan en cada arranque.
 *
 * @param {import('../database/db.ts').DramaturgeDB} db
 * @returns {Promise<boolean>} true si se insertaron personajes, false si ya había
 */
export async function seedProductionDB(db) {
    await db.puzzles.bulkPut(PUZZLES);

    const count = await db.characters.count();
    if (count > 0) return false;

    console.log('[Seed] DB vacía — insertando datos iniciales...');

    await db.characters.bulkPut(CHARACTERS);

    console.log(`[Seed] ✓ ${CHARACTERS.length} personaje(s) insertados.`);
    return true;
}