// dev/voices/recorder.ts — graba una línea con el micrófono. El texto queda a la vista para leerlo.

import { h } from '../../src/ui/dom.ts';
import { icon } from '../../src/ui/icons.ts';

const FORMATS = [
    { type: 'audio/webm;codecs=opus', extension: 'webm' },
    { type: 'audio/ogg;codecs=opus', extension: 'ogg' },
    { type: 'audio/mp4', extension: 'm4a' },
];

export interface Take { blob: Blob; extension: string }

const MIC_ERRORS: Record<string, string> = {
    NotAllowedError: 'El navegador no tiene permiso para usar el micrófono. Actívalo en el icono junto a la dirección y vuelve a intentarlo.',
    NotFoundError: 'No se encontró ningún micrófono.',
    NotReadableError: 'Otro programa está usando el micrófono.',
};

/** Resuelve con la toma elegida, o null si se cancela. */
export function recordLine({ name, pose, text }: { name: string; pose: string; text: string }): Promise<Take | null> {
    const format = FORMATS.find(({ type }) => globalThis.MediaRecorder?.isTypeSupported(type));
    let recorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let take: Take | null = null;
    let url = '';
    let frame = 0;
    let closed = false;

    const status = h('p', { class: 'muted', role: 'status' }, 'Pulsa Grabar y lee la línea.');
    const level = h('meter', { min: 0, max: 1, 'aria-label': 'Volumen del micrófono' });
    const listen = h('audio', { controls: true, hidden: true });
    const record = h('button', { type: 'button', class: 'btn btn--primary' });
    const keep = h('button', { type: 'button', class: 'btn btn--primary', hidden: true }, 'Usar esta toma');
    const cancel = h('button', { type: 'button', class: 'btn' }, 'Cancelar');
    const dialog = h('dialog', { class: 'recorder' },
        h('h2', {}, 'Grabar voz'),
        h('div', { class: 'dialog__body' }, h('p', { class: 'muted' }, `${name} · ${pose}`), h('blockquote', {}, text), level, listen, status),
        h('div', { class: 'dialog__actions' }, cancel, record, keep));

    const label = (content: string) => { record.innerHTML = icon('mic') + content; };
    label('Grabar');

    function release() {
        cancelAnimationFrame(frame);
        stream?.getTracks().forEach((track) => track.stop());
        void context?.close();
        stream = context = null;
        level.value = 0;
    }

    function watchLevel(started: number) {
        context = new AudioContext();
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream!).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const tick = () => {
            analyser.getFloatTimeDomainData(samples);
            level.value = Math.min(1, Math.max(...samples.map(Math.abs)) * 1.5);
            status.textContent = `Grabando… ${((performance.now() - started) / 1000).toFixed(1).replace('.', ',')} s`;
            frame = requestAnimationFrame(tick);
        };
        tick();
    }

    async function start() {
        if (!format) { status.textContent = 'Este navegador no puede grabar. Sube un archivo de audio.'; return; }
        record.disabled = true;
        listen.pause();
        try {
            const opened = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (closed) return opened.getTracks().forEach((track) => track.stop());
            stream = opened;
        } catch (error) {
            status.textContent = MIC_ERRORS[(error as Error).name] ?? `No se pudo abrir el micrófono: ${(error as Error).message}`;
            return;
        } finally {
            record.disabled = false;
        }
        const chunks: Blob[] = [];
        recorder = new MediaRecorder(stream, { mimeType: format.type });
        recorder.addEventListener('dataavailable', ({ data }) => chunks.push(data));
        recorder.addEventListener('stop', () => {
            recorder = null;
            release();
            if (closed) return;
            take = { blob: new Blob(chunks, { type: format.type.split(';')[0] }), extension: format.extension };
            URL.revokeObjectURL(url);
            listen.src = url = URL.createObjectURL(take.blob);
            listen.hidden = keep.hidden = false;
            record.classList.remove('btn--primary');
            label('Repetir');
            status.textContent = 'Escúchala antes de usarla.';
            keep.focus();
        });
        listen.hidden = keep.hidden = true;
        record.classList.add('btn--primary');
        label('Parar');
        recorder.start();
        watchLevel(performance.now());
    }

    record.addEventListener('click', () => { if (recorder) recorder.stop(); else void start(); });
    document.body.append(dialog);
    dialog.showModal();
    record.focus();
    return new Promise((resolve) => {
        let chosen: Take | null = null;
        keep.addEventListener('click', () => { chosen = take; dialog.close(); });
        cancel.addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => {
            closed = true;
            recorder?.stop();
            release();
            URL.revokeObjectURL(url);
            dialog.remove();
            resolve(chosen);
        });
    });
}
