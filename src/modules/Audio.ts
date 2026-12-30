// src/modules/Audio.ts — música, sonidos y voces. Nadie más sabe que debajo está Howler.
//
// Música: una pista, en bucle. Sonidos: todos los que hagan falta a la vez, sueltos o en bucle. Voz: una.
// Los fundidos son propios (`Ramp`): el de Howler, si se interrumpe, salta de golpe al volumen final.

import { Howl, Howler } from 'howler';
import { AUDIO_FADE, baseName, NORMAL_VOLUME } from '../core/audio.ts';
import { createFormatResolver } from './imageFormats.ts';

export type AudioChannel = 'bgm' | 'se' | 'voice';

const FOLDER = `${import.meta.env.BASE_URL}assets/audio/`;
/** De cada archivo existe uno solo: se prueban hasta dar con él. WebM es lo que graba el editor. */
const FORMATS = ['mp3', 'ogg', 'webm', 'm4a', 'wav'];

/** Lo que el texto espera a su voz. Si tarda más, empieza sin ella. */
const VOICE_START_LIMIT_MS = 600;
/** Más sonidos sueltos a la vez que estos serían ruido: calla el más antiguo. */
const MAX_EFFECTS = 8;

/** Cuánto queda de la música mientras alguien habla, y de música y bucles en la pausa. */
const DUCK = { voice: 0.35, pause: 0.2 } as const;

const DUCK_MS = { voice: 220, pause: 300, resume: 400 } as const;

const TICK_MS = 25;

/** Un valor que va de uno a otro en un tiempo. Interrumpirlo sigue desde donde esté. */
class Ramp {
    #from: number;
    #to: number;
    #start = 0;
    #ms = 0;

    constructor(value: number) {
        this.#from = this.#to = value;
    }

    go(to: number, ms: number): void {
        this.#from = this.value;
        this.#to = to;
        this.#start = Date.now();
        this.#ms = ms;
    }

    get moving(): boolean {
        return Date.now() < this.#start + this.#ms;
    }

    /** Milisegundos que faltan. */
    get left(): number {
        return Math.max(0, this.#start + this.#ms - Date.now());
    }

    get value(): number {
        return this.moving ? this.#from + (this.#to - this.#from) * ((Date.now() - this.#start) / this.#ms) : this.#to;
    }
}

/** Una pista o un sonido en marcha. */
interface Sound {
    name: string;
    channel: 'bgm' | 'se';
    loop: boolean;
    howl: Howl;
    /** Volumen que pide el guion. */
    level: Ramp;
    /** Entrada y salida, de 0 a 1. */
    fade: Ramp;
    /** Se está yendo: al llegar a cero se descarga. */
    leaving: boolean;
    /** Último volumen puesto. */
    heard: number;
}

export class AudioManager {
    /** Todo lo que suena, también lo que se está yendo. La voz va aparte. */
    readonly #sounds = new Set<Sound>();
    readonly #volumes: Record<AudioChannel, number> = { ...NORMAL_VOLUME, voice: 1 };
    /** Lo que se atenúa por la voz o la pausa. */
    readonly #musicDuck = new Ramp(1);
    readonly #loopDuck = new Ramp(1);
    #paused = false;
    #timer: ReturnType<typeof setInterval> | undefined;
    /** Formato en que existe cada archivo ya encontrado. */
    readonly #formats = new Map<string, number>();

