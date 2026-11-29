// dev/editor.js
// Lógica del editor de scripts .dan
// Comunicación con canvas: localStorage['dan_script'] + localStorage['dan_filename']

import { KParser } from '../src/core/parser/Parser.ts';

const parser   = new KParser();

const editorEl   = document.getElementById('ems-editor');
const highlightEl= document.getElementById('ems-highlight');
const lineNumEl  = document.getElementById('line-numbers');
const filenameEl = document.getElementById('filename');
const statusPos  = document.getElementById('status-pos');
const statusCount= document.getElementById('status-count');
const savedBadge = document.getElementById('saved-badge');
const statusErrors    = document.getElementById('status-errors');
const diagnosticsList = document.getElementById('diagnostics-list');

// ─── Constantes de sintaxis ────────────────────────────────────────────────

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
    [/\b(pawn|show|hide|at|fade|slide|narrate|wait|goto|bg\.set|audio\.bgm|audio\.se)\b/g,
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

function escape(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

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

// ─── Render ───────────────────────────────────────────────────────────────

let _parseTimeout = null;

function render() {
    const text  = editorEl.value;
    const lines = text.split('\n');

    // Highlight
    highlightEl.innerHTML = lines
        .map(l => `<span class="hl-line">${highlightLine(l)}</span>`)
        .join('');

    // Line numbers
    lineNumEl.innerHTML = lines
        .map((_, i) => `<div>${i + 1}</div>`)
        .join('');

    // Sync scroll
    highlightEl.scrollTop  = editorEl.scrollTop;
    highlightEl.scrollLeft = editorEl.scrollLeft;

    // Debounced parse + diagnósticos (DRM-030)
    clearTimeout(_parseTimeout);
    _parseTimeout = setTimeout(() => {
        try {
            const { instructions, diagnostics } = parser.analyze(text);
            const real = instructions.filter(i => i.type !== 'UNKNOWN').length;
            statusCount.textContent = `${real} instrucciones`;
            renderDiagnostics(diagnostics);
        } catch (err) {
            statusCount.textContent = 'Error de parseo';
            console.error('[Editor] Error inesperado del parser:', err);
        }
    }, 400);

    // Persist to localStorage for canvas
    localStorage.setItem('dan_script', text);
    localStorage.setItem('dan_filename', filenameEl.value || 'script');
}

// ─── Diagnósticos (DRM-030) ───────────────────────────────────────────────

/** Convierte `código` en <code> tras escapar el HTML. */
function formatMessage(text) {
    return escape(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}

/** @param {import('../src/core/parser/Parser.ts').Diagnostic[]} diagnostics */
function renderDiagnostics(diagnostics) {
    const errorCount = diagnostics.filter(d => d.severity === 'error').length;
    statusErrors.textContent = errorCount === 0 ? 'Sin errores'
        : errorCount === 1 ? '1 error' : `${errorCount} errores`;
    statusErrors.classList.toggle('has-errors', errorCount > 0);

    const errorLines = new Set(diagnostics.map(d => d.line));
    [...lineNumEl.children].forEach((el, i) => el.classList.toggle('has-error', errorLines.has(i + 1)));
    [...highlightEl.children].forEach((el, i) => el.classList.toggle('has-error', errorLines.has(i + 1)));

    if (diagnostics.length === 0) {
        diagnosticsList.innerHTML = '<p class="diag-empty">✓ No se encontraron errores.</p>';
        return;
    }

    diagnosticsList.innerHTML = diagnostics.map((d, index) => `
        <button class="diag-item ${d.severity}" data-index="${index}">
            <div class="diag-where">Línea ${d.line}, columna ${d.column}</div>
            <div>${formatMessage(d.message)}</div>
            ${d.suggestion ? `<div class="diag-hint">${formatMessage(d.suggestion)}</div>` : ''}
        </button>`).join('');

    diagnosticsList.querySelectorAll('.diag-item').forEach(button => {
        button.addEventListener('click', () => {
            const d = diagnostics[Number(/** @type {HTMLElement} */ (button).dataset.index)];
            goToPosition(d.line, d.column);
        });
    });
}

/** Lleva el cursor a una línea y columna (1-based) y la hace visible. */
function goToPosition(line, column) {
    const lines  = editorEl.value.split('\n');
    const offset = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + column - 1;
    editorEl.focus();
    editorEl.setSelectionRange(offset, offset);
    const lineHeight = parseFloat(getComputedStyle(editorEl).lineHeight);
    editorEl.scrollTop = Math.max(0, (line - 4) * lineHeight);
    updateCursor();
}

// ─── Cursor position ──────────────────────────────────────────────────────

function updateCursor() {
    const pos   = editorEl.selectionStart;
    const text  = editorEl.value.slice(0, pos);
    const lines = text.split('\n');
    statusPos.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`;
}

// ─── Tab key support ──────────────────────────────────────────────────────

editorEl.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
        e.preventDefault();
        const start = editorEl.selectionStart;
        const end   = editorEl.selectionEnd;
        editorEl.value = editorEl.value.slice(0, start) + '    ' + editorEl.value.slice(end);
        editorEl.selectionStart = editorEl.selectionEnd = start + 4;
        render();
    }
});

// ─── Events ───────────────────────────────────────────────────────────────

editorEl.addEventListener('input',   render);
editorEl.addEventListener('scroll',  () => {
    highlightEl.scrollTop  = editorEl.scrollTop;
    highlightEl.scrollLeft = editorEl.scrollLeft;
    lineNumEl.scrollTop    = editorEl.scrollTop;
});
editorEl.addEventListener('keyup',   updateCursor);
editorEl.addEventListener('click',   updateCursor);

// ─── Save to file ─────────────────────────────────────────────────────────

document.getElementById('btn-save').addEventListener('click', () => {
    const name    = (filenameEl.value || 'script').replace(/\.dan$/, '');
    const blob    = new Blob([editorEl.value], { type: 'text/plain' });
    const url     = URL.createObjectURL(blob);
    const a       = document.createElement('a');
    a.href        = url;
    a.download    = `${name}.dan`;
    a.click();
    URL.revokeObjectURL(url);

    savedBadge.classList.add('show');
    setTimeout(() => savedBadge.classList.remove('show'), 1800);
});

// ─── Load from file ───────────────────────────────────────────────────────

document.getElementById('load-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        editorEl.value = ev.target.result;
        // Update filename from loaded file
        filenameEl.value = file.name.replace(/\.dan$/, '');
        render();
    };
    reader.readAsText(file);
    // Reset so the same file can be re-loaded
    e.target.value = '';
});

// ─── Run → open canvas in new tab ─────────────────────────────────────────

document.getElementById('btn-run').addEventListener('click', () => {
    // Persist latest state before opening
    localStorage.setItem('dan_script', editorEl.value);
    localStorage.setItem('dan_filename', filenameEl.value || 'script');
    window.open('/dev/canvas.html', 'dan-canvas');
});

// ─── Restore from localStorage ────────────────────────────────────────────

const saved = localStorage.getItem('dan_script');
if (saved) {
    editorEl.value = saved;
    filenameEl.value = localStorage.getItem('dan_filename') || 'script';
}

render();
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
    const text     = editorEl.value;
    const filename = filenameEl.value || 'script';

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
        alert('No se encontraron líneas de diálogo o narración en el script.');
        return;
    }

    // Serializar CSV (escape de comillas internas)
    const csv = rows
        .map(cols => cols.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    // Añadir BOM UTF-8 para que Excel lo abra directamente con tildes
    const bom  = '\uFEFF';
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${filename}_vo_script.csv`;
    a.click();
    URL.revokeObjectURL(url);
});