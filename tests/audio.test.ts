// tests/audio.test.ts — DRM-130: la música suena mientras se descarga.

import { beforeEach, expect, it, vi } from 'vitest';

const created: Record<string, unknown>[] = [];
const waiting: (() => void)[] = [];
let played = 0;

vi.mock('howler', () => {
    class Howl {
        constructor(options: Record<string, unknown>) {
            created.push(options);
            queueMicrotask(() => (options.onload as (() => void) | undefined)?.());
        }
        play() { played++; return 1; }
        stop() {}
        unload() {}
        off() {}
        on() {}
        once(event: string, run: () => void) { if (event === 'unlock') waiting.push(run); }
        fade() {}
        playing() { return false; }
        volume() { return 0.5; }
    }
    return { Howl, Howler: { ctx: null, mute: () => {} } };
});

const { AudioManager } = await import('../src/modules/Audio.js');
beforeEach(() => { created.length = 0; });

it('la música va en streaming y en bucle', async () => {
    await new AudioManager().playBGM('track_01', 0.4);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ html5: true, loop: true, volume: 0.4 });
});

it('si el navegador no deja sonar aún, la música empieza con el primer clic', async () => {
    await new AudioManager().playBGM('track_01');
    (created[0].onplayerror as () => void)();
    played = 0;
    waiting.splice(0).forEach((run) => run());
    expect(played).toBe(1);
});

it('voces y efectos siguen en Web Audio, que responde antes', async () => {
    const audio = new AudioManager();
    await audio.playVoice('VAL_001');
    await audio.playSE('thunder', 0.9);
    expect(created.map(({ html5 }) => html5)).toEqual([undefined, undefined]);
});
