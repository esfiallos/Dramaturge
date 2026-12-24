// dev/editor.js — editor de guiones .dan
// El borrador vive en localStorage ('dan_script', 'dan_filename'); la vista previa lo lee de ahí.

import './editor.css';
import { KParser } from '../src/core/parser/Parser.ts';
import { sceneLabel } from '../src/ui/sceneLabel.ts';
import { download, escapeHtml, mountShell, toast } from './shared/shell.js';
import { SNIPPETS } from './snippets.js';

mountShell('editor');

const byId = (id) => document.getElementById(id);
const parser          = new KParser();
const editorEl        = /** @type {HTMLTextAreaElement} */ (byId('script'));
const highlightEl     = byId('highlight');
const lineNumEl       = byId('line-numbers');
const filenameEl      = /** @type {HTMLInputElement} */ (byId('filename'));
const statusErrors    = byId('status-errors');
const diagnosticsList = byId('diagnostics-list');
const preview         = /** @type {HTMLIFrameElement} */ (byId('preview'));

const currentName = () => (filenameEl.value.trim() || 'escena').replace(/\.dan$/, '');

// ─── Resaltado ────────────────────────────────────────────────────────────

const RULES = [
    // Comentarios — primero, tapan todo
    [/(#.*)/g,
        (_, c) => `<span class="syn-comment">${c}</span>`],

    // set inventory.add / remove
    [/\b(set)\s+(inventory\.add|inventory\.remove)\s+(\w+)/g,
        (_, k, op, item) => `<span class="syn-keyword">${k}</span> <span class="syn-slot">${op}</span> <span class="syn-actor">${item}</span>`],

    // set flag.key = value
    [/\b(set)\s+(flag\.\w+)\s*(=)\s*(\S+)/g,
        (_, k, f, eq, v) => `<span class="syn-keyword">${k}</span> <span class="syn-flag">${f}</span><span class="syn-op"> ${eq} </span><span class="syn-bool">${v}</span>`],

    // puzzle id pass:... fail:...
    [/\b(puzzle)\s+(\w+)/g,
        (_, k, id) => `<span class="syn-keyword">${k}</span> <span class="syn-vo">${id}</span>`],

    // Condicionales if / else / endif + inventory.has
    [/\b(if|else|endif|inventory\.has)\b/g,
        (_, k) => `<span class="syn-cond">${k}</span>`],

    // Operadores de comparación
    [/\s(==|!=|>=|<=|>|<)\s/g,
        (m) => `<span class="syn-op">${m}</span>`],

    // actor:pose
    [/\b([a-zA-Z_]\w*):([a-zA-Z_]\w*)/g,
        (_, a, p) => `<span class="syn-actor">${a}</span><span class="syn-op">:</span><span class="syn-pose">${p}</span>`],

    // Strings entre comillas
    [/"([^"]*)"/g,
        (_, s) => `<span class="syn-string">"${s}"</span>`],

    // Voice tags [001]
    [/\[(\w+)\]/g,
        (_, v) => `[<span class="syn-vo">${v}</span>]`],

    // Keywords principales
    [/\b(pawn|show|hide|at|fade|slide|narrate|wait|goto|unlock|fx|bg\.set|audio\.bgm|audio\.se)\b/g,
        (_, k) => `<span class="syn-keyword">${k}</span>`],

    // Slots
    [/\b(left|center|right)\b/g,
        (_, s) => `<span class="syn-slot">${s}</span>`],

    // Tiempos
    [/\b(\d+(?:\.\d+)?(?:s|ms))\b/g,
        (_, t) => `<span class="syn-time">${t}</span>`],

    // true / false
    [/\b(true|false)\b/g,
        (_, b) => `<span class="syn-bool">${b}</span>`],
];

// Solo &, < y >: las reglas necesitan ver las comillas del guion.
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function highlightLine(raw) {
    if (!raw.trim()) return ' ';
    let s = escape(raw);

    // Placeholders para proteger spans ya procesados
    const segs = [];
    const ph   = (html) => { const i = segs.length; segs.push(html); return `\x00${i}\x00`; };

    for (const [re, fn] of RULES) {
        s = s.replace(re, (...args) => ph(fn(...args)));
    }

    // Restaurar placeholders
    return s.replace(/\x00(\d+)\x00/g, (_, i) => segs[Number(i)]);
}

// ─── Render y revisión ────────────────────────────────────────────────────

let parseTimer;

function render() {
    const lines = editorEl.value.split('\n');
    highlightEl.innerHTML = lines.map((line) => `<span class="line">${highlightLine(line)}</span>`).join('');
    lineNumEl.innerHTML   = lines.map((_, index) => `<div>${index + 1}</div>`).join('');
    syncScroll();
    updateCursor();
    saveDraft();
    clearTimeout(parseTimer);
    parseTimer = setTimeout(review, 300);
}

function saveDraft() {
    localStorage.setItem('dan_script', editorEl.value);
    localStorage.setItem('dan_filename', currentName());
}

