// src/modules/Renderer.ts
//
// Todo lo que se ve en la escena. Reúne el escenario de Pixi (`stage/Stage.ts`),
// el cuadro de texto (`Typewriter.ts`) y los fundidos del DOM.
//
// ANIMACIONES: las reproduce siempre `Director`, también las del DOM. Nada de
// transiciones CSS, `element.animate()` ni `setTimeout` en la escena: un clic no
// podría completarlas, ni salir de la escena detenerlas.
//
// PROMESAS: los métodos que animan se resuelven cuando la animación EMPIEZA
// (las imágenes ya están cargadas) y devuelven `{ finished }`. Quien quiera
// esperar al final espera `finished`; quien no (`nowait`), sigue.

import { t } from '../core/i18n.ts';
import { Application, Assets, type Texture } from 'pixi.js';
import { isScreenEffect } from '../core/parser/transitions.ts';
import type { ShownLine } from '../core/EngineHooks.ts';
import type { FilterLayer, FrameStyle, Mood, SplatKind, Transition, TransitionEffect, Weather } from '../core/parser/Instruction.ts';
import { parseDuration } from '../core/duration.ts';
import { positionToX } from '../core/stagePosition.ts';
import { createFormatResolver } from './imageFormats.ts';
import { richText } from './richText.ts';
import type { Motion } from './stage/ambient.ts';
import type { CameraState } from './stage/camera.ts';
import { Card, cardMs, noticeOpacity, type CardContent } from './stage/cards.ts';
import { CENTER, Curtain, isPicture, type Point } from './stage/curtain.ts';
import { Director } from './stage/Director.ts';
import { SceneFrame } from './stage/frames.ts';
import type { Look } from './stage/looks.ts';
import { MoodLayer } from './stage/moods.ts';
import { NARRATION_SHADE, TIMING, type Ease } from './stage/presets.ts';
import { Splat } from './stage/splats.ts';
import { Stage, type Entrance, type Placement } from './stage/Stage.ts';
import { Clip } from './stage/video.ts';
import { WeatherLayer } from './stage/weather.ts';
import { TEXT_SPEEDS, Typewriter, type TextSpeed } from './Typewriter.ts';

/** Una animación en marcha. */
export interface Playing {
    finished: Promise<unknown>;
}

export interface SpriteOptions extends Entrance {
    scale?: number;
    flip?: boolean;
}

/** Lo que cambia la imagen de toda la pantalla. Sin `load`, se quita la que haya. */
interface ScreenChange {
    load: (() => Promise<Texture | null>) | null;
    put: (texture: Texture | null, ms: number) => Promise<void>;
}

/** Tras completar un texto con un clic, ignora los siguientes durante este tiempo. */
const SKIP_LOCK_MS = 180;
/** Ancho de la miniatura de una partida, en píxeles. */
const THUMBNAIL_WIDTH = 320;

const STILL: Playing = Object.freeze({ finished: Promise.resolve() });

/**
 * Carga una textura sin extensión probando formatos una sola vez por sesión
 * (DRM-132). PixiJS cachea las texturas; el resolver recuerda qué formato existe.
 */
const loadTexture = createFormatResolver((url: string) => Assets.load<Texture>(url));

const isFade = (effect: TransitionEffect) => effect === 'black' || effect === 'white';

/** Capa del DOM cuya opacidad anima el director. */
/** Cómo se lee: en el cuadro de abajo, en el centro o a página completa, en papel o directo sobre la escena. */
type BoxShape = 'dialogue' | 'narration' | 'page' | 'screen';

class Veil {
    opacity = 0;
    constructor(readonly element: HTMLElement) {}
    readonly apply = () => { this.element.style.opacity = String(this.opacity); };

    set(opacity: number): void {
        this.opacity = opacity;
        this.apply();
    }
}

export class Renderer {
    readonly app = new Application();

