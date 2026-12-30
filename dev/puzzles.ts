// dev/puzzles.ts — arranque del editor de acertijos: une lista, fichas, vista previa, revisión y guardado.

import '../src/extensions/index.ts';
import { createPuzzle, TEMPLATES } from '../src/modules/puzzle/catalog.ts';
import { PUZZLE_ID } from '../src/modules/puzzle/load.ts';
import type { PuzzleFile } from '../src/modules/puzzle/types.ts';
import { validatePuzzle } from '../src/modules/puzzle/validate.ts';
import { h } from '../src/ui/dom.ts';
import { ask } from './editor/dialog.ts';
import { deletePuzzle, loadProject, openPuzzle, type Project, ProjectError, puzzleUses, savePuzzle } from './project.ts';
import { review, serialize } from './puzzles/file.ts';
import { createForm } from './puzzles/form.ts';
import { toast } from './shared/shell.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const DRAFT = 'puzzle_draft';

/** `version`: null si aún no está en el disco. `saved`: lo último guardado, para saber si hay cambios. */
interface Open { id: string; version: string | null; saved: string; puzzle: PuzzleFile }

let project: Project;
let open: Open | null = null;
const isDirty = () => open !== null && serialize(open.puzzle) !== open.saved;

// ─── Cambios, revisión y vista previa ─────────────────────────────────────────

const form = createForm(byId('form'), changed);
const preview = byId<HTMLIFrameElement>('preview');
let timer: number;

function changed() {
    showStatus();
    clearTimeout(timer);
    timer = window.setTimeout(refresh, 300);
}

function refresh() {
    if (!open) return;
    localStorage.setItem(DRAFT, JSON.stringify(open));
    const { id, puzzle } = open;
    const problems = review(puzzle, project);
    const errors = problems.filter(({ severity }) => severity === 'error');
    form.showProblems(problems);

    byId('review-count').textContent = problems.length === 0 ? 'Todo en orden' : problems.length === 1 ? '1 aviso' : `${problems.length} avisos`;
    byId('review').replaceChildren(...(problems.length ? problems.map(({ severity, message, at }) =>
        h('button', { type: 'button', class: `diag diag--${severity}`, on: { click: () => form.goTo(at) } }, message))
        : [h('p', { class: 'blank' }, 'Listo para usarlo en el guion.')]));

    // Una pieza a medias no se dibuja; sin respuesta no hay nada que jugar.
    const waiting = errors.filter(({ at }) => !at.startsWith('pieces.')).map(({ message }) => message).join(' ');
    const playable = { ...puzzle, id, pieces: puzzle.pieces.filter((_, i) => !errors.some(({ at }) => at === `pieces.${i}`)) };
    preview.contentWindow?.postMessage({ puzzle: JSON.parse(JSON.stringify(playable)), waiting: waiting || null }, location.origin);
}
addEventListener('message', ({ data, origin }) => {
    if (origin === location.origin && data === 'puzzle-preview-ready') refresh();
});

const tryButton = byId('btn-try');
function setLarge(large: boolean) {
    byId('try').classList.toggle('try--large', large);
    tryButton.lastChild!.textContent = large ? 'Volver al editor' : 'Probar en grande';
    refresh(); // empieza de cero
    if (large) preview.focus();
}
tryButton.addEventListener('click', () => setLarge(!byId('try').classList.contains('try--large')));

// ─── Lista y estado ───────────────────────────────────────────────────────────

function showStatus() {
    byId('actions').hidden = !open;
    const dirty = isDirty();
    byId('puzzle-id').textContent = open?.id ?? '';
    byId('status').textContent = !open ? '' : open.version === null ? 'Sin guardar todavía' : dirty ? 'Cambios sin guardar' : 'Guardado';
    byId('btn-save').classList.toggle('btn--primary', dirty);
    document.title = `${dirty ? '• ' : ''}${open?.id ?? 'Acertijos'} · Dramaturge`;
}