function review() {
    const { instructions, diagnostics } = parser.analyze(editorEl.value);
    const known = instructions.filter(({ type }) => type !== 'UNKNOWN').length;
    byId('status-count').textContent = `${known} instrucciones`;

    const count = diagnostics.length;
    statusErrors.textContent = count === 0 ? 'Todo en orden' : count === 1 ? '1 aviso' : `${count} avisos`;
    statusErrors.classList.toggle('has-errors', count > 0);

    const marked = new Set(diagnostics.map(({ line }) => line));
    for (const column of [lineNumEl, highlightEl]) {
        [...column.children].forEach((element, index) => element.classList.toggle('has-error', marked.has(index + 1)));
    }

    const format = (text) => escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');
    diagnosticsList.innerHTML = diagnostics.map((item, index) => `
        <button type="button" class="diag diag--${item.severity}" data-index="${index}">
            <strong>Línea ${item.line}</strong> ${format(item.message)}
            ${item.suggestion ? `<div class="muted">${format(item.suggestion)}</div>` : ''}
        </button>`).join('') || '<p class="blank">No hay errores en el guion.</p>';
    diagnosticsList.querySelectorAll('.diag').forEach((button) => button.addEventListener('click', () => {
        const { line, column } = diagnostics[Number(/** @type {HTMLElement} */ (button).dataset.index)];
        goTo(line, column);
    }));
}

function goTo(line, column) {
    const before = editorEl.value.split('\n').slice(0, line - 1);
    const offset = before.reduce((sum, text) => sum + text.length + 1, 0) + column - 1;
    editorEl.focus();
    editorEl.setSelectionRange(offset, offset);
    editorEl.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(editorEl).lineHeight));
    updateCursor();
}

function updateCursor() {
    const lines = editorEl.value.slice(0, editorEl.selectionStart).split('\n');
    byId('status-pos').textContent = `Línea ${lines.length}, columna ${lines.at(-1).length + 1}`;
}

function syncScroll() {
    highlightEl.scrollTop  = editorEl.scrollTop;
    highlightEl.scrollLeft = editorEl.scrollLeft;
    lineNumEl.scrollTop    = editorEl.scrollTop;
}

// ─── Escritura ────────────────────────────────────────────────────────────

/** Reemplaza la selección conservando el historial de Ctrl+Z. */
function insertText(text) {
    editorEl.focus();
    if (!document.execCommand('insertText', false, text)) {
        editorEl.setRangeText(text, editorEl.selectionStart, editorEl.selectionEnd, 'end');
        render();
    }
}

/** Inserta un bloque en su propia línea, debajo de la actual, con su sangría. */
function insertSnippet(code) {
    const { value, selectionEnd } = editorEl;
    const lineStart = value.lastIndexOf('\n', selectionEnd - 1) + 1;
    const nextBreak = value.indexOf('\n', selectionEnd);
    const lineEnd   = nextBreak === -1 ? value.length : nextBreak;
    const line      = value.slice(lineStart, lineEnd);
    const indent    = line.match(/^\s*/)[0];
    const block     = code.split('\n').map((text) => indent + text).join('\n');
    editorEl.setSelectionRange(line.trim() ? lineEnd : lineStart, lineEnd);
    insertText(line.trim() ? `\n${block}` : block);

    // Deja seleccionado el primer texto entre comillas, listo para reescribirlo.
    const end = editorEl.selectionEnd;
    const quoted = block.match(/"([^"]*)"/);
    if (quoted) {
        const start = end - block.length + quoted.index + 1;
        editorEl.setSelectionRange(start, start + quoted[1].length);
    }
    updateCursor();
}

for (const { label, code } of SNIPPETS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = code;
    button.addEventListener('click', () => insertSnippet(code));
    document.querySelector('.insert').append(button);
}

editorEl.addEventListener('input', render);
editorEl.addEventListener('scroll', syncScroll);
editorEl.addEventListener('keyup', updateCursor);
editorEl.addEventListener('click', updateCursor);
editorEl.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || event.shiftKey) return;
    event.preventDefault();
    insertText('    ');
});
filenameEl.addEventListener('input', saveDraft);

// ─── Archivos ─────────────────────────────────────────────────────────────

/** Texto tal como se abrió: si no ha cambiado, abrir otro guion no pierde nada. */
let openedText = localStorage.getItem('dan_opened') ?? '';

function openScript(name, text) {
    if (editorEl.value.trim() && editorEl.value !== openedText
        && !confirm('El borrador actual tiene cambios sin descargar. ¿Reemplazarlo?')) return;
    editorEl.value = text.replace(/\r\n/g, '\n');
    markSaved();
    filenameEl.value = name;
    editorEl.setSelectionRange(0, 0);
    editorEl.scrollTop = 0;
    render();
    toast(`Abierto: ${name}.dan`);
}

function markSaved() {
    openedText = editorEl.value;
    localStorage.setItem('dan_opened', openedText);
}

function saveFile() {
    download(`${currentName()}.dan`, editorEl.value);
    markSaved();
    toast(`${currentName()}.dan descargado. Cópialo a public/scripts/`);
}

