// dev/editor.ts — arranque del editor de guiones: une documento, ficha, archivos y vista previa.

import { checkContent } from '../src/core/lang/content.ts';
import { formatScript } from '../src/core/lang/format.ts';
import { plainText } from '../src/core/markup.ts';
import { KParser, type Diagnostic } from '../src/core/parser/Parser.ts';
import { sceneLabel } from '../src/ui/sceneLabel.ts';
import { createCast, createCastStrip } from './editor/cast.ts';
import { createScriptEditor, type Mode } from './editor/document.ts';
import { createFiles } from './editor/files.ts';
import { createInspector } from './editor/inspector.ts';
import { menuButton, mountInsertBar } from './editor/toolbar.ts';
import { loadProject, type Project } from './project.ts';
import { download, escapeHtml, toast } from './shared/shell.js';
import { createDubbing, STATE_LABELS } from './voices/dubbing.ts';
import { h } from '../src/ui/dom.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const parser = new KParser();
let project: Project | null = null;

// ─── Documento y ficha ────────────────────────────────────────────────────────

let reviewTimer: number;

const editor = createScriptEditor({
    parent: byId('script'),
    text: localStorage.getItem('dan_script') ?? '',
    mode: (localStorage.getItem('dan_mode') as Mode) || 'writing',
    onChange() {
        clearTimeout(reviewTimer);
        reviewTimer = window.setTimeout(() => {
            if (editor.mode() === 'writing') editor.syncCast();
            files.saveDraft();
            review();
        }, 300);
    },
    onSelect: selectionChanged,
    carried,
    onVoice: (...args) => { if (project) dubbing.onVoice(...args); },
    onAddVoice: () => { if (project) dubbing.addVoice(); },
});

/** Si a esta escena se llega sin fundido, cualquiera puede seguir en pantalla. */
function carried(): string[] {
    return project?.continued.includes(files.path()) ? project.actors.map(({ id }) => id) : [];
}

const cast = createCast(editor, () => project!);
const openCast = () => { if (project) cast.open(); };
const strip = createCastStrip(byId('cast-strip'), editor, () => project, openCast);

const inspector = createInspector(byId('inspector'), {
    onChange: (statement, values) => editor.setValues(statement, values),
    onRemove: (statement) => editor.remove(statement),
    onStage: editor.onStage,
    onEnter: editor.addEntrance,
    onCast: openCast,
    statements: editor.statements,
    options: {
        add: editor.addOption, change: editor.setOption, move: editor.moveOption, remove: editor.removeOption,
        open: (option) => editor.goTo(option.line + 1),
    },
    voiceControls(statement) {
        const line = project && dubbing.lineAt(statement.from);
        return line ? h('div', {},
            h('p', { class: 'voice__state', 'data-state': line.state }, line.file ? `${STATE_LABELS.ready}: ${line.file}` : STATE_LABELS[line.state]),
            dubbing.controls(line)) : null;
    },
});
mountInsertBar(byId('insert-bar'), {
    onInsert: editor.insert, onCast: openCast,
    onVoice: () => { if (project) dubbing.addVoice(); },
    onStyle: (style) => { if (!editor.style(style)) toast('Selecciona antes un trozo de diálogo o de narración', true); },
});

function selectionChanged() {
    byId('status-pos').textContent = `Línea ${editor.cursorLine() + 1}`;
    if (project) inspector.show(editor.selected());
}

// ─── Revisión ─────────────────────────────────────────────────────────────────

