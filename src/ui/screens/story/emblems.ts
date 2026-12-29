// src/ui/screens/story/emblems.ts — emblemas bordados para los momentos que aún no tienen imagen.
// Formas rectas y escalonadas, como en un telar. a: hilo claro, b: oro, c: turquesa.

import type { EmblemName } from '../../../core/story.ts';

const SHAPES: Record<EmblemName, string> = {
    tree:  '<path class="c" d="M32 6l10 12h-5l9 11h-6l9 12H15l9-12h-6l9-11h-5z"/><path class="a" d="M28 41h8v12h6v4H22v-4h6z"/>',
    moon:  '<path class="b" d="M36 8h8v4h-6v4h-5v7h-3v18h3v7h5v4h6v4h-8v-3h-7v-4h-6v-6h-4V21h4v-6h6v-4h7z"/><path class="a" d="M45 20h3v3h3v3h-3v3h-3v-3h-3v-3h3zM50 37h2v2h2v2h-2v2h-2v-2h-2v-2h2z"/>',
    house: '<path class="a" d="M32 8l24 20h-6v28H14V28H8z"/><path class="b" d="M28 40h8v16h-8zM20 32h6v6h-6zM38 32h6v6h-6z"/>',
    key:   '<path class="b" d="M24 8h16v4h4v14h-4v4h-4v16h8v4h-4v4h4v4H28V30h-4v-4h-4V12h4z"/><path class="a" d="M28 15h8v8h-8z"/>',
    eye:   '<path class="a" d="M4 32h6v-6h8v-5h8v-3h12v3h8v5h8v6h6-6v6h-8v5h-8v3H26v-3h-8v-5h-8v-6z"/><path class="b" d="M26 24h12v16H26z"/><path class="c" d="M30 28h4v8h-4z"/>',
    star:  '<path class="b" d="M32 4l6 16 20 4-14 12 4 22-16-10-16 10 4-22L6 24l20-4z"/><path class="c" d="M32 22l8 10-8 10-8-10z"/>',
    flame: '<path class="b" d="M32 4v8h6v8h6v8h6v18h-5v7h-7v5H26v-5h-7v-7h-5V32h6v-8h6v-8h6z"/><path class="a" d="M32 26v7h6v8h3v8h-5v5h-8v-5h-5v-8h3v-6h6z"/>',
    boat:  '<path class="b" d="M30 8v28H10l6-8h4v-6h5v-7h5z"/><path class="c" d="M34 12h4v8h5v8h5v8H34z"/><path class="a" d="M8 40h48v5h-5v5h-6v5H19v-5h-6v-5H8z"/>',
};

export const emblemArt = (name: EmblemName) => `<svg viewBox="0 0 64 64" shape-rendering="crispEdges" aria-hidden="true">${SHAPES[name]}</svg>`;
