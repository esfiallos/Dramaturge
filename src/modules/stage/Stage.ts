// src/modules/stage/Stage.ts
//
// El escenario de Pixi:  cámara → (fondo, personajes).
// El cuadro de texto y los fundidos son DOM y quedan fuera, así la cámara
// nunca mueve la interfaz.
//
// Las posiciones se guardan en fracciones de la pantalla y se traducen a
// píxeles al pintar: cambiar el tamaño de la ventana no rompe un movimiento.

import { Container, Sprite, type Application, type Texture } from 'pixi.js';
import { CAMERA_HOME, cameraView, type CameraState } from './camera.ts';
import type { Director } from './Director.ts';
import { offstageLook, ONSTAGE, type Side } from './effects.ts';
import { headroom } from './headroom.ts';
import { TIMING, type Ease } from './presets.ts';

/** Alto de un personaje de tamaño 1, como fracción de la pantalla. */
const ACTOR_HEIGHT = 0.82;

/** De la coronilla a los ojos, como fracción de la pantalla. */
const EYES_BELOW_TOP = 0.19;

/** El fondo sobresale esto por cada lado para que un temblor no enseñe el borde. */
const BACKGROUND_BLEED = 0.03;

/** Desplazamiento máximo de un temblor de intensidad 1, como fracción del alto. */
const SHAKE_REACH = 0.03;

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

interface Actor {
    view: Container;
    pose: Sprite;
    path: string;
    x: number;
    scale: number;
    /** 1 normal, -1 en espejo; pasa por 0 al girar. */
    flip: number;
    dx: number;
    dy: number;
    fx: number;
    alpha: number;
    shade: number;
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
    readonly #background = new Container();
    readonly #actorLayer = new Container();
    readonly #actors     = new Map<string, Actor>();
    readonly #camera: CameraState = { ...CAMERA_HOME };
    readonly #shake      = { x: 0, y: 0 };
    readonly #layer      = { shade: 1 };

    constructor(app: Application, director: Director) {
        this.#app = app;
        this.#director = director;
        this.#world.addChild(this.#background, this.#actorLayer);
        app.stage.addChild(this.#world);
        app.renderer.on('resize', () => this.#layout());
        this.#applyCamera();
    }

    // ── Fondo ──────────────────────────────────────────────────────────────

    /** Fundido cruzado hacia un fondo nuevo. */
    async setBackground(texture: Texture, ms: number): Promise<void> {
        const next = new Sprite(texture);
        next.anchor.set(0.5);
        this.#coverScreen(next);
        next.alpha = 0;
        this.#background.addChild(next);

        await this.#director.to(next, 'alpha', { alpha: 1 }, ms, 'ease-in-out', () => {});

        // Los de debajo ya no se ven. Si entretanto se limpió la escena, no queda ninguno.
        const index = this.#background.children.indexOf(next);
        for (const old of this.#background.children.slice(0, Math.max(index, 0))) this.#discard(old);
    }

    /** Escala una imagen para cubrir la pantalla sin deformarla. */
    #coverScreen(sprite: Sprite): void {
        const { width, height } = this.#app.screen;
        const bleed = 1 + BACKGROUND_BLEED * 2;
        sprite.position.set(width / 2, height / 2);
        sprite.scale.set(Math.max(width / sprite.texture.width, height / sprite.texture.height) * bleed);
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
                this.move(id, placement, entrance.ms ?? TIMING.move, 'ease-in-out'),
            ]);
            return;
        }

        const pose  = this.#createPose(texture);
        const view  = new Container();
        const { effect = 'fade', side, ms = TIMING.enter } = entrance;
        const actor: Actor = {
            view, pose, path, x: placement.x, scale: placement.scale, flip: placement.flip ? -1 : 1, ...ONSTAGE,
        };
        view.addChild(pose);
        this.#actorLayer.addChild(view);
        this.#actors.set(id, actor);

        const from = offstageLook(effect, side, actor.x, this.#widthOf(actor), ACTOR_HEIGHT * actor.scale);
        if (from) Object.assign(actor, from);
        this.#applyActor(actor);
        if (from) {
            await this.#director.to(actor, 'entrance', { ...ONSTAGE }, ms, 'ease-out', () => this.#applyActor(actor));
        }
    }

    async hide(id: string, { effect = 'fade', side, ms = TIMING.exit }: Entrance): Promise<void> {
        const actor = this.#actors.get(id);
        if (!actor) return;
        // Deja de estar en escena ya: puede volver a entrar mientras termina de irse.
        this.#actors.delete(id);

        const goal = offstageLook(effect, side, actor.x, this.#widthOf(actor), ACTOR_HEIGHT * actor.scale);
        if (goal) {
            const ease = effect === 'slide' ? 'ease-in' : 'ease-in-out';
            await this.#director.to(actor, 'entrance', { ...goal }, ms, ease, () => this.#applyActor(actor));
        }
        this.#director.release(actor);
        this.#discard(actor.view);
    }

    /** Cambio de pose: la nueva aparece sobre la anterior, que se va después. */
    async setPose(id: string, texture: Texture, path: string, ms: number = TIMING.pose): Promise<void> {
        const actor = this.#actors.get(id);
        if (!actor || actor.path === path) return;
        actor.path = path;

        const next = this.#createPose(texture);
        actor.view.addChild(next);
        actor.pose = next;
        const olds = actor.view.children.slice(0, -1);

        await this.#director.play(actor, 'pose', ms, 'linear', (t) => {
            if (next.destroyed) return;
            next.alpha = Math.min(t / 0.6, 1);
            for (const old of olds) if (!old.destroyed) old.alpha = Math.min(old.alpha, 1 - Math.max((t - 0.5) / 0.5, 0));
        });
        for (const old of olds) this.#discard(old);
    }

    async move(id: string, goal: Partial<Placement>, ms: number = TIMING.move, ease: Ease = 'ease-in-out'): Promise<void> {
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

    /** Altura de la cara desde el suelo, a tamaño 1, como fracción de la pantalla. */
    faceHeight(id: string): number | null {
        const actor = this.#actors.get(id);
        return actor ? ACTOR_HEIGHT * (1 - headroom(actor.pose.texture)) - EYES_BELOW_TOP : null;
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
        const size = height * ACTOR_HEIGHT * actor.scale * actor.fx;
        actor.view.position.set((actor.x + actor.dx) * width, (1 + actor.dy) * height);
        actor.view.scale.set(size * actor.flip, size);
        actor.view.alpha = actor.alpha;
        actor.view.tint  = gray(actor.shade);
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

    #applyCamera(): void {
        const { width, height } = this.#app.screen;
        const view = cameraView(this.#camera, width, height);
        this.#world.pivot.set(view.pivotX, view.pivotY);
        this.#world.position.set(width / 2 + this.#shake.x, height / 2 + this.#shake.y);
        this.#world.scale.set(view.scale);
        this.#world.rotation = view.rotation;
    }

    // ── Escenario completo ─────────────────────────────────────────────────

    /** Lo vacía y devuelve la cámara a su sitio. Las animaciones ya deben estar detenidas. */
    clear(): void {
        for (const child of [...this.#background.children, ...this.#actorLayer.children]) this.#discard(child);
        this.#actors.clear();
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
        for (const sprite of this.#background.children) this.#coverScreen(sprite as Sprite);
        for (const actor of this.#actors.values()) this.#applyActor(actor);
        this.#applyCamera();
    }
}