function review() {
    strip.update();
    const text = editor.text();
    const statements = editor.statements();
    const selected = editor.selected();
    const diagnostics: Diagnostic[] = [
        ...parser.analyze(text).diagnostics,
        ...(project ? checkContent(text, statements, { ...project, carried: carried() }) : []),
    ].sort((a, b) => a.line - b.line || a.column - b.column)
        // Mientras se busca en el menú «/», esa línea aún no es un error.
        .filter(({ line }) => !(selected?.line === line - 1 && text.startsWith('/', selected.from)));
    editor.setProblems(diagnostics);

    const words = statements.reduce((total, { instruction }) =>
        total + ('text' in instruction && instruction.type !== 'COMMENT' ? plainText(instruction.text).split(/\s+/).filter(Boolean).length : 0), 0);
    byId('status-count').textContent = `${words} palabras`;

    const count = diagnostics.length;
    byId('status-errors').textContent = count === 0 ? 'Todo en orden' : count === 1 ? '1 aviso' : `${count} avisos`;
    byId('status-errors').classList.toggle('has-errors', count > 0);

    const format = (message: string) => escapeHtml(message).replace(/`([^`]+)`/g, '<code>$1</code>');
    const list = byId('diagnostics-list');
    list.innerHTML = diagnostics.map(({ severity, line, message, suggestion, absent }, index) => `
        <button type="button" class="diag diag--${severity}">
            <strong>Línea ${line}</strong> ${format(message)}
            ${suggestion ? `<div class="muted">${format(suggestion)}</div>` : ''}
        </button>${absent ? `<button type="button" class="btn diag__fix" data-enter="${index}">Que entre antes</button>` : ''}`).join('') || '<p class="blank">No hay errores en el guion.</p>';
    list.querySelectorAll('.diag').forEach((button, index) =>
        button.addEventListener('click', () => editor.goTo(diagnostics[index].line, diagnostics[index].column)));
    list.querySelectorAll<HTMLElement>('[data-enter]').forEach((button) => button.addEventListener('click', () => {
        const { line, absent } = diagnostics[Number(button.dataset.enter)];
        const statement = editor.statements().find((candidate) => candidate.line === line - 1);
        if (statement) editor.addEntrance(statement, absent!);
    }));
}

// ─── Archivos ─────────────────────────────────────────────────────────────────

const sceneSelect = byId<HTMLSelectElement>('project-scenes');

const files = createFiles({
    getText: editor.text,
    setText(text) { strip.reset(); editor.open(text); },
    onStatus: showStatus,
    onCreated(path) {
        if (project && !project.scenes.includes(path)) project.scenes = [...project.scenes, path].sort();
        listScenes();
    },
    scenes: () => project?.scenes ?? [],
});

function showStatus() {
    const dirty = files.isDirty();
    byId('status-file').textContent = !files.path() ? 'Borrador sin archivo' : dirty ? 'Cambios sin guardar' : 'Guardado';
    byId('btn-save').classList.toggle('btn--primary', dirty);
    if (sceneSelect.value !== files.path()) sceneSelect.value = files.path();
    document.title = `${dirty ? '• ' : ''}${files.path() || 'Guion'} · Dramaturge`;
}

function listScenes() {
    sceneSelect.replaceChildren(
        new Option('Borrador sin archivo', ''),
        ...(project?.scenes ?? []).map((path) => new Option(`${sceneLabel(path)} (${path})`, path)),
    );
    sceneSelect.value = files.path();
}
sceneSelect.addEventListener('change', async () => {
    const path = sceneSelect.value;
    if (path) await files.open(path);
    sceneSelect.value = files.path();
});

/** Deja el guion listo para guardarlo o probarlo. */
function settle() {
    if (editor.mode() === 'writing') editor.syncCast();
    files.saveDraft();
}
const save = () => { settle(); return files.save(); };

const fileInput = byId<HTMLInputElement>('load-file');
fileInput.addEventListener('change', async () => {
    const file = fileInput.files![0];
    fileInput.value = ''; // permite volver a abrir el mismo archivo
    if (file) await files.importText(await file.text());
});
byId('btn-new').addEventListener('click', files.create);
byId('btn-save').addEventListener('click', save);
byId('more').replaceWith(menuButton('Más ▾', [
    { label: 'Abrir un archivo…', help: 'Un .dan de tu ordenador, fuera del proyecto.', run: () => fileInput.click() },
    { label: 'Descargar una copia', run: () => download(`${files.name()}.dan`, editor.text()) },
    { label: 'Ordenar el código', help: 'Sangría y espacios uniformes. No cambia lo que ocurre.', run: tidy },
], 'btn'));


// ─── Doblaje ──────────────────────────────────────────────────────────────────

const dubbing = createDubbing({
    editor, getProject: () => project!, refresh: refreshProject,
    scene: () => ({ path: files.path(), name: files.name() }),
});
dubbing.onPlaying(() => inspector.showVoice());
byId('btn-dub').addEventListener('click', () => { if (project) dubbing.open(); });

function tidy() {
    const text = editor.text();
    const next = formatScript(text, editor.statements());
    if (next !== text) editor.replaceAll(next);
    toast(next === text ? 'Ya estaba ordenado' : 'Código ordenado');
}

// ─── Modo ─────────────────────────────────────────────────────────────────────

const modeButtons = document.querySelectorAll<HTMLButtonElement>('[data-mode-button]');
function setMode(mode: Mode) {
    editor.setMode(mode);
    localStorage.setItem('dan_mode', mode);
    showMode();
}
function showMode() {
    modeButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.modeButton === editor.mode())));
}
modeButtons.forEach((button) => button.addEventListener('click', () => setMode(button.dataset.modeButton as Mode)));

// ─── Vista previa ─────────────────────────────────────────────────────────────

const preview = byId<HTMLIFrameElement>('preview');

/** `line`: por dónde empezar (desde 0). Antes hay que llamar a `settle()`, que puede mover líneas. */
function run(line = 0) {
    if (!editor.text().trim()) return toast('Escribe algo antes de probar la escena', true);
    byId('preview-empty').hidden = true;
    byId('preview-step').textContent = '';
    preview.hidden = false;
    preview.scrollIntoView({ block: 'nearest' });
    preview.src = `/dev/canvas.html?embed&t=${Date.now()}${line > 0 ? `&from=${line + 1}` : ''}`;
}
byId('btn-run').addEventListener('click', () => { settle(); run(); });
// El juego lee el archivo, no el borrador: hay que guardar antes.
byId('btn-play').addEventListener('click', async () => {
    settle();
    if ((!files.path() || files.isDirty()) && !await files.save()) return;
    window.open(`/?escena=${encodeURIComponent(files.path())}`, 'dan-game');
});
byId('btn-run-here').addEventListener('click', () => { settle(); run(editor.cursorLine()); });

document.addEventListener('keydown', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        settle();
        run(event.shiftKey ? editor.cursorLine() : 0);
    }
    if (event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
}, { capture: true });

new BroadcastChannel('dan-debug').addEventListener('message', ({ data }) => {
    if (data.type === 'step') byId('preview-step').textContent = `${data.payload.index} de ${data.payload.total}`;
});
addEventListener('beforeunload', () => localStorage.setItem('dan_script', editor.text()));

// ─── Inicio ───────────────────────────────────────────────────────────────────

async function refreshProject() {
    project = await loadProject();
    editor.setProject(project);
    inspector.setProject(project);
    listScenes();
    review();
    selectionChanged();
    cast.refresh();
}

showMode();
showStatus();
await refreshProject().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
await files.refresh();
showStatus();
await followLink();

/** Desde «Ramas» se llega con `?escena=cap01/scene_01&linea=12`. */
async function followLink() {
    const query = new URLSearchParams(location.search);
    const scene = query.get('escena');
    if (!scene) return;
    history.replaceState(null, '', location.pathname); // recargar no debe volver a saltar
    if (files.path() !== scene) await files.open(scene);
    if (files.path() === scene) editor.goTo(Number(query.get('linea')) || 1);
}
// Al volver de Personajes, o tras añadir recursos, las listas se ponen al día.
addEventListener('focus', () => refreshProject().catch(() => {}));
