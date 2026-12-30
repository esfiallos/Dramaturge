// src/modules/stage/Stage.ts
//
// El escenario de Pixi:  cámara → fondo (lejos: se mueve menos) y personajes.
// Por delante de los personajes hay una capa para lo que cruza la escena.
// El cuadro de texto y los fundidos son DOM y quedan fuera, así la cámara
// nunca mueve la interfaz.
//
// Las posiciones se guardan en fracciones de la pantalla y se traducen a
// píxeles al pintar: cambiar el tamaño de la ventana no rompe un movimiento.

import { Container, type Filter, Rectangle, Sprite, type Application, type Texture } from 'pixi.js';
import { ambientView, farCamera, MOTION_FADE, MOTIONS, type Motion } from './ambient.ts';
import { CAMERA_HOME, cameraView, type CameraState } from './camera.ts';
import type { FilterLayer } from '../../core/parser/Instruction.ts';
import type { Director } from './Director.ts';
import { focusOf, nearestSide, offstageLook, ONSTAGE, paperFacing, paperLight, type OffstageLook, type Side } from './effects.ts';
import { headroom } from './headroom.ts';
import { LookFilter } from './lookFilter.ts';
import { lookGoal, type Look } from './looks.ts';
import { CALM, type Unrest } from './moods.ts';
import { pageTurn } from './paper.ts';
import { LISTENER_SHADE, SPEAKER_SIZE, TIMING, type Ease } from './presets.ts';
import { SplitFilter } from './splitFilter.ts';
import { orbs, sweep, type Veil } from './veils.ts';

/** Alto de un personaje de tamaño 1, como fracción de la pantalla. */
const ACTOR_HEIGHT = 0.82;

/** De la coronilla a los ojos, como fracción de la pantalla. */
const EYES_BELOW_TOP = 0.19;

/** El fondo sobresale esto por cada lado para que un temblor no enseñe el borde. */
const BACKGROUND_BLEED = 0.03;

/** Desplazamiento máximo de un temblor de intensidad 1, como fracción del alto. */
const SHAKE_REACH = 0.03;

/** Segundo de las interferencias en el que ninguna franja se desplaza (`lookFilter.ts`). */
const CALM_GLITCH = 1.05;

export interface Placement {
    x: number;
    scale: number;
    flip: boolean;
}

export interface Entrance {
    effect?: string;
    side?: Side;
    ms?: number;
}

/** Lo que se veía, sujeto delante de la escena nueva hasta pasar la página. */
export interface HeldPage {
    turn(ms: number): Promise<void>;
    drop(): void;
}

interface Actor extends OffstageLook {
    view: Container;
    /** Las poses, dentro de `view`. */
    body: Container;
    veil?: Veil;
    pose: Sprite;
    path: string;
    x: number;
    scale: number;
    /** 1 normal, -1 en espejo; pasa por 0 al girar. */
    flip: number;
    /** 1 habla, -1 escucha, 0 ni una cosa ni otra. */
    focus: number;
}

/** Gris como color de tinte: 1 = sin cambio, 0 = negro. */
function gray(brightness: number): number {
    const level = Math.round(Math.min(Math.max(brightness, 0), 1) * 255);
    return level * 0x010101;
}

export class Stage {
    readonly #app: Application;
    readonly #director: Director;
    readonly #world      = new Container();
    readonly #scenery    = new Container();
    readonly #background = new Container();
    readonly #actorLayer = new Container();
    /** La ilustración a pantalla completa: delante de todos, y la cámara no la mueve. */
    readonly #picture    = new Container();
    /** Quietos en la pantalla aunque se mueva la cámara: ahí se ponen los filtros de cada capa. */
    readonly #layers: Record<FilterLayer, Container>;
    readonly #looks: Record<FilterLayer, LookFilter> = { bg: new LookFilter(), chars: new LookFilter(), all: new LookFilter() };
    readonly #glitch     = { seconds: 0, stop: null as (() => void) | null };
    readonly #front      = new Container();
    readonly #veils      = new Set<Veil>();
    readonly #actors     = new Map<string, Actor>();
    readonly #camera: CameraState = { ...CAMERA_HOME };
    readonly #shake      = { x: 0, y: 0 };
    readonly #layer      = { shade: 1 };
    #speaker: string | null = null;
    readonly #split      = new SplitFilter();
    #unrest: Readonly<Unrest> = CALM;
    /** Cuánto se alargan las duraciones normales. */
    drag = 1;
    /** Movimiento del fondo: cuál se quiere, cuánto hay de cada uno y desde cuándo. */
    readonly #ambient    = { motion: null as Motion | null, drift: 0, sway: 0, seconds: 0, stop: null as (() => void) | null };

