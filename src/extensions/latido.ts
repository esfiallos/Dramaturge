// Comando de ejemplo: los bordes de la pantalla laten. `run latido 3 "#a8323e"`

import { registerCommand } from '../core/storyCommands.ts';

registerCommand('latido', {
    label: 'Latido',
    help: 'Los bordes de la pantalla laten en un color.',
    usage: '[veces] ["#color"]',
    async run([times = '2', color = '#a8323e'], { layer, signal }) {
        if (signal.aborted) return;
        layer.style.boxShadow = `inset 0 0 9rem 3rem ${color}`;
        layer.style.opacity = '0';
        const beat = layer.animate(
            [{ opacity: 0 }, { opacity: .9, offset: .15 }, { opacity: .25, offset: .3 }, { opacity: .7, offset: .42 }, { opacity: 0 }],
            { duration: 900, iterations: Math.min(Math.max(Math.round(Number(times)) || 1, 1), 20) });
        signal.addEventListener('abort', () => beat.cancel());
        await beat.finished.catch(() => { /* la cortó el jugador */ });
    },
});
