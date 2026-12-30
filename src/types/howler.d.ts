// Lo que el motor usa de Howler, que no trae tipos.
declare module 'howler' {
    export interface HowlOptions {
        src: string[];
        volume?: number;
        loop?: boolean;
        html5?: boolean;
        onload?: () => void;
        onloaderror?: (id: number, error: unknown) => void;
        onplayerror?: (id: number, error: unknown) => void;
    }
    type HowlEvent = 'play' | 'end' | 'playerror' | 'unlock';
    export class Howl {
        constructor(options: HowlOptions);
        play(): number;
        stop(): this;
        unload(): void;
        playing(): boolean;
        volume(volume: number): this;
        on(event: HowlEvent, listener: () => void): this;
        once(event: HowlEvent, listener: () => void): this;
        off(): this;
    }
    export const Howler: { ctx: AudioContext | null };
}