    constructor(app: Application, director: Director) {
        this.#app = app;
        this.#director = director;
        this.#scenery.addChild(this.#background);
        this.#world.addChild(this.#actorLayer, this.#front);
        this.#layers = { bg: new Container(), chars: new Container(), all: app.stage };
        this.#layers.bg.addChild(this.#scenery);
        this.#layers.chars.addChild(this.#world);
        app.stage.addChild(this.#layers.bg, this.#layers.chars, this.#picture);
        app.renderer.on('resize', () => this.#layout());
        this.#applyCamera();
    }

    // ── Fondo ──────────────────────────────────────────────────────────────

    /** Fundido cruzado hacia un fondo nuevo. */
    setBackground(texture: Texture, ms: number): Promise<void> {
        return this.#crossfade(this.#background, texture, ms);
    }

    /** Pone una ilustración delante de todo, o la cambia por otra. `null` la retira. */
    async setPicture(texture: Texture | null, ms: number): Promise<void> {
        if (texture) return this.#crossfade(this.#picture, texture, ms);
        const leaving = [...this.#picture.children];
        await Promise.all(leaving.map((sprite) => this.#director.to(sprite, 'alpha', { alpha: 0 }, ms, 'ease-in-out', () => {})));
        for (const sprite of leaving) this.#discard(sprite);
    }

    async #crossfade(layer: Container, texture: Texture, ms: number): Promise<void> {
        const next = new Sprite(texture);
        next.anchor.set(0.5);
        this.#coverScreen(next);
        next.alpha = 0;
        layer.addChild(next);

        await this.#director.to(next, 'alpha', { alpha: 1 }, ms, 'ease-in-out', () => {});

        // Los de debajo ya no se ven. Si entretanto se limpió la escena, no queda ninguno.
        const index = layer.children.indexOf(next);
        for (const old of layer.children.slice(0, Math.max(index, 0))) this.#discard(old);
    }

    // ── Filtros ────────────────────────────────────────────────────────────

    /** Cambia cómo se ve una capa; null la deja tal cual. El de `all` va encima de los otros. */
    setLook(layer: FilterLayer, look: Look | null, ms: number): Promise<void> {
        const filter = this.#looks[layer];
        const goal = lookGoal(look);
        // Un tinte nuevo llega con su color; de un tinte a otro, el color cambia por el camino.
        if (goal.r !== undefined && filter.amounts.tint === 0) Object.assign(filter.amounts, { r: goal.r, g: goal.g, b: goal.b });
        if (goal.glitch) this.#startGlitch();
        return this.#director.to(filter.amounts, 'alpha', goal, ms, 'ease-in-out', () => {
            filter.update();
            this.#applyFilters();
        });
    }

    #startGlitch(): void {
        if (this.#glitch.stop) return;
        // Con «reducir movimiento» se quedan quietas, en un instante sin saltos: solo se separan los colores.
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
            for (const filter of Object.values(this.#looks)) filter.time = CALM_GLITCH;
            return;
        }
        this.#glitch.stop = this.#director.loop((seconds) => {
            this.#glitch.seconds += seconds;
            for (const filter of Object.values(this.#looks)) filter.time = this.#glitch.seconds;
        });
    }

    #stopGlitch(): void {
        this.#glitch.stop?.();
        this.#glitch.stop = null;
    }

    /** Pone a cada capa solo los filtros que hacen algo: cada uno cuesta un repintado entero. */
    #applyFilters(): void {
        const { screen } = this.#app;
        const wanted: Record<FilterLayer, Filter[]> = {
            bg:    this.#looks.bg.isNeeded ? [this.#looks.bg] : [],
            chars: this.#looks.chars.isNeeded ? [this.#looks.chars] : [],
            all:   [...(this.#looks.all.isNeeded ? [this.#looks.all] : []), ...(this.#unrest.split > 0 ? [this.#split] : [])],
        };
        for (const [name, filters] of Object.entries(wanted) as [FilterLayer, Filter[]][]) {
            const layer = this.#layers[name];
            const now = (layer.filters ?? []) as Filter[];
            if (now.length === filters.length && filters.every((filter, i) => filter === now[i])) continue;
            layer.filterArea = screen;
            layer.filters = filters;
        }
        if (Object.values(this.#looks).every(({ amounts }) => amounts.glitch === 0)) this.#stopGlitch();
    }

    /** Escala una imagen para cubrir la pantalla sin deformarla. */
    #coverScreen(sprite: Sprite): void {
        const { width, height } = this.#app.screen;
        const bleed = 1 + BACKGROUND_BLEED * 2;
        sprite.position.set(width / 2, height / 2);
        sprite.scale.set(Math.max(width / sprite.texture.width, height / sprite.texture.height) * bleed);
    }

    /**
     * Fotografía la escena y la deja delante: lo que cambie detrás no se ve hasta pasar la página.
     */
    holdPage(): HeldPage {
        const { width, height } = this.#app.screen;
        const picture = this.#app.renderer.generateTexture({
            target: this.#app.stage, frame: new Rectangle(0, 0, width, height),
            resolution: this.#app.renderer.resolution, clearColor: 0x000000,
        });
        const page = pageTurn(this.#app.stage, picture, this.#app.screen);
        const drop = () => { page.end(); this.#veils.delete(page); };
        this.#veils.add(page);
        page.step(0);
        return {
            drop,
            turn: async (ms) => {
                await this.#director.play(page, 'position', ms, 'ease-in-out', (t) => page.step(t));
                drop();
            },
        };
    }

    /** El fondo se mueve solo, hasta nuevo aviso. `null` lo detiene poco a poco. */
    setMotion(motion: Motion | null, instant = false): void {
        const ambient = this.#ambient;
        ambient.motion = motion;
        if (instant) for (const name of MOTIONS) ambient[name] = name === motion ? 1 : 0;
        ambient.stop ??= this.#director.loop((seconds) => {
            ambient.seconds += seconds * this.#unrest.pace;
            let moving = false;
            for (const name of MOTIONS) {
                const change = seconds / MOTION_FADE * (name === ambient.motion ? 1 : -1);
                ambient[name] = Math.min(Math.max(ambient[name] + change, 0), 1);
                moving ||= ambient[name] > 0;
            }
            this.#applyAmbient();
            if (!moving && !ambient.motion) {
                ambient.stop?.();
                ambient.stop = null;
            }
        });
    }

    #applyAmbient(): void {
        const { width, height } = this.#app.screen;
        const view = { scale: 1, rotation: 0, x: 0, y: 0 };
        for (const name of MOTIONS) {
            const amount = this.#ambient[name] ** 2 * (3 - 2 * this.#ambient[name]); // sin arrancar ni parar de golpe
            const { scale, rotation, x, y } = ambientView(name, this.#ambient.seconds, amount, width, height);
            view.scale *= scale;
            view.rotation += rotation;
            view.x += x;
            view.y += y;
        }
        this.#background.pivot.set(width / 2, height / 2);
        this.#background.position.set(width * (0.5 + view.x), height * (0.5 + view.y));
        this.#background.scale.set(view.scale);
        this.#background.rotation = view.rotation;
    }

    // ── Personajes ─────────────────────────────────────────────────────────

    has(id: string): boolean {
        return this.#actors.has(id);
    }

    /** Hace entrar a un personaje. Si ya está en escena, cambia de pose y se desplaza. */
    async show(id: string, texture: Texture, path: string, placement: Placement, entrance: Entrance): Promise<void> {
        const present = this.#actors.get(id);
        if (present) {
            await Promise.all([
                this.setPose(id, texture, path, entrance.ms === 0 ? 0 : TIMING.pose),
                this.move(id, placement, entrance.ms ?? TIMING.move * this.drag, 'ease-in-out'),
            ]);
            return;
        }

        const pose  = this.#createPose(texture);
        const view  = new Container();
        const body  = new Container();
        const { effect = 'fade', side } = entrance;
        const ms = entrance.ms ?? this.#usualTime(effect, TIMING.enter);
        const actor: Actor = {
            view, body, pose, path, x: placement.x, scale: placement.scale, flip: placement.flip ? -1 : 1, focus: 0, ...ONSTAGE,
        };
        body.addChild(pose);
        view.addChild(body);
        this.#actorLayer.addChild(view);
        this.#actors.set(id, actor);
        actor.focus = focusOf(id, this.#speaker, new Set(this.#actors.keys()));
        this.#refocus(TIMING.shade);

        const from = offstageLook(effect, side, actor.x, this.#widthOf(actor), ACTOR_HEIGHT * actor.scale);
        if (from) Object.assign(actor, from);
        this.#applyActor(actor);
        if (await this.#playVeil(actor, effect, side, ms, true)) return;
        if (from) {
            await this.#director.to(actor, 'entrance', { ...ONSTAGE }, ms, 'ease-out', () => this.#applyActor(actor));
        }
    }

    async hide(id: string, { effect = 'fade', side, ms = this.#usualTime(effect, TIMING.exit) }: Entrance): Promise<void> {
        const actor = this.#actors.get(id);
        if (!actor) return;
        // Deja de estar en escena ya: puede volver a entrar mientras termina de irse.
        this.#actors.delete(id);
        this.#refocus(TIMING.shade);

        const goal = offstageLook(effect, side, actor.x, this.#widthOf(actor), ACTOR_HEIGHT * actor.scale);
        if (!await this.#playVeil(actor, effect, side, ms, false) && goal) {
            const ease = effect === 'slide' || effect === 'paper' ? 'ease-in' : 'ease-in-out';
            await this.#director.to(actor, 'entrance', { ...goal }, ms, ease, () => this.#applyActor(actor));
        }
        this.#director.release(actor);
        this.#endVeil(actor);
        this.#discard(actor.view);
    }

    #usualTime(effect: string, usual: number): number {
        return (effect === 'orbs' || effect === 'sweep' || effect === 'paper' ? TIMING[effect] : usual) * this.drag;
    }

    /** Esferas o barrido. False si el efecto es otro. */
    async #playVeil(actor: Actor, effect: string, side: Side | undefined, ms: number, entering: boolean): Promise<boolean> {
        this.#endVeil(actor); // si aún entraba, no se mezclan
        if (effect !== 'orbs' && effect !== 'sweep') return false;
        if (!(ms > 0)) return true;
        const from = side === 'left' || side === 'right' ? side : nearestSide(actor.x);
        const veil = effect === 'orbs'
            ? orbs(actor.view, actor.body, actor.pose.texture, entering)
            : sweep(this.#front, actor.body, from, entering, this.#app.screen);
        actor.veil = veil;
        this.#veils.add(veil);
        veil.step(0);
        await this.#director.play(actor, 'entrance', ms, 'linear', (t) => veil.step(t));
        if (entering && actor.veil === veil) this.#endVeil(actor);
        return true;
    }

    #endVeil(actor: Actor): void {
        if (!actor.veil) return;
        actor.veil.end();
        this.#veils.delete(actor.veil);
        actor.veil = undefined;
    }

    /** Cambio de pose: la nueva aparece sobre la anterior, que se va después. */
    async setPose(id: string, texture: Texture, path: string, ms: number = TIMING.pose): Promise<void> {
        const actor = this.#actors.get(id);
        if (!actor || actor.path === path) return;
        actor.path = path;

        const next = this.#createPose(texture);
        actor.body.addChild(next);
        actor.pose = next;
        const olds = actor.body.children.slice(0, -1);

        await this.#director.play(actor, 'pose', ms, 'linear', (t) => {
            if (next.destroyed) return;
            next.alpha = Math.min(t / 0.6, 1);
            for (const old of olds) if (!old.destroyed) old.alpha = Math.min(old.alpha, 1 - Math.max((t - 0.5) / 0.5, 0));
        });
        for (const old of olds) this.#discard(old);
    }

    async move(id: string, goal: Partial<Placement>, ms: number = TIMING.move * this.drag, ease: Ease = 'ease-in-out'): Promise<void> {
        const actor = this.#actors.get(id);
        if (!actor) return;
        const apply = () => this.#applyActor(actor);
        const turns = goal.flip !== undefined && goal.flip !== (actor.flip < 0);
        await Promise.all([
            goal.x     !== undefined && this.#director.to(actor, 'position', { x: goal.x }, ms, ease, apply),
            goal.scale !== undefined && this.#director.to(actor, 'scale', { scale: goal.scale }, ms, ease, apply),
            turns && this.#director.to(actor, 'flip', { flip: goal.flip ? -1 : 1 }, Math.min(ms, TIMING.flip), 'ease-in-out', apply),
        ]);
    }

    /** Pone a un personaje delante o detrás de los demás. */
    reorder(id: string, order: 'front' | 'back'): void {
        const actor = this.#actors.get(id);
        if (actor) this.#actorLayer.setChildIndex(actor.view, order === 'front' ? this.#actorLayer.children.length - 1 : 0);
    }

    /** Atenúa a todos los personajes (narración) o les devuelve su brillo. */
    shadeActors(brightness: number, ms: number): Promise<void> {
        return this.#director.to(this.#layer, 'shade', { shade: brightness }, ms, 'ease-in-out',
            () => { this.#actorLayer.tint = gray(this.#layer.shade); });
    }

    /** Destaca a quien habla y atenúa a los demás; null los deja a todos igual. */
    focus(speaker: string | null, ms: number): void {
        this.#speaker = speaker;
        this.#refocus(ms);
    }

    #refocus(ms: number): void {
        const present = new Set(this.#actors.keys());
        for (const [id, actor] of this.#actors) {
            const focus = focusOf(id, this.#speaker, present);
            void this.#director.to(actor, 'shade', { focus }, actor.focus === focus ? 0 : ms, 'ease-in-out', () => this.#applyActor(actor));
        }
    }

    /** Altura de la cara desde el suelo, a tamaño 1, como fracción de la pantalla. */
    faceHeight(id: string): number | null {
        const actor = this.#actors.get(id);
        return actor ? ACTOR_HEIGHT * (1 - headroom(actor.pose.texture)) - EYES_BELOW_TOP : null;
    }

    /** Dónde se ve ahora la cara de un personaje, en fracciones de la pantalla; null si no está. */
    faceOnScreen(id: string): { x: number; y: number } | null {
        const actor = this.#actors.get(id);
        if (!actor) return null;
        const { width, height } = this.#app.screen;
        const point = actor.view.toGlobal({ x: 0, y: -this.faceHeight(id)! / ACTOR_HEIGHT });
        const inside = (value: number) => Math.min(Math.max(value, 0), 1);
        return { x: inside(point.x / width), y: inside(point.y / height) };
    }

    /** La imagen de lo que se ve ahora, sin lo que va por encima del escenario. */
    snapshot(resolution = this.#app.renderer.resolution): HTMLCanvasElement {
        const { width, height } = this.#app.screen;
        return this.#app.renderer.extract.canvas({
            target: this.#app.stage, frame: new Rectangle(0, 0, width, height), resolution, clearColor: 0x000000,
        }) as HTMLCanvasElement;
    }

    #createPose(texture: Texture): Sprite {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 1);
        // Alto 1: el tamaño real lo pone el contenedor, igual para todas las poses.
        sprite.scale.set(1 / texture.height);
        return sprite;
    }

    #widthOf(actor: Actor): number {
        const { width, height } = this.#app.screen;
        const { texture } = actor.pose;
        return texture.width / texture.height * ACTOR_HEIGHT * actor.scale * height / width;
    }

    #applyActor(actor: Actor): void {
        if (actor.view.destroyed) return;
        const { width, height } = this.#app.screen;
        const size = height * ACTOR_HEIGHT * actor.scale * actor.fx * (1 + (SPEAKER_SIZE - 1) * Math.max(actor.focus, 0));
        actor.view.position.set((actor.x + actor.dx) * width, (1 + actor.dy) * height);
        const facing = paperFacing(actor.flip, actor.turn);
        actor.view.scale.set(size * facing, size);
        actor.view.alpha = actor.alpha;
        actor.view.tint  = gray(actor.shade * paperLight(facing) * (1 - (1 - LISTENER_SHADE) * Math.max(-actor.focus, 0)));
    }

