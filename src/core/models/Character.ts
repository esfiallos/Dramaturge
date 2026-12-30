// src/core/models/Character.ts

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface PoseDefinition {
    /** Nombre usado en el script .dan (ej: 'neutral', 'triste') */
    alias: string | null;
    /** Nombre del archivo relativo a basePath (sin extensión) */
    file: string | null;
}

/** Dato de la ficha de un personaje. */
export interface CharacterFact {
    /** Nombre en el guion: `reveal valeria.secreto`. */
    id: string;
    label: string;
    text: string;
    /** No se lee hasta que el guion lo descubre. */
    secret?: boolean;
}

/** Personaje tal como está en `public/characters.json`. */
export interface CharacterData {
    id: string;
    name: string;
    /** Ruta base de sprites, ej: '/assets/sprites/v/' */
    basePath: string;
    /** Prefijo de archivos de voz, ej: 'VAL_' */
    voicePrefix: string;
    poses: Array<Partial<PoseDefinition> | null>;
    /** Lo que acompaña a su nombre al presentarlo: «Chef genio». */
    role?: string;
    /** Descripción de su ficha. */
    about?: string;
    facts?: CharacterFact[];
}

// ─── Character ────────────────────────────────────────────────────────────────

/**
 * Modelo de un personaje cargado en memoria.
 *
 * Encapsula la resolución de sprites por alias de pose.
 * Se instancia desde `CharacterData` y nunca se serializa de vuelta.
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

    /** Prefijo de archivos de voz, ej: 'VAL_' → 'VAL_001'. */
    readonly voicePrefix: string;

    readonly role: string;
    readonly facts: readonly CharacterFact[];

    /** Poses disponibles para este personaje. */
    readonly #poses: PoseDefinition[];

    constructor(characterData: CharacterData) {
        this.id          = characterData.id;
        this.name        = characterData.name;
        this.basePath    = characterData.basePath;
        this.voicePrefix = characterData.voicePrefix;
        this.role        = characterData.role ?? '';
        this.facts       = characterData.facts ?? [];

        this.#poses = (characterData.poses ?? []).map((pose) => ({ alias: pose?.alias ?? null, file: pose?.file ?? null }));
    }

    // ── API pública ────────────────────────────────────────────────────────

    /** El sprite de esa pose o, si no existe, el de la primera. Null si no tiene ninguno. */
    findSprite(poseAlias?: string): string | null {
        const { file } = this.#poses.find((pose) => pose.file && pose.alias === poseAlias) ?? this.#poses.find((pose) => pose.file) ?? {};
        return file ? `${this.basePath}${file}` : null;
    }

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
