// src/modules/stage/splitFilter.ts — imagen desdoblada: el rojo y el azul se separan hacia los lados.

import { defaultFilterVert, Filter, GlProgram } from 'pixi.js';

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize; // la misma precisión que en el vértice: si no, no enlaza
uniform highp vec4 uInputClamp;
uniform float uSplit;

vec4 at(float shift) {
    return texture(uTexture, clamp(vTextureCoord + vec2(shift * uInputSize.z, 0.0), uInputClamp.xy, uInputClamp.zw));
}

void main() {
    vec4 center = at(0.0);
    vec4 left = at(-uSplit);
    vec4 right = at(uSplit);
    // Además del color, una segunda imagen tenue.
    vec3 split = vec3(left.r, center.g, right.b);
    finalColor = vec4(mix(split, (left.rgb + right.rgb) * 0.5, 0.3), center.a);
}`;

export class SplitFilter extends Filter {
    constructor() {
        super({
            glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: 'split' }),
            resources: { split: { uSplit: { value: 0, type: 'f32' } } },
        });
        this.resolution = 'inherit';
    }

    /** Separación en píxeles. */
    set amount(pixels: number) {
        this.resources.split.uniforms.uSplit = pixels;
    }
}