function showList() {
    const puzzles = [...project.puzzles];
    if (open?.version === null) puzzles.push({ id: open.id, title: open.puzzle.title || 'Nuevo' });
    byId('puzzle-list').replaceChildren(...puzzles.map(({ id, title, required }) => h('li', {},
        h('button', { type: 'button', 'aria-current': id === open?.id && 'true', on: { click: () => id !== open?.id && load(id) } },
            h('strong', {}, id), h('span', {}, title || 'Sin título'), required ? h('small', { class: 'story-tag' }, 'De historia') : null))));
    if (!puzzles.length) byId('puzzle-list').replaceChildren(h('li', { class: 'blank' }, 'Todavía no hay ninguno.'));
}

function show(next: Open | null) {
    open = next;
    if (open) {
        form.show(open.puzzle, project);
        refresh();
    } else {
        localStorage.removeItem(DRAFT);
        byId('form').replaceChildren(h('p', { class: 'blank' }, 'Elige un acertijo de la lista o crea uno nuevo.'));
        byId('review').replaceChildren();
        byId('review-count').textContent = '';
        preview.contentWindow?.postMessage({ puzzle: {}, waiting: 'Aquí se verá el acertijo.' }, location.origin);
    }
    history.replaceState(null, '', open ? `?id=${open.id}` : location.pathname);
    showStatus();
    showList();
}

// ─── Archivos ─────────────────────────────────────────────────────────────────

async function canLeave(): Promise<boolean> {
    if (!isDirty()) return true;
    const answer = await ask({
        title: 'Hay cambios sin guardar', message: `¿Qué hago con los cambios de ${open!.id}?`,
        actions: [{ value: 'discard', label: 'Descartarlos', danger: true }, { value: 'save', label: 'Guardar y seguir' }],
    });
    return answer?.action === 'discard' || (answer?.action === 'save' && await save());
}

async function readFile(id: string): Promise<Open> {
    const { text, version } = await openPuzzle(id);
    const puzzle: PuzzleFile = JSON.parse(text);
    // Las fichas necesitan una estructura completa; el contenido puede estar a medias.
    const broken = !Array.isArray(puzzle?.pieces) || validatePuzzle(puzzle).some(({ message }) => /desconocida|cómo se responde/.test(message));
    if (broken) throw new Error(`${id}.json no tiene la forma de un acertijo. Corrígelo a mano en public/puzzles/.`);
    return { id, version, puzzle, saved: serialize(puzzle) };
}

async function load(id: string) {
    if (!await canLeave()) return;
    try {
        show(await readFile(id));
    } catch (error) {
        toast((error as Error).message, true);
    }
}

