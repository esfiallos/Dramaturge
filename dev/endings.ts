// dev/endings.ts — finales de la historia y sus reglas: se guardan en public/endings.json.

import type { Rule } from '../src/core/conditions.ts';
import type { EndingData } from '../src/core/endings.ts';
import type { ComparisonOp } from '../src/core/parser/Instruction.ts';
import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { buildMap, editorLink, factOf, type StoryMap } from './branches/map.ts';
import { idFrom } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { askable, factLabel, isNumeric, OPERATORS, ruleFor, tryEnding, valueLabel, watched, whenText } from './endings/rules.ts';
import { loadProject, loadScripts, openEndings, openSceneList, ProjectError, saveEndings } from './project.ts';
import { editItem, moveItem } from './shared/list.ts';
import { sceneField } from './scenes/picker.ts';
import { mergeScenes, type SceneInfo } from './scenes/rules.ts';
import { toast } from './shared/shell.js';

const byId = (id: string) => document.getElementById(id)!;

let scripts: Awaited<ReturnType<typeof loadScripts>>;
let sceneList: SceneInfo[] = [];
let images: string[] = [];
let endings: EndingData[] = [];
let version: string | null = null;
let current: string | null = null;
let map: StoryMap;
/** Lo que se está probando en «¿Qué final saldría?». */
const trial: Record<string, string> = {};

