// dev/branches.ts — mapa de la historia: escenas, elecciones y lo que recuerda cada una.

import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { icon, type IconName } from '../src/ui/icons.ts';
import { buildMap, editorLink, type Decision, type Path, type Ref, type SceneNode, type StoryMap } from './branches/map.ts';
import { loadScripts, openEndings, openSceneList, openStory, openTitles } from './project.ts';
import { sceneName, type SceneInfo } from './scenes/rules.ts';
import { toast } from './shared/shell.js';

const byId = (id: string) => document.getElementById(id)!;
const KINDS: Record<Decision['kind'], { icon: IconName; one: string; many: string }> = {
    choice: { icon: 'choice', one: 'elección', many: 'elecciones' },
    puzzle: { icon: 'puzzle', one: 'acertijo', many: 'acertijos' },
    if:     { icon: 'branch', one: 'condición', many: 'condiciones' },
};
const SVG = 'http://www.w3.org/2000/svg';

let map: StoryMap;
let named: SceneInfo[] = [];
const nameOf = (scene: string) => sceneName(named, scene);
let current: string | null = null;
const arrows = document.createElementNS(SVG, 'svg');
arrows.setAttribute('class', 'map__arrows');
arrows.setAttribute('aria-hidden', 'true');

async function reload(): Promise<void> {
    const [{ scenes, puzzles }, { titles }, { moments }, { endings }, list] = await Promise.all([loadScripts(), openTitles(), openStory(), openEndings(), openSceneList()]);
    named = list.scenes;
    map = buildMap({ start: NOVEL.startScene, scenes, puzzles, titles, moments, endings });
    render();
}