    // ── Cámara ─────────────────────────────────────────────────────────────

    async moveCamera(goal: Partial<CameraState>, ms: number, ease: Ease): Promise<void> {
        const { zoom, x, y, roll } = goal;
        const apply = () => this.#applyCamera();
        await Promise.all([
            zoom !== undefined && this.#director.to(this.#camera, 'scale', { zoom }, ms, ease, apply),
            (x !== undefined || y !== undefined) && this.#director.to(this.#camera, 'position', { x, y }, ms, ease, apply),
            roll !== undefined && this.#director.to(this.#camera, 'rotation', { roll }, ms, ease, apply),
        ]);
    }

    /** Temblor que se va apagando. `intensity` de 0 a 1. */
    shake(ms: number, intensity: number): Promise<void> {
        const reach   = this.#app.screen.height * SHAKE_REACH * Math.min(Math.max(intensity, 0), 1);
        const seconds = ms / 1000;
        return this.#director.play(this.#shake, 'shake', ms, 'linear', (t) => {
            const force = reach * (1 - t) ** 1.5;
            this.#shake.x = Math.sin(t * seconds * 70) * force;
            this.#shake.y = Math.sin(t * seconds * 53 + 1) * force * 0.6;
            this.#applyCamera();
        });
    }

    /** Temblor, latido y desdoblamiento de una emoción. Se suman a lo que haga la cámara. */
    setUnrest(unrest: Readonly<Unrest>): void {
        this.#unrest = unrest;
        if (unrest.split > 0) this.#split.amount = unrest.split * this.#app.screen.height;
        this.#applyFilters();
        this.#applyCamera();
    }

    #applyCamera(): void {
        const { width, height } = this.#app.screen;
        const { x, y, zoom } = this.#unrest;
        for (const [layer, camera] of [[this.#world, this.#camera], [this.#scenery, farCamera(this.#camera)]] as const) {
            const view = cameraView(camera, width, height);
            layer.pivot.set(view.pivotX, view.pivotY);
            layer.position.set(width / 2 + this.#shake.x + x * height, height / 2 + this.#shake.y + y * height);
            layer.scale.set(view.scale * zoom);
            layer.rotation = view.rotation;
        }
        // A la ilustración no la encuadra la cámara, pero tiembla con todo lo demás.
        this.#picture.pivot.set(width / 2, height / 2);
        this.#picture.position.set(width / 2 + this.#shake.x + x * height, height / 2 + this.#shake.y + y * height);
        this.#picture.scale.set(zoom);
    }

    // ── Escenario completo ─────────────────────────────────────────────────

    /** Lo vacía y devuelve la cámara a su sitio. Las animaciones ya deben estar detenidas. */
    clear(): void {
        for (const veil of this.#veils) veil.end();
        this.#veils.clear();
        this.#ambient.stop?.();
        Object.assign(this.#ambient, { motion: null, drift: 0, sway: 0, seconds: 0, stop: null });
        this.#applyAmbient();
        for (const child of [...this.#background.children, ...this.#actorLayer.children, ...this.#picture.children]) this.#discard(child);
        for (const filter of Object.values(this.#looks)) filter.reset();
        this.#stopGlitch();
        this.#applyFilters();
        this.#actors.clear();
        this.#speaker = null;
        Object.assign(this.#camera, CAMERA_HOME);
        Object.assign(this.#shake, { x: 0, y: 0 });
        this.#layer.shade = 1;
        this.#actorLayer.tint = 0xffffff;
        this.#applyCamera();
    }

    #discard(view: Container): void {
        if (view.destroyed) return;
        this.#director.release(view);
        view.destroy({ children: true, texture: false });
    }

    #layout(): void {
        for (const sprite of [...this.#background.children, ...this.#picture.children]) this.#coverScreen(sprite as Sprite);
        for (const actor of this.#actors.values()) this.#applyActor(actor);
        this.#applyAmbient();
        this.#applyCamera();
    }
}
