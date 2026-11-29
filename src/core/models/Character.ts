// src/core/models/Character.ts

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface PoseDefinition {
    /** Nombre usado en el script .dan (ej: 'neutral', 'triste') */
    alias: string | null;
    /** Nombre del archivo relativo a basePath (sin extensión) */
    file: string | null;
}

/** Personaje tal como se guarda en la DB (y, desde E2, en los archivos de contenido). */
export interface CharacterData {
    id: string;
    name: string;
    /** Ruta base de sprites, ej: '/assets/sprites/v/' */
    basePath: string;
    /** Prefijo de archivos de voz, ej: 'VAL_' */
    voicePrefix: string;
    poses: Array<Partial<PoseDefinition> | null>;
}

/** Número fijo de slots de pose del panel de personajes. */
const POSE_SLOT_COUNT = 8;

// ─── Character ────────────────────────────────────────────────────────────────

/**
 * Modelo de un personaje cargado en memoria desde la DB.
 *
 * Encapsula la resolución de sprites por alias de pose.
 * Se instancia desde `CharacterData` (objeto plano de Dexie) —
 * nunca se serializa de vuelta a la DB.
 *
 * @example
 * const character = new Character(characterData);
 * const spritePath = character.getSprite('neutral'); // '/assets/sprites/v/v_idle'
 */
export class Character {

    readonly id: string;

    /** Nombre visible en los diálogos. */
    readonly name: string;

    /** Ruta base de la carpeta de sprites. */
    readonly basePath: string;

    /** Prefijo de archivos de voz, ej: 'VAL_' → 'VAL_001.mp3'. */
    readonly voicePrefix: string;

    /** Poses disponibles para este personaje. */
    readonly #poses: PoseDefinition[];

    constructor(characterData: CharacterData) {
        this.id          = characterData.id;
        this.name        = characterData.name;
        this.basePath    = characterData.basePath;
        this.voicePrefix = characterData.voicePrefix;

        // Normalizar a 8 slots — estructura fija del panel de personajes
        this.#poses = Array.from({ length: POSE_SLOT_COUNT }, (_, index) => ({
            alias: characterData.poses?.[index]?.alias ?? null,
            file:  characterData.poses?.[index]?.file  ?? null,
        }));
    }

    // ── API pública ────────────────────────────────────────────────────────

    /**
     * Devuelve la ruta del sprite para el alias de pose dado.
     * La ruta no incluye extensión — el Renderer prueba webp → png → jpg.
     *
     * @param poseAlias - ej: 'neutral', 'triste', 'sorpresa'
     * @returns ej: '/assets/sprites/v/v_idle'
     * @throws Si el alias no existe para este personaje
     */
    getSprite(poseAlias: string): string {
        const matchingPose = this.#poses.find(pose => pose.alias === poseAlias);

        if (!matchingPose?.file) {
            throw new Error(`[Character] Pose "${poseAlias}" no definida para "${this.id}".`);
        }

        return `${this.basePath}${matchingPose.file}`;
    }
}
