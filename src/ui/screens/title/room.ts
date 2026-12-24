// Ilustración de portada: el estudio de quien escribe, con un ventanal al atardecer.
// SVG propio, sin assets externos. Las clases `.art-*` se animan en title.css.
// La pared izquierda (x < 520) queda libre para el menú.

const INK = '#1d1230';

/** Números repetibles: la portada es idéntica en cada carga. */
function random(seed: number): () => number {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

/** Silueta de bosque de lado a lado; `ground` da la altura del suelo en cada x. */
function forest(ground: (x: number) => number, height: number, seed: number): string {
    const next = random(seed);
    let path = `M520 700V${ground(520)}`;
    for (let x = 520; x < 1610;) {
        const h = height * (0.55 + next() * 0.6);
        const w = h * 0.42;
        const y = ground(x + w / 2) + 6;
        const at = (dx: number, dy: number) => `L${(x + w * dx).toFixed(1)} ${(y - h * dy).toFixed(1)}`;
        path += at(0, 0) + at(.26, .32) + at(.16, .32) + at(.38, .66) + at(.3, .66) + at(.5, 1)
              + at(.7, .66) + at(.62, .66) + at(.84, .32) + at(.74, .32) + at(1, 0);
        x += w * 0.72;
    }
    return `${path}V700z`;
}

const cloud = (x: number, y: number, w: number, slow = false) => `
<g class="art-cloud${slow ? ' art-cloud--slow' : ''}"><path transform="translate(${x} ${y}) scale(${w / 200} 1)" fill="#ffa25c" stroke="${INK}" stroke-width="2" vector-effect="non-scaling-stroke"
 d="M0 12q22-3 38-9 26-8 48-2 14-8 40-3 20 4 30 7 26 0 44 7-40 5-78 3-60 4-122-3z"/></g>`;

const leaf = (angle: number, length: number, color: string) =>
    `<path transform="rotate(${angle})" fill="${color}" d="M0 0C${-length * .2} ${-length * .35} ${-length * .16} ${-length * .8} 0 ${-length} ${length * .16} ${-length * .8} ${length * .2} ${-length * .35} 0 0z"/>`;

const plant = (x: number, y: number, size: number, leaves: number[], colors: string[]) => `
<g transform="translate(${x} ${y})" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
<g class="art-leaves">${leaves.map((angle, i) => leaf(angle, size * (1 - Math.abs(angle) / 260), colors[i % colors.length])).join('')}</g>
<path fill="#b4543f" d="M-24-4H24L17 40H-17z"/><path fill="#cf6b4b" d="M-28-12H28V2H-28z"/></g>`;

const book = (x: number, y: number, w: number, color: string) => `
<path fill="${color}" d="M${x} ${y}h${w}v22h${-w}z"/><path fill="#f3dcb4" d="M${x + w - 14} ${y + 4}h14v14h-14z"/><path fill="none" d="M${x + 16} ${y}v22M${x + 24} ${y}v22"/>`;

const planks = [560, 690, 820, 950, 1080, 1210, 1340, 1470, 1600]
    .map((x) => `M${1060 + (x - 1060) * .82} 706L${1060 + (x - 1060) * 1.9} 900`).join('');

export const ROOM = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>
<linearGradient id="rm-sky" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="420"><stop stop-color="#6d4aa8"/><stop offset=".32" stop-color="#b0589f"/><stop offset=".6" stop-color="#f0704f"/><stop offset=".85" stop-color="#ff9a4a"/><stop offset="1" stop-color="#ffc663"/></linearGradient>
<linearGradient id="rm-lake" x2="0" y2="1"><stop stop-color="#ffae5e"/><stop offset=".35" stop-color="#e0687a"/><stop offset="1" stop-color="#6b4a9e"/></linearGradient>
<linearGradient id="rm-wall" x2="1" y2="0"><stop stop-color="#241638"/><stop offset="1" stop-color="#3d2756"/></linearGradient>
<linearGradient id="rm-floor" x2="0" y2="1"><stop stop-color="#54304f"/><stop offset="1" stop-color="#2a1838"/></linearGradient>
<radialGradient id="rm-lamp"><stop stop-color="#ffd27a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient>
<clipPath id="rm-view"><path d="M560 60H1600V596H560z"/></clipPath>
</defs>

<g clip-path="url(#rm-view)">
<path fill="url(#rm-sky)" d="M540 40H1600V620H540z"/>
<g fill="#ffd36e"><ellipse cx="1040" cy="392" rx="250" ry="150" opacity=".2"/><ellipse cx="1040" cy="396" rx="160" ry="104" opacity=".32"/></g>
<circle class="art-sun" cx="1040" cy="388" r="62" fill="#ffe873"/>
${cloud(590, 120, 190)}${cloud(880, 96, 270, true)}${cloud(1240, 150, 210)}${cloud(700, 214, 240, true)}${cloud(1130, 244, 170)}${cloud(1420, 92, 170, true)}${cloud(800, 316, 170)}

<g transform="translate(-176 -34)"><g class="art-island" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
<path fill="#6b4691" d="M1262 262h122l-22 30-18 6-20 36-22-34-20-6z"/><path fill="#8c5fa9" d="M1262 262h122l-22 30-26 2-14-14-28 8z"/>
<path fill="#3f6e60" d="M1254 262q10-14 30-12 20-10 42-3 30-6 40 4 22-1 26 11z"/>
<path fill="#f0d9c0" d="M1310 250l5-62h20l5 62z"/><path fill="#c4505a" d="M1312.5 228l1.6-18h22l1.6 18z"/>
<path class="art-flicker" fill="#ffe486" d="M1314 172h22v16h-22z"/><path fill="#7a3550" d="M1309 173l16-18 16 18z"/>
<path fill="#c98a6a" d="M1346 250v-18h26v18z"/><path fill="#7a3550" d="M1341 234l18-15 18 15z"/></g></g>

<g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
<path fill="#a55a92" d="M540 410l60-58 36 20 58-60 52 44 34-22 78 62 60 14 54 24H540z"/>
<path fill="#c86a8c" d="M1052 432l108-68 36 14 40-24 60 50v28z"/>
<path fill="#744a96" d="M1180 420l96-88 24 8 70-124 40 34 34-14 74 98 82 40v60h-420z"/>
<path fill="#f08f8a" stroke="none" d="M1369 219l-66 118 28-14 12 26 22-52 14 20 12-62z"/>
<path fill="#5d3d84" d="M540 436l50-30 70 14 72-34 96 36 80 10v24H540z"/></g>
<path fill="#3c3a68" d="M540 430H1600V600H540z"/>
<path fill="url(#rm-lake)" stroke="${INK}" stroke-width="2.5" d="M860 428q180-10 330 0l-30 26q-20 20-90 38 60 30 20 60l-60 60H640q40-40 130-62 100-24 130-58 20-26-40-64z"/>
<g class="art-glint" fill="#ffe08a"><path d="M1006 434h70v4h-70zM984 446h104v4h-104zM1002 459h62v4h-62zM976 473h70v4h-70zM958 488h72v4h-72zM966 505h42v4h-42zM936 522h66v4h-66z"/></g>
<path fill="#3c3a68" d="${forest((x) => 442 + Math.abs(x - 1030) * -.05 + (x > 880 && x < 1180 ? 300 : 0), 34, 11)}"/>
<path fill="#2c3c56" stroke="${INK}" stroke-width="2" d="${forest((x) => x < 1080 ? 476 + (x - 520) * .3 : 560 - (x - 1080) * .25, 62, 29)}"/>
<path fill="#24443f" stroke="${INK}" stroke-width="2" d="${forest((x) => x < 1000 ? 536 + (x - 520) * .22 : 640 - (x - 1000) * .15, 84, 47)}"/>
<path class="art-bird" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" d="M900 190q12-12 20 0 10-12 22-2"/>
</g>

<path fill="url(#rm-wall)" fill-rule="evenodd" d="M0 0H1600V720H0zM560 60V596H1600V60z"/>
<path fill="#1f1332" d="M0 0H1600V22H0z"/>
<path fill="none" stroke="#4f3468" stroke-width="2" opacity=".5" d="M60 22V700M150 22V700M240 22V700M330 22V700M420 22V700M510 22V700"/>

<g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
<path fill="#4b3163" fill-rule="evenodd" d="M536 36H1610V620H536zM566 66V590H846V66zM882 66V590H1262V66zM1298 66V590H1610V66z"/>
<path fill="#6b4a80" d="M846 66h9v524h-9zM1262 66h9v524h-9z"/>
<path fill="#2c1c42" d="M856 300h16v64h-16zM1272 300h16v64h-16z"/>
<path fill="#5a3a70" d="M520 590H1610V622H520z"/></g>
<path fill="none" stroke="#ffab5e" stroke-width="3" d="M568 588V69H844M884 588V69H1260M1300 588V69H1600M524 593H1600"/>

<path fill="url(#rm-floor)" d="M0 706H1600V900H0z"/>
<path fill="#1f1332" stroke="${INK}" stroke-width="3" d="M-5 690H1605V710H-5z"/>
<path stroke="${INK}" stroke-width="2.5" opacity=".65" d="${planks}M0 760H1600M0 828H1600"/>
<g fill="#ff8d58" opacity=".5"><path d="M640 712H860L760 900H470z"/><path d="M905 712H1235L1290 900H820z"/><path d="M1280 712H1500L1680 900H1350z"/></g>

${plant(620, 556, 92, [-62, -34, 40, 66, -12, 14], ['#3b7a5c', '#2d6350', '#4d9068'])}
${plant(1530, 554, 104, [-70, -42, 48, 74, -18, 18], ['#2d6350', '#3b7a5c', '#58996c'])}
${plant(1180, 562, 60, [-52, 50, -22, 24, 0], ['#a8425a', '#4d9068'])}

<g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
<path fill="none" stroke="#2a1a3c" stroke-width="9" stroke-linecap="round" d="M724 610L664 792M724 610L790 792M724 610L732 800"/>
<g transform="rotate(-24 724 600)"><path fill="#c98f3c" d="M640 586h108v28H640z"/><path fill="#e2b25a" d="M748 580h66v40h-66z"/><path fill="#8a5a2c" d="M626 590h16v20h-16zM742 582h10v36h-10z"/><path fill="#ffe0a0" stroke="none" d="M752 586h58v6h-58zM646 591h92v4h-92z"/></g>
<circle cx="724" cy="612" r="9" fill="#8a5a2c"/></g>

<g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
<path fill="#57243f" d="M1376 640q-6-88 62-96l140-10q50 2 50 60v230h-252z"/>
<path fill="#a13a50" d="M1392 650q-6-82 54-88l126-10q40 0 40 50v90z"/><path fill="none" stroke="#c9566a" d="M1420 588q60-20 170-22"/>
<path fill="#c0485a" d="M1366 700q110-26 260-14v52h-260z"/><path fill="#7a2c46" d="M1366 736h260v72h-260z"/>
<path fill="#8c3249" d="M1332 664q6-30 40-24 30 6 28 40v132h-56z"/><path fill="#d05c68" d="M1332 664q6-30 40-24 30 6 28 34-34-16-68-10z"/>
<path fill="#2a1a3c" d="M1352 812h20v34h-20zM1590 808h20v38h-20z"/>
<path fill="#d9a04e" d="M1500 682l110-10 10 90-34-6-12 14-14-16-16 12-12-16-24 8z"/><path fill="none" stroke="#a5662f" d="M1506 700l108-10M1508 722l108-10"/></g>

<circle class="art-lamp" cx="1206" cy="640" r="170" fill="url(#rm-lamp)"/>
<g stroke="${INK}" stroke-width="3" stroke-linejoin="round">
<path fill="#3a2038" d="M884 742h34v110h-34zM1230 742h34v110h-34z"/><path fill="#2a1630" d="M866 736h416v26H866z"/>
<path fill="#a8523f" d="M900 690h348l44 48H856z"/><path fill="#e07a4c" stroke="none" d="M912 694h250l22 40H880z"/>
<path fill="#7c3b34" d="M856 738h436v12H856z"/>

<g transform="translate(1040 712)"><path fill="#6a3146" d="M-92-8L-84-30H84L92-8z"/>
<path fill="#fbe9c6" d="M0-12q-40-20-86-4l8-24q44-14 78 6z"/><path fill="#f3dcb4" d="M0-12q40-20 86-4l-8-24q-44-14-78 6z"/>
<path fill="none" stroke="#a88468" stroke-width="2" d="M-66-28q28-8 54 2M-68-21q28-8 56 2M66-28q-28-8-54 2M68-21q-28-8-56 2"/></g>

<g transform="translate(922 704)"><path fill="#2a2348" d="M-20 6q-4-26 12-30h16q16 4 12 30z"/><path fill="#453a70" d="M-10-32h20v10h-20z"/>
<path fill="#fff0d2" d="M2-30Q-6-90 46-128q-4 24-14 34l8 0q-6 16-18 24l7 1Q18-50 6-28z"/><path fill="none" stroke-width="2" d="M4-28Q8-80 42-122"/></g>

<g transform="translate(1206 700)"><path fill="none" stroke="#2a1a3c" stroke-width="5" d="M-20-66Q0-104 20-66"/><path class="art-flicker" fill="#ffdf82" d="M-20-60h40l5 52h-50z"/><path fill="#ff9d42" stroke="none" d="M0-14q-13-12 0-34 13 22 0 34z"/>
<path fill="#4a3050" d="M-26-68h52v11h-52zM-28-10h56v13h-56z"/><path fill="none" d="M-9-57L-11-10M9-57L11-10"/></g>

<g transform="translate(1122 726)"><circle r="17" fill="#ffc98a" fill-opacity=".55" stroke="#e2b25a" stroke-width="6"/><path stroke="#7c4a2c" stroke-width="8" stroke-linecap="round" d="M13 11l24 11"/></g>
</g>

<g stroke="${INK}" stroke-width="3" stroke-linejoin="round">${book(1010, 826, 150, '#2f6e6c')}${book(1022, 804, 126, '#a13a50')}${book(1004, 782, 138, '#c98f3c')}</g>
<g fill="#ffd9a0"><circle class="art-mote" cx="760" cy="520" r="2.5"/><circle class="art-mote" style="animation-delay:-3s" cx="980" cy="600" r="2"/><circle class="art-mote" style="animation-delay:-5s" cx="1130" cy="480" r="2.5"/><circle class="art-mote" style="animation-delay:-7s" cx="1390" cy="540" r="2"/><circle class="art-mote" style="animation-delay:-2s" cx="860" cy="660" r="2"/></g>
</svg>`;
