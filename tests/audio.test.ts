// tests/audio.test.ts
//
// DRM-130 — La música de fondo se reproduce en streaming.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const created: Array<Record<string, unknown>> = [];

vi.mock('howler', () => {
    class Howl {
        constructor(options: Record<string, unknown>) { created.push(options); }
        play()    { return 1; }
        stop()    {}
        unload()  {}
        playing() { return false; }
        volume()  { return 0.5; }
        fade()    {}
        once()    {}
    }
    return { Howl, Howler: { ctx: null, mute: () => {} } };
});

const { AudioManager } = await import('../src/modules/Audio.js');

beforeEach(() => { created.length = 0; });

describe('DRM-130 — AudioManager', () => {

    it('la BGM usa HTML5 Audio (streaming) y en loop', async () => {
        await new AudioManager().playBGM('track_01', 0.4);

        expect(created).toHaveLength(1);
        expect(created[0]).toMatchObject({ html5: true, loop: true, volume: 0.4 });
        expect(created[0].src).toEqual([
            expect.stringMatching(/assets\/audio\/bgm\/track_01\.mp3$/),
            expect.stringMatching(/assets\/audio\/bgm\/track_01\.ogg$/),
        ]);
    });

    it('voz y efectos siguen en Web Audio (baja latencia)', async () => {
        const audio = new AudioManager();
        await audio.playVoice('VAL_001.mp3');
        await audio.playSE('thunder', 0.9);

        expect(created.map(options => options.html5)).toEqual([undefined, undefined]);
    });
});
