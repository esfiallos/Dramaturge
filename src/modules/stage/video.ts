// src/modules/stage/video.ts — un vídeo a pantalla completa, por encima de la escena.

import { t } from '../../core/i18n.ts';

/** Por orden de preferencia: el primero que exista y el navegador entienda. */
const FORMATS = { webm: 'video/webm', mp4: 'video/mp4' } as const;

/** Segundos que se espera el segundo clic. */
const HINT_TIME = 3;

export class Clip {
    readonly element = document.createElement('div');
    readonly #video  = document.createElement('video');
    readonly #hint   = document.createElement('p');
    /** Acabó, se saltó o no se pudo ver. */
    readonly ended: Promise<void>;
    #end!: () => void;
    #isOver = false;
    /** Lo que le queda al aviso en pantalla, en segundos. */
    #hintLeft = 0;
    /** No se encontró o el navegador no lo entiende. */
    hasFailed = false;

    /** @param path sin extensión */
    constructor(path: string, volume: number) {
        this.element.className = 'scene-video';
        this.element.style.opacity = '0';
        this.#hint.textContent = t('Otra vez para saltar el vídeo');
        this.#hint.hidden = true;
        this.#video.playsInline = true;
        this.#video.volume = Math.min(Math.max(volume, 0), 1);
        this.ended = new Promise((resolve) => { this.#end = resolve; });
        const sources = Object.entries(FORMATS).map(([extension, type]) =>
            Object.assign(document.createElement('source'), { src: `${path}.${extension}`, type }));
        sources.at(-1)!.addEventListener('error', () => this.#fail(path));
        this.#video.addEventListener('error', () => this.#fail(path));
        this.#video.addEventListener('ended', () => this.stop());
        this.#video.append(...sources);
        this.element.append(this.#video, this.#hint);
    }

    #fail(path: string): void {
        if (this.#isOver) return;
        this.hasFailed = true;
        console.warn(`[Vídeo] No se pudo ver: ${path}`);
        this.stop();
    }

    async play(): Promise<void> {
        try {
            await this.#video.play();
        } catch (error) {
            // Sin haber tocado la página, el navegador solo deja ver vídeos sin sonido.
            if ((error as DOMException).name !== 'NotAllowedError' || this.#isOver) return;
            this.#video.muted = true;
            await this.#video.play().catch(() => this.stop());
        }
    }

    /** Se detiene mientras el jugador está en otra pantalla. Llamar en cada fotograma. */
    follow(seconds: number): void {
        if (this.#isOver) return;
        this.#hintLeft = Math.max(this.#hintLeft - seconds, 0);
        this.#hint.hidden = this.#hintLeft === 0;
        const isAway = this.element.closest('[inert]') !== null;
        if (isAway && !this.#video.paused) this.#video.pause();
        else if (!isAway && this.#video.paused && this.#video.readyState > 0) void this.play();
    }

    /** El primer clic avisa y el segundo lo salta: uno suelto no hace perderse la escena. */
    press(): void {
        if (this.#hintLeft > 0) return this.stop();
        this.#hintLeft = HINT_TIME;
        this.#hint.hidden = false;
    }

    stop(): void {
        if (this.#isOver) return;
        this.#isOver = true;
        this.#video.pause();
        this.#end();
    }

    /** Lo quita y suelta el archivo. */
    remove(): void {
        this.stop();
        this.#video.replaceChildren();
        this.#video.removeAttribute('src');
        this.#video.load();
        this.element.remove();
    }
}
