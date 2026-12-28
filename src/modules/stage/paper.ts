// src/modules/stage/paper.ts — la escena como un libro: lo que se veía se va como una página que se pasa.

import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { drawn, type Veil } from './veils.ts';

const PAPER = [[0, '#c9b48d'], [0.12, '#f3e7cd'], [0.62, '#fff8e8'], [0.88, '#e2d0ab'], [1, '#a88f66']] as const;

/** Reverso de la hoja: papel que se curva al llegar al doblez. */
const flapTexture = drawn(256, 4, (context) => {
    const paper = context.createLinearGradient(0, 0, 256, 0);
    for (const [at, color] of PAPER) paper.addColorStop(at, color);
    context.fillStyle = paper;
    context.fillRect(0, 0, 256, 4);
});

/** Sombra que se apaga hacia la derecha. */
const shadowTexture = drawn(128, 4, (context) => {
    const shadow = context.createLinearGradient(0, 0, 128, 0);
    shadow.addColorStop(0, 'rgb(20 12 28 / .6)');
    shadow.addColorStop(1, 'rgb(20 12 28 / 0)');
    context.fillStyle = shadow;
    context.fillRect(0, 0, 128, 4);
});

/** Dónde está el doblez y cuánto reverso se ve, en anchos de pantalla. `tilt`, en radianes. */
export function pageFold(t: number): { x: number; flap: number; tilt: number } {
    const x = 1.12 - t * 1.5;
    return { x, flap: Math.min(Math.max((1.12 - x) * 0.42, 0), 0.3), tilt: 0.12 * (1 - t) };
}

/** Hoja con la imagen de la escena. Tapa `host` hasta que se pasa. Destruye la imagen al terminar. */
export function pageTurn(host: Container, picture: Texture, screen: { width: number; height: number }): Veil {
    const sheet = new Container();
    const fold  = new Container();
    const page  = new Sprite(picture);
    const piece = (texture: Texture, anchorX: number) => new Sprite({ texture, anchor: { x: anchorX, y: 0.5 } });
    const mask  = new Graphics().rect(-1, -0.5, 1, 1).fill(0xffffff);
    const cast  = piece(shadowTexture(), 0); // sobre la página nueva
    const under = piece(shadowTexture(), 0); // sobre la que se va, al otro lado de la hoja
    const flap  = piece(flapTexture(), 1);
    fold.addChild(mask, under, cast, flap);
    sheet.addChild(page, fold);
    host.addChild(sheet);
    page.mask = mask;

    return {
        step(t) {
            if (sheet.destroyed) return;
            const { width, height } = screen;
            const { x, flap: reverse, tilt } = pageFold(t);
            const tall = height * 1.6;
            page.setSize(width, height);
            fold.position.set(x * width, height / 2);
            fold.rotation = tilt;
            mask.scale.set(width * 2, tall);
            flap.scale.set(reverse * width / flap.texture.width, tall / flap.texture.height);
            cast.scale.set(width * 0.16 / cast.texture.width, tall / cast.texture.height);
            under.scale.set(-width * 0.07 / under.texture.width, tall / under.texture.height);
            under.x = -reverse * width;
        },
        end() {
            if (sheet.destroyed) return;
            page.mask = null;
            sheet.destroy({ children: true });
            picture.destroy(true);
        },
    };
}