// Solo se usan las rutas; el contenido se pide al elegir una escena.
const scenes = Object.keys(import.meta.glob('../public/scripts/**/*.dan', { query: '?raw' }))
    .map((path) => path.replace(/^.*\/public\/scripts\//, ''));
const sceneSelect = /** @type {HTMLSelectElement} */ (byId('project-scenes'));
sceneSelect.append(...scenes.map((path) => new Option(`${sceneLabel(path)} (${path})`, path)));
sceneSelect.addEventListener('change', async () => {
    const path = sceneSelect.value;
    sceneSelect.value = '';
    if (!path) return;
    const response = await fetch(`/scripts/${path}`);
    if (!response.ok) return toast(`No se pudo abrir ${path}`, true);
    openScript(path.split('/').at(-1).replace(/\.dan$/, ''), await response.text());
});

const fileInput = /** @type {HTMLInputElement} */ (byId('load-file'));
byId('btn-open').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // permite volver a abrir el mismo archivo
    if (file) openScript(file.name.replace(/\.\w+$/, ''), await file.text());
});
byId('btn-save').addEventListener('click', saveFile);

// ─── Vista previa ─────────────────────────────────────────────────────────

function run() {
    if (!editorEl.value.trim()) return toast('Escribe algo antes de probar la escena', true);
    saveDraft();
    byId('preview-empty').hidden = true;
    byId('preview-step').textContent = '';
    preview.hidden = false;
    preview.src = `/dev/canvas.html?embed&t=${Date.now()}`;
}

byId('btn-run').addEventListener('click', run);
document.addEventListener('keydown', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    if (event.key === 'Enter') { event.preventDefault(); run(); }
    if (event.key.toLowerCase() === 's') { event.preventDefault(); saveFile(); }
});
new BroadcastChannel('dan-debug').addEventListener('message', ({ data }) => {
    if (data.type === 'step') byId('preview-step').textContent = `${data.payload.index} de ${data.payload.total}`;
});

// ─── Export VO — genera CSV de guión para doblaje ─────────────────────────
//
// Formato de salida:
//   ID,          PERSONAJE,   TEXTO,               ARCHIVO_SUGERIDO
//   val_001,     Valeria,     "Otra vez...",        valeria_001.mp3
//   NAR_001,     (Narrador),  "El bosque...",       narrator_001.mp3
//
// Cómo funciona el ID:
//   - Diálogo: prefijo del actor (3 chars) + _ + contador por actor (zero-padded)
//     ej: valeria → val_001, miki → mik_001
//   - Narración: NAR_ + contador global de narraciones
//   - Si la línea ya tiene un tag [vo_id], se usa ese ID directamente
//
// El escritor puede luego pegar el ID como tag en el .dan:
//   dialogue valeria:triste "Otra vez..." [val_001]

document.getElementById('btn-export-vo').addEventListener('click', () => {
    const text = editorEl.value;

    const lines = text.split('\n');

    // Contadores por actor para generar IDs únicos
    const counters  = {};  // actorKey → número
    let   narCount  = 0;

    const rows = [['ID', 'PERSONAJE', 'TEXTO', 'ARCHIVO_SUGERIDO', 'NOTAS']];

    // Regex inline (no depende del parser para ser portátil en el editor)
    const reDial = /^(?<actor>\w+):(?<pose>\w+)\s+"(?<text>[^"]+)"(?:\s+\[(?<vo>\w+)\])?/;
    const reNarr = /^narrate\s+"(?<text>[^"]+)"/;

    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;

        // ── Diálogo ────────────────────────────────────────────────────
        const dMatch = line.match(reDial);
        if (dMatch) {
            const { actor, pose, text, vo } = dMatch.groups;

            // ID: tag existente O generar uno nuevo
            let id;
            if (vo) {
                id = vo;
            } else {
                const key  = actor.slice(0, 3).toLowerCase();
                counters[key] = (counters[key] ?? 0) + 1;
                id = `${key}_${String(counters[key]).padStart(3, '0')}`;
            }

            const actorName  = actor.charAt(0).toUpperCase() + actor.slice(1);
            const fileSugg   = `${id}.mp3`;
            const notas      = pose !== 'neutral' ? `pose: ${pose}` : '';

            rows.push([id, actorName, text, fileSugg, notas]);
            continue;
        }

        // ── Narración ──────────────────────────────────────────────────
        const nMatch = line.match(reNarr);
        if (nMatch) {
            narCount++;
            const id       = `nar_${String(narCount).padStart(3, '0')}`;
            const text     = nMatch.groups.text;
            rows.push([id, '(Narrador)', text, `${id}.mp3`, '']);
        }
    }

    if (rows.length <= 1) {
        toast('No hay diálogos ni narraciones que exportar', true);
        return;
    }

    // Serializar CSV (escape de comillas internas)
    const csv = rows
        .map(cols => cols.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    // BOM UTF-8 para que Excel lo abra con tildes.
    download(`${currentName()}_voces.csv`, `\uFEFF${csv}`, 'text/csv');
});

// ─── Inicio ───────────────────────────────────────────────────────────────

editorEl.value   = localStorage.getItem('dan_script') ?? '';
filenameEl.value = localStorage.getItem('dan_filename') || 'scene_01';
render();
