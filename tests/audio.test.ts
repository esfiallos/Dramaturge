// tests/audio.test.ts — música, sonidos en bucle y sueltos, fundidos y volúmenes.

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

type Options = { src: string[]; volume: number; loop?: boolean; html5?: boolean; onload?: () => void; onloaderror?: (id: number, error: unknown) => void; onplayerror?: () => void };

/** Los archivos que hay; el resto da error al cargar. */
let files: RegExp;
/** El navegador aún no deja sonar. */
let locked: boolean;
let howls: FakeHowl[];

class FakeHowl {
    readonly name: string;
    readonly listeners: Record<string, (() => void)[]> = {};
    now: number;
    sounding = false;
    gone = false;
    plays = 0;
    constructor(readonly options: Options) {
        this.name = options.src[0].replace(/^.*\/audio\//, '');
        this.now = options.volume;
        howls.push(this);
        queueMicrotask(() => {
            if (!files.test(this.name)) return options.onloaderror?.(0, 'no está');
            options.onload?.();
        });
    }
    play() {
        this.plays++;
        if (locked) { this.options.onplayerror?.(); return 1; }
        if (!files.test(this.name)) return 1;
        this.sounding = true;
        this.emit('play');
        return 1;
    }
    emit(event: string) { for (const run of this.listeners[event]?.splice(0) ?? []) run(); }
    on(event: string, run: () => void) { (this.listeners[event] ??= []).push(run); }
    once(event: string, run: () => void) { this.on(event, run); }
    off() { for (const key of Object.keys(this.listeners)) delete this.listeners[key]; }
    stop() { this.sounding = false; }
    unload() { this.sounding = false; this.gone = true; }
    playing() { return this.sounding; }
    volume(value: number) { this.now = value; }
}
vi.mock('howler', () => ({ Howl: class { constructor(options: Options) { return new FakeHowl(options); } }, Howler: { ctx: null } }));

const { AudioManager } = await import('../src/modules/Audio.ts');
const alive = () => howls.filter(({ gone }) => !gone).map(({ name }) => name);
const find = (name: string) => howls.findLast((howl) => howl.name.includes(name))!;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let audio: InstanceType<typeof AudioManager>;
beforeEach(() => {
    vi.useFakeTimers();
    files = /\.mp3$/;
    locked = false;
    howls = [];
    audio = new AudioManager();
});
afterEach(() => { vi.useRealTimers(); });

describe('música', () => {
    it('va en streaming y en bucle; los sonidos, en Web Audio', () => {
        audio.playBGM('uno', 0.4);
        audio.playSE('trueno');
        expect(howls[0].options).toMatchObject({ html5: true, loop: true, volume: 0.4 });
        expect(howls[1].options.html5).toBeUndefined();
    });

    it('si el navegador no deja sonar aún, empieza con el primer clic', () => {
        locked = true;
        audio.playBGM('uno');
        locked = false;
        find('uno').emit('unlock');
        expect(find('uno').sounding).toBe(true);
    });

    it('con fundido, una entra mientras la otra se va', async () => {
        audio.playBGM('uno', 0.4);
        audio.playBGM('dos', 0.4, 2000);
        await pass(1000);
        expect(find('uno').now).toBeCloseTo(0.2, 1);
        expect(find('dos').now).toBeCloseTo(0.2, 1);
        await pass(1100);
        expect(alive()).toEqual(['bgm/dos.mp3']);
        expect(find('dos').now).toBeCloseTo(0.4);
    });

    it('pedir la que ya suena no la reinicia: cambia su volumen', async () => {
        audio.playBGM('uno', 0.4);
        audio.playBGM('uno', 0.2, 1000);
        await pass(1100);
        expect(howls).toHaveLength(1);
        expect(find('uno').now).toBeCloseTo(0.2);
    });

    it('se para con su fundido, y volver a pedirla mientras se va la trae de nuevo', async () => {
        audio.playBGM('uno', 0.4);
        audio.stopBGM(1000);
        await pass(500);
        expect(find('uno').now).toBeCloseTo(0.2, 1);
        audio.playBGM('uno', 0.4);
        await pass(600);
        expect(howls.map(({ gone }) => gone)).toEqual([true, false]);
    });

    it('interrumpir un fundido sigue desde donde estaba, sin saltos', async () => {
        audio.playBGM('uno', 0.4, 2000);
        await pass(500);
        const before = find('uno').now;
        audio.stopBGM(1000);
        expect(Math.abs(find('uno').now - before)).toBeLessThan(0.02);
    });

    it('parar antes de que el navegador deje sonar la quita', () => {
        locked = true;
        audio.playBGM('uno');
        audio.stopBGM();
        expect(alive()).toEqual([]);
    });
});

describe('sonidos', () => {
    it('suenan varios a la vez y cada uno se descarga al acabar', () => {
        audio.playLoop('lluvia', 0.5);
        audio.playSE('trueno');
        audio.playSE('trueno');
        expect(alive()).toHaveLength(3);
        find('trueno').emit('end');
        expect(alive()).toHaveLength(2);
    });

    it('un bucle no se duplica, y se para por su nombre o todos a la vez', async () => {
        audio.playLoop('lluvia');
        audio.playLoop('lluvia');
        audio.playLoop('reloj');
        audio.playBGM('uno');
        expect(alive()).toHaveLength(3);
        audio.stopSE('lluvia', 100);
        await pass(200);
        expect(alive()).toEqual(['se/reloj.mp3', 'bgm/uno.mp3']);
        audio.stopSE(undefined, 100);
        await pass(200);
        expect(alive()).toEqual(['bgm/uno.mp3']);
    });

    it('no se amontonan sin límite', () => {
        for (let i = 0; i < 20; i++) audio.playSE(`s${i}`);
        expect(alive()).toHaveLength(8);
        expect(alive().at(-1)).toBe('se/s19.mp3');
    });

    it('encuentra el archivo en otro formato, y la próxima vez va directo', async () => {
        files = /\.wav$/;
        audio.playSE('trueno.wav');
        await pass(1);
        expect(alive()).toEqual(['se/trueno.wav']);
        const tried = howls.length;
        audio.playSE('trueno');
        await pass(1);
        expect(howls).toHaveLength(tried + 1);
    });

    it('uno que no existe avisa y no estorba', async () => {
        files = /nada/;
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        audio.playLoop('fantasma');
        await pass(1);
        expect(alive()).toEqual([]);
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });
});

describe('volumen, voz y pausa', () => {
    it('el del jugador manda también en lo que empieza después', () => {
        audio.setVolume('bgm', 0);
        audio.playBGM('uno', 0.4);
        expect(find('uno').options.volume).toBe(0);
        audio.setVolume('bgm', 0.25);
        expect(find('uno').now).toBeCloseTo(0.2);
    });

    it('la voz atenúa la música, no los bucles; la pausa, ambos', async () => {
        audio.playBGM('uno', 0.5);
        audio.playLoop('lluvia', 0.8);
        await audio.playVoice('VAL_001');
        await pass(300);
        expect(find('uno').now).toBeCloseTo(0.175);
        expect(find('lluvia').now).toBeCloseTo(0.8);
        audio.pauseDuck();
        await pass(400);
        expect(find('uno').now).toBeCloseTo(0.1);
        expect(find('lluvia').now).toBeCloseTo(0.16);
        audio.pauseUnduck();
        audio.stopVoice();
        await pass(500);
        expect(find('uno').now).toBeCloseTo(0.5);
        expect(find('lluvia').now).toBeCloseTo(0.8);
    });

    it('al salir calla todo y la portada no hereda la pausa', async () => {
        audio.playBGM('uno');
        audio.playLoop('lluvia');
        audio.pauseDuck();
        audio.stopAll(250);
        await pass(500);
        expect(alive()).toEqual([]);
        audio.playBGM('portada');
        expect(find('portada').options.volume).toBeCloseTo(0.5);
    });
});