async function reload(): Promise<void> {
    const [files, saved, named, project] = await Promise.all([loadScripts(), openEndings(), openSceneList(), loadProject()]);
    images = project.images.filter((image) => /^(cg|bg)\//.test(image));
    scripts = files;
    sceneList = mergeScenes(files.scenes.map(({ scene }) => scene), named.scenes);
    ({ endings, version } = saved);
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function change(edit: (endings: EndingData[]) => EndingData[], message: string, select?: string): void {
    queue = queue.then(async () => {
        const next = edit(endings);
        try {
            ({ version } = await saveEndings(next, version));
            endings = next;
            if (select) current = select;
            toast(message);
            render();
        } catch (error) {
            const conflict = error instanceof ProjectError && error.status === 409;
            toast(conflict ? 'Los finales cambiaron en otra ventana. Ya están al día: repite el cambio.' : (error as Error).message, true);
            await reload().catch(render);
        }
    });
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    // Al volver a dibujar no se pierde dónde estaba el teclado.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    map = buildMap({ start: NOVEL.startScene, ...scripts, titles: [], moments: [], endings });
    if (!endings.some(({ id }) => id === current)) current = endings[0]?.id ?? null;
    byId('ending-count').textContent = endings.length === 1 ? '1 final' : `${endings.length} finales`;

    byId('title-list').replaceChildren(...(endings.length ? endings.map(row)
        : [h('p', { class: 'blank' }, 'Todavía no hay finales.')]));
    const selected = endings.find(({ id }) => id === current);
    byId('title-form').replaceChildren(...(selected ? fields(selected) : [h('p', { class: 'blank' }, 'Crea un final para empezar.')]));
    drawTryout();
    if (focused) document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
}

function row(item: EndingData, index: number): HTMLElement {
    const problems = map.endingProblems.get(item.id)!;
    const move = (step: -1 | 1, label: string, disabled: boolean) => h('button', {
        type: 'button', html: icon(step < 0 ? 'up' : 'down'), title: label, 'aria-label': `${label} ${item.name}`, disabled, 'data-focus': `${step}:${item.id}`,
        on: { click: () => change((all) => moveItem(all, item.id, step), 'Orden guardado') },
    });
    return h('div', { class: `version${item.id === current ? ' is-current' : ''}` },
        h('button', {
            type: 'button', class: 'version__open', 'aria-current': item.id === current ? 'true' : null, 'data-focus': `open:${item.id}`,
            on: { click: () => { current = item.id; render(); } },
        },
            h('strong', {}, item.name), h('small', {}, whenText(item)),
            problems.length ? h('small', { class: 'version__warning' }, problems.length === 1 ? '1 aviso' : `${problems.length} avisos`) : null),
        h('span', { class: 'version__order' },
            move(-1, 'Subir', index === 0), move(1, 'Bajar', index === endings.length - 1)));
}

/** `value` aunque ya no exista: se enseña y se avisa, no se pierde. */
function choice(key: string, label: string, none: string | null, options: [value: string, label: string][], value: string, pick: (value: string) => void): HTMLElement {
    const missing = value && !options.some(([option]) => option === value);
    const select = h('select', { 'data-focus': key },
        none === null ? null : h('option', { value: '' }, none),
        ...(missing ? [h('option', { value }, `${value} (no existe)`)] : []),
        ...options.map(([option, name]) => h('option', { value: option }, name)));
    select.value = value;
    select.addEventListener('change', () => pick(select.value));
    return h('label', { class: 'field' }, label, select);
}

function number(key: string, label: string, value: string, pick: (value: string) => void, event: 'change' | 'input' = 'change'): HTMLElement {
    const input = h('input', { type: 'number', step: 'any', value, 'data-focus': key });
    input.addEventListener(event, () => {
        if (input.value) pick(input.value);
        else if (event === 'change') input.value = value;
    });
    return h('label', { class: 'field' }, label, input);
}

function written(key: string, label: string, value = '', save: (value: string | undefined) => void, rows = 0): HTMLElement {
    const input = rows ? h('textarea', { rows, 'data-focus': key }) : h('input', { autocomplete: 'off', 'data-focus': key });
    input.value = value;
    input.addEventListener('change', () => save(input.value.trim() || undefined));
    return h('label', { class: 'field' }, label, input);
}

function fields(item: EndingData): HTMLElement[] {
    const save = (changes: Partial<EndingData>) => change((all) => editItem(all, item.id, changes), 'Final guardado');
    const { when = [] } = item;
    const saveRules = (rules: Rule[]) => save({ when: rules.length ? rules : undefined });

    const name = h('input', { value: item.name, autocomplete: 'off', 'data-focus': 'name' });
    name.addEventListener('change', () => {
        const value = name.value.trim();
        if (!value) {
            name.value = item.name;
            return toast('Un final necesita un nombre', true);
        }
        if (value !== item.name) save({ name: value });
    });
    const problems = map.endingProblems.get(item.id)!;

    return [
        ...(problems.length ? [h('ul', { class: 'title__problems' }, ...problems.map((problem) => h('li', {}, problem)))] : []),
        h('label', { class: 'field' }, 'Nombre: el jugador lo lee al terminar', name),
        sceneField('scene', 'Escena que lo cuenta', sceneList, item.scene ?? '', {}, (scene) => save({ scene })),
        ...(item.scene && scripts.scenes.some(({ scene }) => scene === item.scene)
            ? [h('a', { class: 'btn', href: editorLink(item.scene), html: `${icon('pen')}Abrir el guion` })] : []),
        h('h3', {}, 'Cuándo sale'),
        h('p', { class: 'muted' }, when.length ? 'Tienen que cumplirse todas.' : 'Sin reglas: sale si no lo hizo ninguno de los anteriores.'),
        h('div', { class: 'rules' },
            ...when.map((rule, index) => ruleRow(rule, index,
                (next) => saveRules(when.map((other, at) => (at === index ? next : other))),
                () => saveRules(when.filter((_, at) => at !== index)))),
            h('button', { type: 'button', class: 'btn', html: `${icon('plus')}Añadir regla`, 'data-focus': 'add', on: { click: () => saveRules([...when, ruleFor('score', [])]) } })),
        h('h3', {}, 'En la galería'),
        h('p', { class: 'muted' }, 'Hasta llegar a él, el jugador ve un «?» y la pista. El nombre no se adelanta.'),
        written('hint', 'Pista (opcional)', item.hint, (hint) => save({ hint })),
        choice('image', 'Imagen', 'Sin imagen', images.map((image) => [image, image]), item.image ?? '', (image) => save({ image: image || undefined })),
        written('text', 'Lo que se lee al verlo (opcional)', item.text, (text) => save({ text }), 3),
        h('p', { class: 'muted' }, `Para probarlo sin cumplir sus reglas, escribe «ending ${item.id}» en el guion.`),
        h('button', { type: 'button', class: 'btn btn--danger', html: `${icon('trash')}Eliminar final`, on: { click: () => remove(item) } }),
    ];
}

function ruleRow(rule: Rule, index: number, save: (rule: Rule) => void, drop: () => void): HTMLElement {
    const facts = askable(map.facts);
    const id = factOf(rule);
    const values = facts.find((fact) => fact.id === id)?.values ?? [];
    const row = h('div', { class: 'rule' },
        choice(`fact:${index}`, 'Dato', null, facts.map((fact) => [fact.id, factLabel(fact.id)]), id,
            (picked) => save(ruleFor(picked, facts.find((fact) => fact.id === picked)!.values))));
    if (rule.type !== 'IF_INVENTORY') {
        const numeric = isNumeric([...values, rule.value]);
        const setValue = (value: string) => save({ ...rule, value });
        row.append(
            choice(`op:${index}`, 'Comparación', null, numeric ? OPERATORS : OPERATORS.slice(0, 2), rule.op, (op) => save({ ...rule, op: op as ComparisonOp })),
            numeric ? number(`value:${index}`, id === 'score' ? `Puntos (hay ${map.points})` : 'Valor', rule.value, setValue)
                : choice(`value:${index}`, 'Valor', null, values.map((value) => [value, valueLabel(value)]), rule.value, setValue));
    }
    row.append(h('button', { type: 'button', class: 'btn btn--icon', html: icon('close'), title: 'Quitar regla', 'aria-label': `Quitar la regla ${index + 1}`, on: { click: drop } }));
    return row;
}

// ─── Probar las reglas ────────────────────────────────────────────────────────

function drawTryout(): void {
    const known = new Map(askable(map.facts).map(({ id, values }) => [id, values]));
    const verdict = h('div', { role: 'status' });
    const judge = () => {
        const ending = tryEnding(endings, trial);
        verdict.className = `verdict${ending ? '' : ' is-none'}`;
        verdict.replaceChildren(h('strong', {}, ending?.name ?? 'Ninguno'),
            ending ? whenText(ending) : 'La historia seguiría por donde iba.');
    };
    const set = (id: string) => (value: string) => { trial[id] = value; judge(); };
    const inputs = watched(endings).map((id) => {
        // También los valores que pide alguna regla, aunque ningún guion los ponga.
        const asked = endings.flatMap(({ when = [] }) => when).flatMap((rule) => (rule.type === 'IF_FLAG' && factOf(rule) === id ? [rule.value] : []));
        const values = [...new Set([...known.get(id) ?? [], ...asked])];
        if (id.startsWith('item:')) return choice(`try:${id}`, factLabel(id), 'No', [['true', 'Sí']], trial[id] ?? '', set(id));
        return isNumeric(values) ? number(`try:${id}`, factLabel(id), trial[id] ??= '0', set(id), 'input')
            : choice(`try:${id}`, factLabel(id), 'Sin decidir', values.map((value) => [value, valueLabel(value)]), trial[id] ?? '', set(id));
    });
    judge();
    byId('tryout').replaceChildren(
        ...(endings.length ? [verdict] : []),
        h('p', { class: 'muted' }, inputs.length ? 'Cambia los datos de la partida para ver qué final toca. Solo es una prueba: no guarda nada.'
            : 'Añade reglas a un final para probarlas aquí.'),
        ...inputs);
}

// ─── Crear y eliminar ─────────────────────────────────────────────────────────

async function create(): Promise<void> {
    const answer = await ask({
        title: 'Nuevo final', message: 'Va delante de los que salen siempre. Después elige su escena y sus reglas.',
        input: { label: 'Nombre', value: '', validate: (value) => (idFrom(value, []) ? null : 'Escribe un nombre, con alguna letra o número.') },
        actions: [{ value: 'ok', label: 'Crear final' }],
    });
    if (!answer) return;
    const name = answer.text.trim();
    const id = idFrom(name, endings.map((item) => item.id));
    change((all) => {
        const open = all.findIndex(({ when }) => !when?.length);
        // Con una regla de partida: si no, taparía al que sale siempre.
        return open < 0 ? [...all, { id, name }] : all.toSpliced(open, 0, { id, name, when: [ruleFor('score', [])] });
    }, `${name} creado`, id);
}

async function remove({ id, name }: EndingData): Promise<void> {
    const answer = await ask({
        title: `¿Eliminar ${name}?`, message: 'Su escena no se borra.',
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (answer) change((all) => all.filter((item) => item.id !== id), `${name} eliminado`);
}

byId('btn-new').addEventListener('click', create);
// Al volver, por si los guiones cambiaron. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement?.matches('input, select, textarea') || document.querySelector('dialog[open]')) return;
    queue = queue.then(reload).catch(() => {});
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
