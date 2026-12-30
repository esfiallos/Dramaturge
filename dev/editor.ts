// dev/editor.ts — arranque del editor de guiones: une documento, ficha, archivos y vista previa.

import '../src/extensions/index.ts';
import { checkContent } from '../src/core/lang/content.ts';
import { formatScript } from '../src/core/lang/format.ts';
import { plainText } from '../src/core/markup.ts';
import { KParser, type Diagnostic } from '../src/core/parser/Parser.ts';
import { createCast, createCastStrip } from './editor/cast.ts';
import { createScriptEditor, type Mode } from './editor/document.ts';
import { createFiles } from './editor/files.ts';
import { createInspector } from './editor/inspector.ts';
import { createInsertBar, GROUPS, menuButton } from './editor/toolbar.ts';
import { favorites, findTools, mostUsed, toggleFavorite, usedIn, type Tool } from './editor/tools.ts';
import { loadProject, type Project } from './project.ts';
import { createScenePanel } from './scenes/panel.ts';
import { pickScene, rememberScene } from './scenes/picker.ts';
import { mergeScenes, sceneName, shortName } from './scenes/rules.ts';
import { openFinder, type FinderItem } from './shared/finder.ts';
import { download, escapeHtml, toast } from './shared/shell.ts';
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
    onTool: useTool,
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
        add: editor.addOption, addCase: editor.addCase, addToDuel: editor.addToDuel, change: editor.setOption, move: editor.moveOption, remove: editor.removeOption,
        open: (option) => editor.goTo(option.line + 1),
    },
    voiceControls(statement) {
        const line = project && dubbing.lineAt(statement.from);
        return line ? h('div', {},
            h('p', { class: 'voice__state', 'data-state': line.state }, line.file ? `${STATE_LABELS.ready}: ${line.file}` : STATE_LABELS[line.state]),
            dubbing.controls(line)) : null;
    },
});

// ─── Insertar ─────────────────────────────────────────────────────────────────

function useTool({ id, command }: Tool) {
    if (command) editor.insert(command);
    else if (id === 'cast') openCast();
    else if (project) dubbing.addVoice();
}

/** Todas las acciones, con buscador. La estrella las pone o las quita de la barra. */
async function findTool() {
    if (document.querySelector('dialog[open]')) return;
    const used = usedIn(editor.statements());
    const first = mostUsed(used);
    const chosen = await openFinder({
        title: 'Insertar', placeholder: 'Qué quieres que pase', none: 'Nada hace eso. Prueba con otra palabra.',
        items(query) {
            const starred = favorites();
            const item = (tool: Tool, group: string): FinderItem => {
                const pressed = starred.includes(tool);
                return {
                    id: tool.id, label: tool.label, help: tool.help, icon: tool.icon, group, tint: tool.group,
                    action: { label: pressed ? 'Quitar de la barra' : 'Poner en la barra', icon: 'star', pressed, run() { toggleFavorite(tool.id); bar.render(favorites()); } },
                };
            };
            if (query.trim()) return findTools(query, used).map((tool) => item(tool, ''));
            return [
                ...first.map((tool) => item(tool, 'Lo más usado en esta escena')),
                ...findTools('').filter((tool) => !first.includes(tool)).map((tool) => item(tool, GROUPS.find(({ id }) => id === tool.group)!.label)),
            ];
        },
    });
    const tool = findTools('').find(({ id }) => id === chosen);
    if (tool) useTool(tool);
}

const bar = createInsertBar(byId('insert-bar'), {
    onFind: findTool, onUse: useTool,
    onStyle: (style) => { if (!editor.style(style)) toast('Selecciona antes un trozo de diálogo o de narración', true); },
    onMark: (tag) => { if (!editor.mark(tag)) toast('Pon antes el cursor dentro de un diálogo o de una narración', true); },
});

bar.render(favorites());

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

const files = createFiles({
    getText: editor.text,
    setText(text) { strip.reset(); editor.open(text); },
    onStatus: showStatus,
    onCreated(path, title) {
        if (project) project.sceneList = mergeScenes([...project.scenes, path], project.sceneList);
        if (project) project.scenes = project.sceneList.map(({ scene }) => scene);
        void scenePanel.change((all) => all.map((info) => (info.scene === path ? { ...info, title } : info)), `${title}: creada`);
    },
    onOpened(path) {
        if (path) rememberScene(path);
        scenePanel.render();
    },
    scenes: () => project?.scenes ?? [],
});

function showStatus() {
    const dirty = files.isDirty();
    byId('status-file').textContent = !files.path() ? 'Borrador sin archivo' : dirty ? 'Cambios sin guardar' : 'Guardado';
    byId('btn-save').classList.toggle('btn--primary', dirty);
    const name = files.path() ? sceneName(project?.sceneList ?? [], files.path()) : '';
    byId('scene-name').textContent = name || 'Borrador sin archivo';
    document.title = `${dirty ? '• ' : ''}${name || 'Guion'} · Dramaturge`;
}

// ─── Escenas ──────────────────────────────────────────────────────────────────

const PANEL = 'dan_scenes_panel';
const scenesNav = byId('scenes');
const scenePanel = createScenePanel(scenesNav, {
    scenes: () => project?.sceneList ?? [],
    current: files.path,
    onOpen: openPath,
    onCreate: (folder) => { void files.create(folder); },
    onDuplicate(path) {
        const info = project?.sceneList.find(({ scene }) => scene === path);
        if (info) void files.duplicate(path, shortName(info));
    },
    onSearch: searchScene,
    canRename() {
        if (!files.path() || !files.isDirty()) return true;
        toast('Guarda antes la escena abierta: el cambio puede tocar su guion', true);
        return false;
    },
    async onRenamed() {
        await refreshProject();
        await files.refresh();
    },
    onChanged: refreshProject,
    onDeleted(path) { if (path === files.path()) files.detach(); },
});

function openPath(path: string) {
    if (path !== files.path()) void files.open(path);
}
/** Ir a una escena sin levantar las manos del teclado. */
async function searchScene() {
    if (!project || document.querySelector('dialog[open]')) return;
    const path = await pickScene(project.sceneList, { current: files.path(), recent: true });
    if (path) openPath(path);
}
function showScenes(open: boolean) {
    scenesNav.hidden = !open;
    byId('btn-scenes').setAttribute('aria-expanded', String(open));
}
byId('btn-scenes').addEventListener('click', () => {
    showScenes(scenesNav.hidden);
    localStorage.setItem(PANEL, scenesNav.hidden ? 'closed' : 'open');
});
// Abierto de entrada si hay sitio; después, como se dejó.
showScenes((localStorage.getItem(PANEL) ?? (innerWidth >= 1400 ? 'open' : 'closed')) === 'open');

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
byId('btn-new').addEventListener('click', () => files.create());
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
    if (event.key.toLowerCase() === 'p') { event.preventDefault(); void searchScene(); }
    if (event.key.toLowerCase() === 'k' && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); void findTool(); }
}, { capture: true });

new BroadcastChannel('dan-debug').addEventListener('message', ({ data }) => {
    if (data.type === 'step') byId('preview-step').textContent = `${data.payload.index} de ${data.payload.total}`;
});
addEventListener('beforeunload', () => localStorage.setItem('dan_script', editor.text()));

// ─── Inicio ───────────────────────────────────────────────────────────────────

async function refreshProject() {
    project = await loadProject();
    files.follow(project.moved);
    editor.setProject(project);
    inspector.setProject(project);
    scenePanel.render();
    showStatus();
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