    readonly #viewport   = document.getElementById('viewport')!;
    readonly #nameEl     = document.getElementById('char-name')!;
    readonly #textEl     = document.getElementById('char-text')!;
    readonly #typewriter = new Typewriter(this.#textEl);
    /** Texto a página completa, y el rótulo de «se está releyendo». */
    readonly #page       = document.createElement('div');
    readonly #past       = document.createElement('span');
    readonly #textBox    = new Veil(document.getElementById('text-box')!);
    readonly #cover      = new Curtain(document.getElementById('scene-transition')!);
    readonly #flash      = new Veil(document.createElement('div'));
    readonly #vignette   = new Veil(document.createElement('div'));
    readonly #notices    = document.createElement('div');
    readonly #indicator  = document.createElement('span');

    /** El vídeo que se está viendo. */
    #clip: Clip | null = null;
    /** Comandos propios en marcha. */
    readonly #customs = new Set<AbortController>();
    #frame: SceneFrame | null = null;
    /** Marcos y tarjetas en pantalla, también los que están saliendo. */
    readonly #overlays = new Set<HTMLElement>();

    #director!: Director;
    #stage!: Stage;
    #mood!: MoodLayer;
    #weather!: WeatherLayer;

    /** Cambia al limpiar la escena: lo que estaba cargando ya no debe aparecer. */
    #epoch = 0;
    #instantText = false;
    #skipLockedUntil = 0;