function render(): void {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.scene;
    if (!current || !map.nodes.has(current)) current = map.main[0]?.[0] ?? map.loose[0]?.[0] ?? null;
    const scenes = [...map.nodes.values()].filter(({ missing }) => !missing);
    const choices = scenes.flatMap(({ decisions }) => decisions).filter(({ kind }) => kind === 'choice').length;
    byId('branch-count').textContent = `${count(scenes.length, 'escena', 'escenas')} · ${count(choices, 'elección', 'elecciones')} · ${map.warnings.length ? count(map.warnings.length, 'aviso', 'avisos') : 'sin avisos'}`;

    const inner = h('div', { class: 'map__inner' },
        lane(map.main, null), lane(map.loose, map.main.length ? 'Sin conexión con el principio' : null));
    inner.prepend(arrows);
    byId('map').replaceChildren(scenes.length ? inner : h('p', { class: 'blank' }, 'Todavía no hay escenas. Crea una en Guion.'));
    drawWarnings();
    drawFacts();
    drawDetail();
    drawArrows();
    if (focused) document.querySelector<HTMLElement>(`[data-scene="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

const count = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;

// ─── Mapa ─────────────────────────────────────────────────────────────────────

function lane(columns: string[][], title: string | null): HTMLElement | null {
    if (!columns.length) return null;
    return h('div', { class: 'map__lane' }, title ? h('h3', {}, title) : null,
        h('div', { class: 'map__columns' }, ...columns.map((scenes) =>
            h('div', { class: 'map__column' }, ...scenes.map((scene) => card(map.nodes.get(scene)!))))));
}

function card(node: SceneNode): HTMLElement {
    const { scene, exits, acts, endings, decisions, warnings, missing } = node;
    if (missing) {
        return h('div', { class: 'node is-missing', 'data-scene': scene }, h('span', { class: 'node__head' }, h('strong', {}, scene), h('small', {}, 'No existe')));
    }
    const tally = (['choice', 'puzzle', 'if'] as const).map((kind) => {
        const amount = decisions.filter((decision) => decision.kind === kind).length;
        return amount ? h('span', { class: 'tag', html: `${icon(KINDS[kind].icon)}${count(amount, KINDS[kind].one, KINDS[kind].many)}` }) : null;
    });
    return h('button', {
        type: 'button', class: `node${scene === NOVEL.startScene ? ' is-start' : ''}`, 'data-scene': scene,
        'aria-current': scene === current ? 'true' : null, on: { click: () => select(scene) },
    },
        h('span', { class: 'node__head' },
            h('strong', {}, nameOf(scene)), h('small', {}, scene === NOVEL.startScene ? `${scene} · empieza aquí` : scene),
            h('span', { class: 'node__tally' },
                ...acts.map((act) => h('span', { class: 'tag tag--act' }, act)), ...tally,
                ...endings.map((name) => h('span', { class: 'tag', html: icon('flag') }, `Final «${name}»`)),
                exits.length || endings.length ? null : h('span', { class: 'tag' }, 'Termina aquí'),
                warnings.length ? h('span', { class: 'tag tag--warning' }, count(warnings.length, 'aviso', 'avisos')) : null)),
        ...exits.map(({ label }) => h('span', { class: 'node__exit' }, label)));
}

function select(scene: string): void {
    current = scene;
    for (const node of document.querySelectorAll<HTMLElement>('button[data-scene]')) {
        if (node.dataset.scene === scene) node.setAttribute('aria-current', 'true');
        else node.removeAttribute('aria-current');
    }
    drawDetail();
    drawArrows();
}

/** De cada salida, en el borde derecho de su escena, a la escena a la que va. */
function drawArrows(): void {
    const inner = arrows.parentElement;
    if (!inner) return;
    const base = inner.getBoundingClientRect();
    const cards = new Map([...inner.querySelectorAll<HTMLElement>('[data-scene]')].map((element) => [element.dataset.scene!, element]));
    const paths = [...map.nodes.values()].flatMap(({ scene, exits }) => exits.map(({ to }, index) => {
        const from = cards.get(scene)!.querySelectorAll('.node__exit')[index].getBoundingClientRect();
        const target = cards.get(to)!.getBoundingClientRect();
        const [x1, y1] = [from.right - base.left, from.top + from.height / 2 - base.top];
        const [x2, y2] = [target.left - base.left - 3, target.top - base.top + 26];
        const reach = Math.max(48, Math.abs(x2 - x1) / 2);
        const state = map.nodes.get(to)!.missing ? 'is-broken' : scene === current || to === current ? 'is-active' : '';
        return `<path class="${state}" marker-end="url(#arrow)" d="M${x1} ${y1}C${x1 + reach} ${y1} ${x2 - reach} ${y2} ${x2} ${y2}"/>`;
    }));
    arrows.innerHTML = `<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>${paths.join('')}`;
}

// ─── Escena elegida ───────────────────────────────────────────────────────────

const open = (scene: string, line: number, label = 'Abrir') => h('a', { href: editorLink(scene, line), 'aria-label': `${label}: ${scene}, línea ${line}` }, label);
const refs = (list: Ref[], none: string) => (list.length
    ? h('ul', { class: 'refs' }, ...list.map(({ label, href }) => h('li', {}, h('a', { href }, label)))) : h('span', { class: 'muted' }, none));
const factById = (id: string | null) => map.facts.find((fact) => fact.id === id);

function drawDetail(): void {
    const node = current ? map.nodes.get(current) : undefined;
    if (!node) return byId('detail').replaceChildren(h('p', { class: 'blank' }, 'Elige una escena para ver sus decisiones.'));
    const { scene, decisions, warnings } = node;
    byId('detail').replaceChildren(
        h('div', { class: 'detail__head' },
            h('h2', {}, nameOf(scene)),
            warnings.length ? h('ul', { class: 'detail__problems' }, ...warnings.map(({ line, text }) => h('li', {}, line > 1 ? `Línea ${line}. ${text}` : text))) : null,
            h('a', { class: 'btn', href: editorLink(scene), html: `${icon('pen')}Abrir el guion` })),
        ...(decisions.length ? decisions.map((decision) => decisionBlock(scene, decision))
            : [h('p', { class: 'blank' }, 'Nada que decidir: ocurre siempre igual.')]));
    byId('detail').scrollTop = 0;
}

function decisionBlock(scene: string, { kind, title, line, paths, fact: id }: Decision): HTMLElement {
    const fact = factById(id);
    return h('div', { class: 'decision' },
        h('h3', { html: icon(KINDS[kind].icon) }, h('span', {}, title), open(scene, line)),
        kind === 'if' && fact ? h('div', {}, h('p', { class: 'muted' }, 'Lo decide:'), refs(fact.sets, 'Nadie todavía')) : null,
        kind === 'puzzle' && fact ? h('div', {}, h('p', { class: 'muted' }, 'Acertar o fallar se mira en:'), refs(fact.uses, 'Ningún sitio')) : null,
        ...paths.map((path) => pathBlock(scene, path)));
}

function pathBlock(scene: string, { label, condition, changes, goesTo }: Path): HTMLElement {
    const effects = changes.map(({ fact, text }) => {
        const uses = factById(fact)?.uses ?? [];
        return h('li', {}, `${text}. `, h('span', { class: 'muted' }, uses.length ? 'Se mira en ' : 'No se mira en ningún sitio.'),
            ...uses.flatMap(({ label: where, href }, index) => [index ? ', ' : '', h('a', { href }, where.replace(`${scene}, `, ''))]));
    });
    return h('div', { class: 'path' },
        h('strong', {}, label), condition ? h('p', { class: 'muted' }, `Solo si ${condition}`) : null,
        effects.length || goesTo.length
            ? h('ul', {}, ...effects, ...goesTo.map((to) => h('li', {}, `Va a ${map.nodes.get(to)!.missing ? to : nameOf(to)}`)))
            : h('p', { class: 'muted' }, 'No cambia nada más adelante.'));
}

// ─── Avisos y datos ───────────────────────────────────────────────────────────

function drawWarnings(): void {
    byId('warnings').replaceChildren(...(map.warnings.length
        ? map.warnings.map(({ scene, line, text, href }) => h('a', { href: href ?? editorLink(scene, line) }, text, h('small', {}, line > 1 ? `${scene}, línea ${line}` : scene)))
        : [h('p', { class: 'blank' }, 'Todo encaja: se llega a todas las escenas y cada dato sirve para algo.')]));
}

function drawFacts(): void {
    const names = { flag: 'Marca', item: 'Objeto', score: 'Puntos de los acertijos' };
    byId('facts').replaceChildren(map.facts.length
        ? h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Dato'), h('th', {}, 'Cambia en'), h('th', {}, 'Se mira en'))),
            h('tbody', {}, ...map.facts.map(({ kind, name, values, sets, uses }) => h('tr', {},
                h('th', {}, name, h('small', {}, values.length ? `${names[kind]}: ${values.join(', ')}` : names[kind])),
                h('td', {}, refs(sets, 'Ningún sitio')), h('td', {}, refs(uses, 'Ningún sitio'))))))
        : h('p', { class: 'blank' }, 'La historia aún no recuerda nada.'));
}

new ResizeObserver(drawArrows).observe(byId('map'));
void document.fonts.ready.then(() => map && drawArrows());
// Al volver del guion, el mapa se pone al día.
addEventListener('focus', () => reload().catch(() => {}));
await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