    #voice: Howl | null = null;
    /** Termina la espera de quien aguarda el final de la voz. */
    #endVoice: () => void = () => {};
    /** Cambia con cada voz: una que termina de cargar tarde ya no suena. */
    #voiceRun = 0;
    /** La voz del próximo diálogo. */
    #preloadedVoice: { name: string; howl: Promise<Howl | null> } | null = null;
    readonly #loadVoice = createFormatResolver((url) => new Promise<Howl>((resolve, reject) => {
        const howl: Howl = new Howl({ src: [url], onload: () => resolve(howl), onloaderror: (_id, error) => reject(error) });
    }), FORMATS);

    /** Llamar tras un clic: antes, el navegador no deja sonar nada. */
    unlock(): void {
        void Howler.ctx?.resume();
    }

    // ── Música ─────────────────────────────────────────────────────────────

    /**
     * Pone una pista en bucle. La anterior se va mientras entra esta; si es la misma, solo cambia su volumen.
     *
     * @param fadeMs lo que dura el cambio. Sin él, la nueva entra de golpe.
     */
    playBGM(name: string, volume: number = NORMAL_VOLUME.bgm, fadeMs?: number): void {
        name = baseName(name);
        const current = this.#find('bgm', name);
        if (current) return this.#setLevel(current, volume, fadeMs);
        this.stopBGM(fadeMs ?? AUDIO_FADE.change);
        this.#start(name, 'bgm', true, volume, fadeMs);
    }

    stopBGM(fadeMs: number = AUDIO_FADE.stopMusic): void {
        this.#stop(({ channel }) => channel === 'bgm', fadeMs);
    }

    // ── Sonidos ────────────────────────────────────────────────────────────

    /** Un sonido, una vez. No corta a los demás. */
    playSE(name: string, volume: number = NORMAL_VOLUME.se, fadeMs?: number): void {
        const loose = [...this.#sounds].filter(({ channel, loop, leaving }) => channel === 'se' && !loop && !leaving);
        if (loose.length >= MAX_EFFECTS) this.#remove(loose[0]);
        this.#start(baseName(name), 'se', false, volume, fadeMs);
    }

    /** Un sonido que se repite hasta que se pare. Si ya sonaba, solo cambia su volumen. */
    playLoop(name: string, volume: number = NORMAL_VOLUME.se, fadeMs?: number): void {
        name = baseName(name);
        const current = this.#find('se', name);
        if (current) this.#setLevel(current, volume, fadeMs);
        else this.#start(name, 'se', true, volume, fadeMs);
    }

    /** Para un sonido o, sin nombre, todos. */
    stopSE(name?: string, fadeMs: number = AUDIO_FADE.stopSound): void {
        this.#stop((sound) => sound.channel === 'se' && (name === undefined || sound.name === baseName(name)), fadeMs);
    }

    /** Silencio al salir de la partida. La pausa, si la había, termina. */
    stopAll(fadeMs: number): void {
        this.pauseUnduck();
        this.#stop(() => true, fadeMs);
    }

    // ── Voz ────────────────────────────────────────────────────────────────

    /**
     * Reproduce la voz de un bloque de texto; interrumpe la anterior.
     * Se resuelve cuando empieza a sonar, para que el texto salga a la vez.
     *
     * @param name sin extensión: `VAL_001`
     * @returns `ended`: terminó, se cortó o no existe.
     */
    async playVoice(name: string): Promise<{ ended: Promise<void> }> {
        this.stopVoice();
        const run = this.#voiceRun;
        const ended = new Promise<void>((resolve) => { this.#endVoice = resolve; });

        const loading = this.#preloadedVoice?.name === name ? this.#preloadedVoice.howl : this.#loadVoice(`${FOLDER}voice/${name}`);
        this.#preloadedVoice = null;
        const started = loading.then((howl) => {
            if (run !== this.#voiceRun) return howl?.unload();
            if (!howl) {
                console.warn(`[Audio] Voz no encontrada: "${name}"`);
                return this.#endVoice();
            }
            this.#voice = howl;
            howl.volume(this.#volumes.voice);
            howl.on('play', () => this.#duck(DUCK_MS.voice));
            howl.on('end', () => this.stopVoice());
            howl.on('playerror', () => this.stopVoice());
            howl.play();
        });
        await Promise.race([started, new Promise((resolve) => setTimeout(resolve, VOICE_START_LIMIT_MS))]);
        return { ended };
    }

    /** Corta la voz: su bloque terminó. */
    stopVoice(): void {
        this.#voiceRun++;
        const howl = this.#voice;
        this.#voice = null;
        if (howl) {
            howl.off();
            howl.stop();
            howl.unload();
            this.#duck(DUCK_MS.resume);
        }
        this.#endVoice();
    }

    /** Descarga la voz del próximo diálogo para que empiece con su texto. */
    preloadVoice(name: string): void {
        if (this.#preloadedVoice?.name === name) return;
        void this.#preloadedVoice?.howl.then((howl) => howl?.unload());
        this.#preloadedVoice = { name, howl: this.#loadVoice(`${FOLDER}voice/${name}`) };
    }

    // ── Ajustes y pausa ────────────────────────────────────────────────────

    /** Lo que elige el jugador, de 0 a 1. Se suma a lo que pide el guion, no lo sustituye: a cero, no suena nada. */
    setVolume(channel: AudioChannel, volume: number): void {
        this.#volumes[channel] = Math.max(0, Math.min(1, volume));
        if (channel === 'voice') this.#voice?.volume(this.#volumes.voice);
        else this.#mix();
    }

    /** Baja la música y los bucles mientras dura la pausa. */
    pauseDuck(): void {
        this.#paused = true;
        this.#duck(DUCK_MS.pause);
    }

    pauseUnduck(): void {
        this.#paused = false;
        this.#duck(DUCK_MS.resume);
    }

    // ── Por dentro ─────────────────────────────────────────────────────────

    /** Lo que se repite y sigue en marcha con ese nombre. */
    #find(channel: Sound['channel'], name: string): Sound | undefined {
        return [...this.#sounds].find((sound) => sound.channel === channel && sound.name === name && sound.loop && !sound.leaving);
    }

    #start(name: string, channel: Sound['channel'], loop: boolean, volume: number, fadeMs = 0): void {
        const sound: Omit<Sound, 'howl'> = {
            name, channel, loop, level: new Ramp(volume), fade: new Ramp(fadeMs > 0 ? 0 : 1), leaving: false, heard: -1,
        };
        this.#open(sound as Sound, fadeMs);
    }

    /** Prueba el archivo en cada formato. El fundido cuenta desde que suena, no desde que se pide. */
    #open(sound: Sound, fadeMs: number, format?: number): void {
        const path = `${FOLDER}${sound.channel}/${sound.name}`;
        const index = format ?? this.#formats.get(path) ?? 0;
        const howl: Howl = new Howl({
            src: [`${path}.${FORMATS[index]}`],
            volume: sound.heard = this.#volumeOf(sound),
            loop: sound.loop,
            // La música, en streaming: suena mientras se descarga. Con Web Audio se decodificaría entera antes
            // (~2 s y ~65 MB en una pista de 3 min). Los sonidos son cortos y piden poca espera.
            ...(sound.channel === 'bgm' && { html5: true }),
            onload: () => { this.#formats.set(path, index); },
            onloaderror: (_id, error) => {
                howl.unload();
                if (!this.#sounds.has(sound)) return;
                if (index + 1 < FORMATS.length && !this.#formats.has(path)) return this.#open(sound, fadeMs, index + 1);
                this.#sounds.delete(sound);
                console.warn(`[Audio] ${sound.channel === 'bgm' ? 'Música no encontrada' : 'Sonido no encontrado'}: "${sound.name}"`, error);
            },
            // El navegador no deja sonar nada hasta el primer clic: la música de la portada empieza con él.
            onplayerror: () => { howl.once('unlock', () => howl.play()); },
        });
        sound.howl = howl;
        this.#sounds.add(sound);
        if (fadeMs > 0) howl.once('play', () => {
            if (sound.leaving) return;
            sound.fade.go(1, fadeMs);
            this.#run();
        });
        if (!sound.loop) howl.on('end', () => this.#remove(sound));
        howl.play();
    }

    #setLevel(sound: Sound, volume: number, fadeMs = 0): void {
        sound.level.go(volume, fadeMs);
        this.#run();
    }

    #stop(which: (sound: Sound) => boolean, fadeMs: number): void {
        for (const sound of [...this.#sounds]) {
            if (!which(sound)) continue;
            // Aún cargando o a la espera del primer clic: si no se quita, sonaría después.
            if (fadeMs <= 0 || !sound.howl.playing()) {
                this.#remove(sound);
            } else if (!sound.leaving || fadeMs < sound.fade.left) {
                sound.leaving = true;
                sound.fade.go(0, fadeMs);
            }
        }
        this.#run();
    }

    #remove(sound: Sound): void {
        if (!this.#sounds.delete(sound)) return;
        sound.howl.off();
        sound.howl.stop();
        sound.howl.unload();
    }

    /** Ajusta la atenuación a lo que pasa ahora: pausa, voz o nada. */
    #duck(ms: number): void {
        this.#musicDuck.go(this.#paused ? DUCK.pause : this.#voice ? DUCK.voice : 1, ms);
        this.#loopDuck.go(this.#paused ? DUCK.pause : 1, ms);
        this.#run();
    }

    #volumeOf({ channel, loop, level, fade }: Sound): number {
        const wanted = Math.min(1, level.value * this.#volumes[channel] / NORMAL_VOLUME[channel]);
        const duck = channel === 'bgm' ? this.#musicDuck.value : loop ? this.#loopDuck.value : 1;
        return wanted * fade.value * duck;
    }

    /** Mezcla ahora y, mientras algo cambie, cada poco. */
    #run(): void {
        this.#mix();
        this.#timer ??= setInterval(() => {
            const moving = this.#musicDuck.moving || this.#loopDuck.moving
                || [...this.#sounds].some(({ level, fade }) => level.moving || fade.moving);
            this.#mix();
            if (moving) return;
            clearInterval(this.#timer);
            this.#timer = undefined;
        }, TICK_MS);
    }

    #mix(): void {
        for (const sound of [...this.#sounds]) {
            if (sound.leaving && !sound.fade.moving) {
                this.#remove(sound);
                continue;
            }
            const volume = this.#volumeOf(sound);
            if (volume === sound.heard) continue;
            sound.heard = volume;
            sound.howl.volume(volume);
        }
    }
}