    async init(): Promise<void> {
        await this.app.init({
            resizeTo:    this.#viewport,
            background:  0x000000,
            antialias:   true,
            autoDensity: true,
            resolution:  window.devicePixelRatio || 1,
        });
        this.app.canvas.style.cssText = 'position:absolute;inset:0;z-index:5;';
        this.#viewport.insertBefore(this.app.canvas, this.#viewport.querySelector('#click-zone'));

        this.#director = new Director(this.app.ticker);
        this.#stage    = new Stage(this.app, this.#director);
        this.#mood     = new MoodLayer(this.app.canvas, this.#stage, this.#director);
        this.#weather  = new WeatherLayer(this.#director);

        this.#indicator.id = 'advance-indicator';
        this.#indicator.textContent = '▼';
        this.#page.id = 'text-page';
        this.#past.id = 'text-past';
        this.#past.textContent = t('Releyendo');
        this.#past.hidden = true;
        this.#textBox.element.append(this.#page, this.#past, this.#indicator);
        this.#vignette.element.id = 'fx-vignette-overlay';
        this.#flash.element.id    = 'fx-flash-overlay';
        this.#notices.id = 'scene-notices';
        this.#viewport.append(this.#weather.element, this.#mood.element, this.#vignette.element, this.#flash.element, this.#notices);
        for (const veil of [this.#textBox, this.#cover, this.#flash, this.#vignette]) veil.apply();
    }

    // ── Control ────────────────────────────────────────────────────────────

    /** Lleva a su final todas las animaciones en marcha (clic del jugador). */
    finishAnimations(): void {
        this.#clip?.press();
        this.#cutCustoms();
        this.#director.finishAll();
    }

    /** Pausa del guion. */
    pause(ms: number): Promise<void> {
        return this.#director.wait(ms);
    }

    /**
     * Vacía la escena y detiene sus animaciones.
     * @param keepCover conserva el fundido: se está cambiando de escena tras él
     */
    clearScene({ keepCover = false } = {}): void {
        this.#epoch++;
        this.#director.cancelAll();
        this.#cutCustoms();
        this.#clip?.remove();
        this.#clip = null;
        this.#stage.clear();
        this.#mood.clear();
        this.#weather.clear();
        this.#typewriter.drag = 1;
        this.#clearText();
        this.#past.hidden = true;
        this.#instantText = false;
        this.#setIndicator(false);
        for (const veil of [this.#textBox, this.#flash, this.#vignette]) veil.set(0);
        for (const element of this.#overlays) element.remove();
        this.#overlays.clear();
        this.#notices.replaceChildren();
        this.#frame = null;
        if (!keepCover) this.#cover.drop();
    }

    // ── Fondo y personajes ─────────────────────────────────────────────────

    /** @param target nombre sin extensión en `assets/bg/` */
    changeBackground(target: string, effect?: string, time?: string | number, details?: Omit<Transition, 'effect' | 'time'>): Promise<Playing> {
        return this.#change({
            load: () => this.#load(`${import.meta.env.BASE_URL}assets/bg/${target}`, 'Fondo'),
            put: (texture, ms) => this.#stage.setBackground(texture!, ms),
        }, effect, time, details);
    }

    /** Una ilustración a pantalla completa, delante de los personajes. Admite lo mismo que un cambio de fondo. */
    showPicture(path: string, effect?: string, time?: string | number, details?: Omit<Transition, 'effect' | 'time'>): Promise<Playing> {
        return this.#change({
            load: () => this.#load(path, 'Ilustración'),
            put: (texture, ms) => this.#stage.setPicture(texture, ms),
        }, effect, time, details);
    }

    hidePicture(effect?: string, time?: string | number, details?: Omit<Transition, 'effect' | 'time'>): Promise<Playing> {
        return this.#change({ load: null, put: (_texture, ms) => this.#stage.setPicture(null, ms) }, effect, time, details);
    }

    /** Cambia lo que llena la pantalla con cualquiera de las transiciones. */
    async #change(image: ScreenChange, effect = 'fade', time?: string | number, { side, at }: Omit<Transition, 'effect' | 'time'> = {}): Promise<Playing> {
        if (isScreenEffect(effect)) return this.#passTo(image, { effect, side, at }, time);
        const turns = effect === 'page';
        const ms = turns || effect === 'fade' || effect === 'dissolve'
            ? parseDuration(time, (turns ? TIMING.page : TIMING.background) * this.#stage.drag) : 0;
        // Antes de cargar: así la página se lleva también a quien salga a la vez.
        const page = turns && ms > 0 && this.#cover.closed === 0 ? this.#stage.holdPage() : null;
        const texture = image.load && await image.load();
        if (image.load && !texture) {
            page?.drop();
            return STILL;
        }
        if (page) {
            await image.put(texture, 0);
            return { finished: page.turn(ms) };
        }

        // Con la pantalla cubierta, la imagen se coloca y es el telón quien la descubre.
        if (this.#cover.closed > 0) {
            await image.put(texture, 0);
            return { finished: this.#reveal(time === 0 ? 0 : this.#isFade ? ms : undefined) };
        }
        return { finished: image.put(texture, ms) };
    }

    /** Cambia la imagen tras un telón de cine. Quien esté en escena sigue en ella. */
    async #passTo(image: ScreenChange, look: Transition, time?: string | number): Promise<Playing> {
        const texture = image.load && await image.load();
        if (image.load && !texture) return STILL;
        if (time === 0 || this.#cover.closed > 0) {
            await image.put(texture, 0);
            return { finished: this.#reveal(time === 0 ? 0 : undefined) };
        }
        const epoch = this.#epoch;
        const pass = async () => {
            await this.coverScreen({ ...look, time: time === undefined ? undefined : String(time) });
            if (epoch !== this.#epoch) return;
            await image.put(texture, 0);
            await this.#reveal();
        };
        return { finished: pass() };
    }

    /** Movimiento continuo del fondo; null lo detiene. No hay final que esperar. */
    setBackgroundMotion(motion: Motion | null, instant = false): void {
        this.#stage.setMotion(motion, instant);
    }

    async renderSprite(actor: string, path: string, position: string, options: SpriteOptions = {}): Promise<Playing> {
        const texture = await this.#load(path, 'Sprite');
        if (!texture) return STILL;
        await this.#reveal(options.ms === 0 ? 0 : undefined);
        const { scale = 1, flip = false, ...entrance } = options;
        return { finished: this.#stage.show(actor, texture, path, { x: positionToX(position), scale, flip }, entrance) };
    }

    async hideSprite(actor: string, entrance: Entrance = {}): Promise<Playing> {
        return { finished: this.#stage.hide(actor, entrance) };
    }

    async moveSprite(actor: string, goal: Partial<Placement>, ms?: number, ease?: Ease): Promise<Playing> {
        return { finished: this.#stage.move(actor, goal, ms, ease) };
    }

    reorderSprite(actor: string, order: 'front' | 'back'): void {
        this.#stage.reorder(actor, order);
    }

    /** Altura de la cara desde el suelo, a tamaño 1; null si no está en escena. */
    faceHeight(actor: string): number | null {
        return this.#stage.faceHeight(actor);
    }

    /** Cambio de pose de un personaje en escena. */
    async updateSprite(actor: string, path: string, ms?: number): Promise<Playing> {
        if (!this.#stage.has(actor)) return STILL;
        const texture = await this.#load(path, 'Pose');
        return texture ? { finished: this.#stage.setPose(actor, texture, path, ms) } : STILL;
    }

    /** null si no existe o si la escena cambió mientras cargaba. */
    async #load(path: string, what: string): Promise<Texture | null> {
        const epoch   = this.#epoch;
        const texture = await loadTexture(path);
        if (!texture) console.warn(`[Renderer] ${what} no encontrado: ${path}`);
        return epoch === this.#epoch ? texture : null;
    }

    // ── Cámara y efectos ───────────────────────────────────────────────────

    async moveCamera(goal: Partial<CameraState>, ms: number = TIMING.camera * this.#stage.drag, ease: Ease = 'ease-in-out'): Promise<Playing> {
        return { finished: this.#stage.moveCamera(goal, ms, ease) };
    }

    async fxShake(ms: number, intensity = 0.5): Promise<Playing> {
        return { finished: this.#stage.shake(ms, intensity) };
    }

    async fxFlash(color: 'white' | 'black', ms: number): Promise<Playing> {
        this.#flash.element.style.background = color === 'white' ? '#fff' : '#000';
        // Golpe rápido y vuelta lenta.
        const flash = async () => {
            await this.#fade(this.#flash, 1, ms * 0.25, 'ease-out');
            await this.#fade(this.#flash, 0, ms * 0.75, 'ease-in-out');
        };
        return { finished: flash() };
    }

    async fxVignette(active: boolean, ms: number = TIMING.vignette): Promise<Playing> {
        return { finished: this.#fade(this.#vignette, active ? 1 : 0, ms, 'ease-in-out') };
    }

    /** Mancha la pantalla `ms` milisegundos sin detener la historia; un clic no la borra. 0 no la muestra. */
    async fxSplat(kind: SplatKind, amount = 0.5, ms: number = TIMING.splat): Promise<Playing> {
        if (ms === 0) return STILL;
        const splat = new Splat(kind, amount, ms);
        this.#mount(splat.element);
        const stop = this.#director.loop((seconds) => {
            if (splat.step(seconds)) return;
            stop();
            this.#unmount(splat.element);
        });
        return STILL;
    }

    /** Emoción que tiñe la escena hasta cambiarla; null vuelve a la calma. */
    async setMood(mood: Mood | null, ms?: number): Promise<Playing> {
        this.#mood.set(mood, ms);
        this.#typewriter.drag = this.#stage.drag;
        return STILL;
    }

    /** El tiempo que hace delante de la escena; null despeja. */
    async setWeather(weather: { kind: Weather; intensity: number } | null, ms?: number): Promise<Playing> {
        this.#weather.set(weather?.kind ?? null, weather?.intensity, ms);
        return STILL;
    }

    /** Cómo se ve el fondo, los personajes o toda la escena; null lo deja tal cual. */
    async setFilter(layer: FilterLayer, look: Look | null, ms: number = TIMING.filter): Promise<Playing> {
        return { finished: this.#stage.setLook(layer, look, ms) };
    }

    // ── Vídeo ──────────────────────────────────────────────────────────────

    /**
     * Un vídeo por encima de la escena. Al acabar, la pantalla se queda en negro
     * y la descubre lo siguiente que se muestre, como en un cambio de escena.
     * @param path sin extensión
     */
    async playVideo(path: string, volume: number): Promise<Playing> {
        this.#clip?.remove();
        const epoch = this.#epoch;
        const clip  = new Clip(path, volume);
        const veil  = new Veil(clip.element);
        this.#clip = clip;
        this.#viewport.append(clip.element);
        const stop = this.#director.loop((seconds) => clip.follow(seconds));
        const play = async () => {
            void clip.play();
            await Promise.all([this.#fade(veil, 1, TIMING.video, 'ease-in-out'), clip.ended]);
            stop();
            if (epoch !== this.#epoch) return;
            const cover = this.#cover;
            if (cover.closed === 0 && !clip.hasFailed) {
                cover.dress({ effect: 'black' });
                this.#coverMs = TIMING.sceneFade;
                cover.closed = 1;
                cover.apply();
            }
            await this.#fade(veil, 0, TIMING.video, 'ease-in-out');
            clip.remove();
            if (this.#clip === clip) this.#clip = null;
        };
        return { finished: play() };
    }

    /**
     * Da una capa sobre la escena a un comando propio y la quita cuando acaba o se corta.
     * Al cortarse no se espera a que termine: un comando descuidado no puede dejar la historia parada.
     * @param isCut empieza ya cortado: se está saltando texto
     */
    async runOnLayer(run: (layer: HTMLElement, signal: AbortSignal) => unknown, isCut = false): Promise<Playing> {
        const layer = document.createElement('div');
        layer.className = 'scene-custom';
        const control = new AbortController();
        const cut = new Promise((resolve) => { control.signal.addEventListener('abort', resolve); });
        this.#viewport.append(layer);
        this.#customs.add(control);
        if (isCut) control.abort();
        const work = (async () => run(layer, control.signal))()
            .catch((error) => console.error('[Comando propio]', error));
        const finished = Promise.race([work, cut]).then(() => {
            this.#customs.delete(control);
            layer.remove();
        });
        return { finished };
    }

    #cutCustoms(): void {
        for (const control of this.#customs) control.abort();
    }

    // ── Marcos, tarjetas y avisos ──────────────────────────────────────────

    /** Rodea la escena con un marco; el anterior se va a la vez. null lo quita. */
    async setFrame(style: FrameStyle | null, ms: number = TIMING.frame): Promise<Playing> {
        if ((this.#frame?.style ?? null) === style) return STILL;
        const leaving = this.#frame;
        this.#frame = style && new SceneFrame(style);
        if (this.#frame) this.#mount(this.#frame.element);
        return { finished: Promise.all([
            leaving && this.#show(leaving, 0, ms, 'ease-in').then(() => this.#unmount(leaving.element)),
            this.#frame && this.#show(this.#frame, 1, ms, 'ease-out'),
        ]) };
    }

    /** Tarjeta de presentación: entra, se deja leer y sale. `ms`: cuánto se ve; 0 no la muestra. */
    async showCard(content: CardContent, ms: number = cardMs(content)): Promise<Playing> {
        if (ms === 0) return STILL;
        const epoch = this.#epoch;
        await this.#reveal();
        if (epoch !== this.#epoch) return STILL;
        const card = new Card(content);
        this.#mount(card.element);
        const play = async () => {
            await this.#show(card, 1, TIMING.cardIn, 'ease-out');
            if (epoch === this.#epoch) await this.#director.wait(ms);
            if (epoch === this.#epoch) await this.#show(card, 0, TIMING.cardOut, 'ease-in');
            this.#unmount(card.element);
        };
        return { finished: play() };
    }

    /** Aviso breve que no detiene la historia. Va en un bucle para que un clic no lo borre. */
    showNotice(text: string): void {
        const element = document.createElement('p');
        element.className = 'scene-notice';
        element.setAttribute('role', 'status');
        element.textContent = text;
        element.style.opacity = '0';
        this.#notices.append(element);
        let ms = 0;
        const stop = this.#director.loop((seconds) => {
            ms += seconds * 1000;
            element.style.opacity = String(noticeOpacity(ms));
            if (ms < TIMING.notice) return;
            stop();
            element.remove();
        });
    }

    #mount(element: HTMLElement): void {
        this.#overlays.add(element);
        this.#viewport.append(element);
    }

    #unmount(element: HTMLElement): void {
        this.#overlays.delete(element);
        element.remove();
    }

    #show(piece: SceneFrame | Card, shown: number, ms: number, ease: Ease): Promise<void> {
        return this.#director.to(piece as { shown: number }, 'alpha', { shown }, ms, ease, piece.apply);
    }

    // ── Telón entre escenas ────────────────────────────────────────────────

    /** Cubre la pantalla. Se descubre sola con lo primero que muestre la escena nueva. */
    async coverScreen({ effect, side, at, time }: Transition): Promise<void> {
        const cover = this.#cover;
        this.#coverMs = parseDuration(time, isFade(effect) ? TIMING.sceneFade : TIMING[effect] * this.#stage.drag);
        if (cover.closed > 0) return; // sigue el que ya estaba echado
        if (!isFade(effect)) {
            const epoch = this.#epoch;
            await this.hideTextBox(); // no se cuela en la imagen ni en el círculo
            if (epoch !== this.#epoch) return;
        }
        if (isPicture(effect)) {
            const layers = [this.#weather.copy(), ...[this.#mood.element, this.#vignette.element, ...this.#overlays].map((element) => element.cloneNode(true) as HTMLElement)];
            cover.dress({ effect, side, at: this.#pointAt(at), picture: [this.#stage.snapshot(), ...layers] });
            cover.closed = 1;
            cover.apply();
            return;
        }
        cover.dress({ effect, at: this.#pointAt(at) });
        await this.#director.to(cover, 'alpha', { closed: 1 }, this.#coverMs, isFade(effect) ? 'ease-in-out' : 'linear', cover.apply);
    }

    /** Lo que dura descubrir la pantalla, según el telón que la tapa. */
    #coverMs: number = TIMING.sceneFade;

    get #isFade(): boolean {
        return isFade(this.#cover.effect);
    }

    /** Descubre la pantalla si está tapada, sin mostrar nada nuevo. */
    uncover(): Promise<void> {
        return this.#reveal();
    }

    async #reveal(ms: number = this.#coverMs): Promise<void> {
        const cover = this.#cover;
        if (cover.closed === 0) return;
        // Iris y líneas se abren desde el centro.
        if ((cover.effect === 'iris' || cover.effect === 'lines') && cover.closing) cover.dress({ effect: cover.effect });
        cover.closing = false;
        const ease = this.#isFade ? 'ease-in-out' : cover.effect === 'burn' ? 'ease-in' : 'linear';
        await this.#director.to(cover, 'alpha', { closed: 0 }, ms, ease, cover.apply);
        if (cover.closed === 0) cover.drop(); // suelta la imagen
    }

    /** Un personaje (su cara) o un sitio de la pantalla. */
    #pointAt(at: string | undefined): Point {
        if (at === undefined) return CENTER;
        return this.#stage.faceOnScreen(at) ?? { x: positionToX(at), y: 0.5 };
    }

    // ── Texto ──────────────────────────────────────────────────────────────

    setTextSpeed(speed: TextSpeed): void {
        this.#typewriter.charMs = TEXT_SPEEDS[speed];
    }

    /** El próximo texto aparece completo y sin fundidos (modo saltar). Se consume solo. */
    /** Tamaño del texto de la historia; 1 es el normal. Lo leen los estilos. */
    setTextScale(scale: number): void {
        document.documentElement.style.setProperty('--text-scale', String(scale));
        this.#fitPage();
    }

    /** La escena en pequeño, para las ranuras. Null si no se puede leer el lienzo. */
    thumbnail(): string | null {
        try {
            return this.#stage.snapshot(THUMBNAIL_WIDTH / this.app.screen.width).toDataURL('image/jpeg', 0.75);
        } catch (error) {
            console.warn('[Renderer] Sin miniatura:', error);
            return null;
        }
    }

    activateInstantMode(): void {
        this.#instantText = true;
    }

    get isSkipLocked(): boolean {
        return performance.now() < this.#skipLockedUntil;
    }

    /**
     * Muestra una línea. Se resuelve cuando empieza a escribirse; `onDone` avisa
     * al terminar. El cuadro solo se funde si estaba oculto o cambia de forma.
     *
     * @param name  nombre del personaje; null en la narración
     * @param actor su ID, para destacarlo entre los que están en escena
     */
    async typewriter(name: string | null, text: string, onDone: () => void, actor: string | null = null): Promise<void> {
        const instant = this.#instantText;
        await this.#openBox(name ? 'dialogue' : 'narration', actor, () => {
            this.#nameEl.textContent = name ?? '';
            this.#typewriter.into(this.#textEl);
            this.#type(text, instant, onDone);
        });
    }

    /**
     * Escribe la última línea de la página, con las demás ya escritas.
     * @param onOverflow la página se llenó: se empieza otra con las últimas `kept` líneas
     */
    async typeOnPage(lines: ShownLine[], onDone: () => void, actor: string | null, onOverflow: (kept: number) => void, overlay = false): Promise<void> {
        const instant = this.#instantText;
        await this.#openBox(overlay ? 'screen' : 'page', actor, () => {
            const body = this.#writePage(lines);
            body.replaceChildren();
            this.#typewriter.into(body);
            this.#type(lines.at(-1)!.text, instant, onDone);
            // El texto ya está colocado, aunque aún no se vea: se sabe si cabe.
            if (lines.length > 1 && this.#page.scrollHeight > this.#page.clientHeight + 1) {
                this.#page.replaceChildren(this.#page.lastElementChild!);
                onOverflow(1);
            }
        });
    }

    /**
     * Enseña una línea entera, sin animación y sin tocar la escena. Null retira el cuadro.
     * @param isPast es una línea antigua que se está releyendo
     */
    showLine(line: (ShownLine & { page?: ShownLine[]; overlay?: boolean }) | null, isPast: boolean): void {
        this.#past.hidden = !isPast;
        this.#setIndicator(!isPast && line !== null);
        this.#director.release(this.#textBox);
        this.#textBox.set(line ? 1 : 0);
        this.#clearText();
        if (!line) return;
        this.#shape(line.page ? (line.overlay ? 'screen' : 'page') : line.speaker ? 'dialogue' : 'narration');
        if (line.page) {
            this.#writePage(line.page);
            this.#fitPage();
            return;
        }
        this.#nameEl.textContent = line.speaker ?? '';
        this.#textEl.replaceChildren(...richText(line.text, true));
    }

    /** Pinta la página y devuelve dónde va el texto de su última línea. */
    #writePage(lines: ShownLine[]): HTMLElement {
        this.#page.replaceChildren(...lines.map(({ speaker, text }) => {
            const line = document.createElement('p');
            line.className = speaker ? 'page__speech' : 'page__narration';
            if (speaker) {
                const name = document.createElement('strong');
                name.textContent = speaker;
                line.append(name, ' ');
            }
            const body = document.createElement('span');
            body.append(...richText(text, true));
            line.append(body);
            return line;
        }));
        return this.#page.lastElementChild!.lastElementChild as HTMLElement;
    }

    /** Una página escrita con otro tamaño de texto puede no caber: se quitan las líneas más antiguas. */
    #fitPage(): void {
        while (this.#page.childElementCount > 1 && this.#page.scrollHeight > this.#page.clientHeight + 1) {
            this.#page.firstElementChild!.remove();
        }
    }

    /** Prepara el cuadro con la forma que toca y llama a `write` cuando está listo. */
    async #openBox(shape: BoxShape, actor: string | null, write: () => void): Promise<void> {
        const epoch   = this.#epoch;
        const instant = this.#instantText;
        this.#instantText = false;
        this.#skipLockedUntil = 0;
        this.#setIndicator(false);
        const ms = instant ? 0 : TIMING.textBox;

        await this.#reveal(instant ? 0 : undefined);
        if (this.#currentShape !== shape) await this.#fade(this.#textBox, 0, ms, 'ease-in-out');
        if (epoch !== this.#epoch) return;

        // La página conserva lo escrito mientras se prepara; el cuadro se vacía.
        if (shape !== 'page' && shape !== 'screen') this.#clearText();
        this.#shape(shape);
        const shade = instant ? 0 : TIMING.shade;
        void this.#stage.shadeActors(shape === 'dialogue' || shape === 'screen' ? 1 : NARRATION_SHADE, shade);
        this.#stage.focus(actor, shade);
        await this.#fade(this.#textBox, 1, ms, 'ease-in-out');
        if (epoch === this.#epoch) write();
    }

    #type(text: string, instant: boolean, onDone: () => void): void {
        this.#typewriter.type(text, () => {
            this.#setIndicator(!instant);
            onDone();
        });
        if (instant) this.#typewriter.finish();
    }

    #clearText(): void {
        this.#typewriter.clear();
        this.#textEl.replaceChildren();
        this.#nameEl.textContent = '';
        this.#page.replaceChildren();
    }

    /** Completa el texto que se está escribiendo. */
    skipTypewriter(): void {
        if (!this.#typewriter.isTyping) return;
        this.#skipLockedUntil = performance.now() + SKIP_LOCK_MS;
        this.#typewriter.finish();
    }

    /** Retira el cuadro para que se vea la acción, y devuelve su brillo a los personajes. */
    async hideTextBox(ms: number = TIMING.textBox): Promise<void> {
        if (this.#textBox.opacity === 0) return;
        const epoch = this.#epoch;
        this.#stage.focus(null, ms);
        await Promise.all([
            this.#fade(this.#textBox, 0, ms, 'ease-in-out'),
            this.#stage.shadeActors(1, ms),
        ]);
        if (epoch === this.#epoch) this.#clearText();
    }

    /** Pequeño destello del cuadro: el clic se recibió. */
    flashTextBox(): void {
        const { classList } = this.#textBox.element;
        classList.remove('click-flash');
        void this.#textBox.element.offsetWidth; // reinicia la animación
        classList.add('click-flash');
    }

    /** Forma del cuadro (página central o diálogo) y brillo de los personajes. */
    applyNarrationMode(active: boolean, ms = 0): void {
        this.#shape(active ? 'narration' : 'dialogue');
        void this.#stage.shadeActors(active ? NARRATION_SHADE : 1, ms);
    }

    #currentShape: BoxShape = 'dialogue';

    #shape(shape: BoxShape): void {
        this.#currentShape = shape;
        const { classList } = this.#textBox.element;
        classList.toggle('narration-mode', shape === 'narration');
        classList.toggle('page-mode', shape === 'page' || shape === 'screen');
        classList.toggle('screen-mode', shape === 'screen');
    }

    #setIndicator(visible: boolean): void {
        this.#indicator.classList.toggle('visible', visible);
    }

    #fade(veil: Veil, opacity: number, ms: number, ease: Ease): Promise<void> {
        if (veil.opacity === opacity) {
            this.#director.release(veil); // por si iba hacia otro valor
            return Promise.resolve();
        }
        return this.#director.to(veil, 'alpha', { opacity }, ms, ease, veil.apply);
    }
}
