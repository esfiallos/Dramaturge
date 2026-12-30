// src/modules/stage/lookFilter.ts — cómo se ve una capa: sepia, sin color, teñida o con interferencias.
//
// Un solo filtro con la cantidad de cada cosa: así pasar de una a otra es un fundido.

import { defaultFilterVert, Filter, GlProgram } from 'pixi.js';
import { NO_LOOK, type LookAmounts } from './looks.ts';

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize; // la misma precisión que en el vértice: si no, no enlaza
uniform highp vec4 uInputClamp;
uniform float uGray;
uniform float uSepia;
uniform float uTinted;
uniform float uGlitch;
uniform float uTime;
uniform vec3 uColor;

float noise(float seed) { return fract(sin(seed * 12.9898) * 437.585); }

vec4 at(vec2 point, float shift) {
    return texture(uTexture, clamp(point + vec2(shift, 0.0), uInputClamp.xy, uInputClamp.zw));
}

void main() {
    vec2 point = vTextureCoord;
    float split = 0.0;
    if (uGlitch > 0.0) {
        // A golpes: unas franjas se desplazan y los colores se separan.
        float beat = floor(uTime * 10.0);
        float burst = step(0.45, noise(beat + 1.0));
        float row = floor(point.y * 26.0);
        float jump = step(0.72, noise(row * 1.7 + beat)) * (noise(row * 3.1 + beat) - 0.5);
        point.x += jump * burst * 0.1 * uGlitch;
        split = (0.0018 + 0.007 * burst * noise(beat + 5.0)) * uGlitch;
    }
    vec4 center = at(point, 0.0);
    vec4 left = at(point, -split);
    vec4 right = at(point, split);
    float alpha = max(center.a, max(left.a, right.a));
    vec3 color = vec3(left.r, center.g, right.b);

    // El color viene multiplicado por su opacidad: todo lo que sigue es proporcional a ella.
    float light = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(light), uGray);
    light = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, light * vec3(1.12, 0.93, 0.68), uSepia);
    float peak = max(uColor.r, max(uColor.g, uColor.b));
    color = mix(color, light * uColor / (0.5 + 0.5 * peak), uTinted * 0.75);
    finalColor = vec4(min(color, vec3(alpha)), alpha);
}`;

export class LookFilter extends Filter {
    readonly amounts: LookAmounts = { ...NO_LOOK };

    constructor() {
        super({
            glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: 'look' }),
            resources: {
                look: {
                    uGray:   { value: 0, type: 'f32' },
                    uSepia:  { value: 0, type: 'f32' },
                    uTinted: { value: 0, type: 'f32' },
                    uGlitch: { value: 0, type: 'f32' },
                    uTime:   { value: 0, type: 'f32' },
                    uColor:  { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
                },
            },
        });
        this.resolution = 'inherit';
    }

    get isNeeded(): boolean {
        const { desaturate, sepia, tint, glitch } = this.amounts;
        return desaturate + sepia + tint + glitch > 0;
    }

    reset(): void { Object.assign(this.amounts, NO_LOOK); }

    /** Segundos, para las interferencias. */
    set time(seconds: number) { this.resources.look.uniforms.uTime = seconds % 60; }

    /** Lleva las cantidades a la pantalla. */
    update(): void {
        const { uniforms } = this.resources.look;
        const { desaturate, sepia, tint, glitch, r, g, b } = this.amounts;
        Object.assign(uniforms, { uGray: desaturate, uSepia: sepia, uTinted: tint, uGlitch: glitch });
        uniforms.uColor[0] = r;
        uniforms.uColor[1] = g;
        uniforms.uColor[2] = b;
    }
}