function nextId(): string {
    const used = project.puzzles.map(({ id }) => Number(/^P(\d+)$/.exec(id)?.[1] ?? 0));
    return `P${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
}

const askId = async (title: string, message: string) => (await ask({
    title, message,
    input: {
        label: 'ID, para nombrarlo en el guion', value: nextId(),
        validate: (value) => !PUZZLE_ID.test(value) ? 'Usa letras sin tilde, números y _. Ejemplo: P04'
            // En Windows P01 y p01 son el mismo archivo.
            : project.puzzles.some(({ id }) => id.toLowerCase() === value.toLowerCase()) ? 'Ya existe un acertijo con ese ID.' : null,
    },
    actions: [{ value: 'ok', label: 'Crear' }],
}))?.text ?? null;

/** Elige una plantilla; null si se cancela. */
function askTemplate(): Promise<(typeof TEMPLATES)[number] | null> {
    const dialog = h('dialog', {}, h('h2', {}, '¿Qué tipo de acertijo?'),
        h('div', { class: 'dialog__body templates' }, ...TEMPLATES.map((template) =>
            h('button', { type: 'button', on: { click: () => dialog.close(template.id) } }, h('strong', {}, template.label), template.help))),
        h('div', { class: 'dialog__actions' }, h('button', { type: 'button', class: 'btn', on: { click: () => dialog.close('') } }, 'Cancelar')));
    document.body.append(dialog);
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(TEMPLATES.find(({ id }) => id === dialog.returnValue) ?? null);
    }));
}

async function create() {
    if (!await canLeave()) return;
    const template = await askTemplate();
    const id = template && await askId(`Nuevo: ${template.label}`, 'Podrás añadir o quitar piezas, y cambiar la forma de responder.');
    if (template && id) show({ id, version: null, saved: '', puzzle: createPuzzle(template) });
}

async function duplicate() {
    if (!await canLeave()) return;
    const id = await askId(`Duplicar ${open!.id}`, 'La copia es independiente del original.');
    if (id) show({ id, version: null, saved: '', puzzle: structuredClone(open!.puzzle) });
}

let saving = false;
async function save(): Promise<boolean> {
    if (!open || saving) return false;
    const current = open;
    const text = serialize(current.puzzle);
    saving = true;
    try {
        let result: { version: string };
        try {
            result = await savePuzzle(current.id, text, current.version);
        } catch (error) {
            if (!(error instanceof ProjectError) || error.status !== 409) throw error;
            const answer = await ask({
                title: 'El archivo cambió fuera del editor',
                message: `${current.id}.json no es el que abriste. Si lo sobrescribes, se pierde lo que tenga ahora.`,
                actions: [{ value: 'overwrite', label: 'Sobrescribir', danger: true }, { value: 'reload', label: 'Abrir el del disco' }],
            });
            if (answer?.action === 'reload') show(await readFile(current.id));
            if (answer?.action !== 'overwrite') return false;
            result = await savePuzzle(current.id, text, error.data.version ?? null);
        }
        Object.assign(current, { version: result.version, saved: text });
        await refreshProject();
        refresh();
        toast(`Guardado en public/puzzles/${current.id}.json`);
        return true;
    } catch (error) {
        toast((error as Error).message, true);
        return false;
    } finally {
        saving = false;
    }
}

async function remove() {
    const { id, version } = open!;
    try {
        const scenes = version === null ? [] : await puzzleUses(id);
        const answer = await ask({
            title: `¿Borrar ${id}?`,
            message: `${scenes.length ? `Lo usan estas escenas, que dejarán de encontrarlo: ${scenes.join(', ')}. ` : 'Ninguna escena lo usa. '}No se puede deshacer.`,
            actions: [{ value: 'delete', label: 'Borrar', danger: true }],
        });
        if (!answer) return;
        if (version !== null) await deletePuzzle(id, version);
        show(null);
        await refreshProject();
        toast(`${id} borrado`);
    } catch (error) {
        toast((error as Error).message, true);
    }
}

byId('btn-new').addEventListener('click', create);
byId('btn-duplicate').addEventListener('click', duplicate);
byId('btn-delete').addEventListener('click', remove);
byId('btn-save').addEventListener('click', save);
document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
});
addEventListener('beforeunload', () => { if (open) localStorage.setItem(DRAFT, JSON.stringify(open)); });

// ─── Inicio ───────────────────────────────────────────────────────────────────

async function refreshProject() {
    const next = await loadProject();
    // Las fichas abiertas conservan su referencia al proyecto.
    if (project) Object.assign(project, next);
    else project = next;
    showStatus();
    showList();
}

try {
    await refreshProject();
    const query = new URLSearchParams(location.search);
    const draft: Open | null = JSON.parse(localStorage.getItem(DRAFT) ?? 'null');
    if (draft) open = draft;
    // Lo que se dejó a medias se recupera; si no había cambios, se lee del disco.
    if (draft && isDirty()) show(draft);
    else show(draft?.version ? await readFile(draft.id).catch(() => null) : null);
    const wanted = query.get('id');
    if (wanted && wanted !== open?.id) await load(wanted);
    if (query.has('new')) await create();
} catch (error) {
    toast(`No se pudo leer el proyecto: ${(error as Error).message}`, true);
}
// Al volver de Personajes, o tras añadir imágenes, las listas se ponen al día.
addEventListener('focus', () => refreshProject().catch(() => {}));
