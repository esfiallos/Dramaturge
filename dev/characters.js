// dev/characters.js — personajes guardados en DramaturgeDB (este navegador).

import './characters.css';
import { db } from '../src/core/database/db.ts';
import { seedProductionDB } from '../src/core/database/seed.js';
import { createFormatResolver } from '../src/modules/imageFormats.ts';
import { download, escapeHtml, mountShell, paintIcons, toast } from './shared/shell.js';

mountShell('characters');

/** El motor solo lee las 8 primeras poses (Character.ts). */
const MAX_POSES = 8;

const byId = (id) => document.getElementById(id);
const field = (id) => /** @type {HTMLInputElement} */ (byId(id));
const dialog = (id) => /** @type {HTMLDialogElement} */ (byId(id));
const charList = byId('char-list'), posesList = byId('poses-list'), formError = byId('form-error');
const fId = field('f-id'), fName = field('f-name'), fBasepath = field('f-basepath'), fVoice = field('f-voice');

document.querySelectorAll('[data-close]').forEach((button) =>
    button.addEventListener('click', () => button.closest('dialog').close()));

const validPoses = (character) => (character.poses ?? []).filter((pose) => pose?.alias && pose.file);

/** Busca la imagen como el juego: con o sin extensión, probando formatos. */
const findImage = createFormatResolver((url) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(url);
    image.onerror = reject;
    image.src = url;
}));

async function showImage(image, path) {
    const url = path ? await findImage(path) : null;
    image.hidden = !url;
    if (url) image.src = url;
    return Boolean(url);
}

// ─── Lista ────────────────────────────────────────────────────────────────

async function renderList() {
    const characters = await db.characters.toArray();
    byId('char-count').textContent = characters.length === 1 ? '1 personaje' : `${characters.length} personajes`;

    if (characters.length === 0) {
        charList.innerHTML = `<div class="blank"><p>Todavía no hay personajes. Crea uno, o empieza con los de ejemplo del proyecto.</p>
            <button type="button" class="btn">Cargar los de ejemplo</button></div>`;
        charList.querySelector('button').addEventListener('click', async () => { await seedProductionDB(db); renderList(); });
        return;
    }
    charList.replaceChildren(...characters.map(buildCard));
}

function buildCard(character) {
    const poses = validPoses(character);
    const card = document.createElement('article');
    card.className = 'panel char';
    card.innerHTML = `
        <div class="char__portrait"><img alt="" hidden></div>
        <div class="char__body">
            <div><h2>${escapeHtml(character.name)}</h2><code>${escapeHtml(character.id)}</code></div>
            <div class="char__poses">${poses.map((pose) => `<button type="button" title="${escapeHtml(pose.file)}">${escapeHtml(pose.alias)}</button>`).join('') || '<span class="muted">Sin poses</span>'}</div>
            <code>${escapeHtml(character.basePath)}</code>
            <div class="char__actions">
                <button type="button" class="btn" data-icon="pen" data-action="edit">Editar</button>
                <button type="button" class="btn btn--danger" data-icon="trash" data-action="delete">Eliminar</button>
            </div>
        </div>`;
    paintIcons(card);

    const image = card.querySelector('img');
    const poseButtons = [...card.querySelectorAll('.char__poses button')];
    const showPose = async (index) => {
        poseButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
        return showImage(image, `${character.basePath}${poses[index].file}`);
    };
    poseButtons.forEach((button, index) => button.addEventListener('click', async () => {
        if (!await showPose(index)) toast(`No existe la imagen ${character.basePath}${poses[index].file}`, true);
    }));
    if (poses.length > 0) showPose(0);

    card.querySelector('[data-action="edit"]').addEventListener('click', () => openForm(character));
    card.querySelector('[data-action="delete"]').addEventListener('click', () => askDelete(character));
    return card;
}

function askDelete({ id, name }) {
    byId('delete-title').textContent = `¿Eliminar a ${name}?`;
    byId('btn-delete').onclick = async () => {
        await db.characters.delete(id);
        dialog('delete-dialog').close();
        await renderList();
        toast(`${name} eliminado`);
    };
    dialog('delete-dialog').showModal();
}

// ─── Formulario ───────────────────────────────────────────────────────────

/** ID en edición, o null al crear. */
let editingId = null;
/** Campos que el usuario escribió a mano: ya no se rellenan solos. */
let touched = new Set();

function openForm(character = null) {
    editingId = character?.id ?? null;
    touched = new Set();
    byId('form-title').textContent = character ? `Editar a ${character.name}` : 'Nuevo personaje';
    formError.textContent = '';
    fId.value       = character?.id ?? '';
    fName.value     = character?.name ?? '';
    fBasepath.value = character?.basePath ?? '';
    fVoice.value    = character?.voicePrefix ?? '';
    fId.disabled    = Boolean(character);
    posesList.replaceChildren();
    const poses = character ? validPoses(character) : [];
    (poses.length > 0 ? poses : [{}]).forEach(addPose);
    dialog('form-dialog').showModal();
    fName.focus();
}

function deriveFields() {
    if (editingId) return;
    if (!touched.has(fId)) {
        fId.value = fName.value.trim().toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '_').replace(/^_+|_+$/g, '');
    }
    const id = fId.value.trim();
    if (!touched.has(fBasepath)) fBasepath.value = id && `/assets/sprites/${id}/`;
    if (!touched.has(fVoice)) fVoice.value = id && `${id.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase()}_`;
}

for (const input of [fId, fBasepath, fVoice]) input.addEventListener('input', () => { touched.add(input); deriveFields(); });
fName.addEventListener('input', deriveFields);
fBasepath.addEventListener('change', () => [...posesList.children].forEach(updateThumb));

function addPose({ alias = '', file = '' } = {}) {
    if (posesList.children.length >= MAX_POSES) return toast(`Máximo ${MAX_POSES} poses por personaje`, true);
    const row = document.createElement('div');
    row.className = 'pose-row';
    row.innerHTML = `
        <img class="pose-row__thumb" alt="" hidden>
        <input class="alias" placeholder="feliz" aria-label="Nombre de la pose" autocomplete="off" spellcheck="false">
        <input class="file" placeholder="feliz" aria-label="Archivo de imagen" autocomplete="off" spellcheck="false">
        <button type="button" class="btn btn--icon btn--danger" data-icon="trash" aria-label="Quitar pose"></button>`;
    paintIcons(row);
    const [aliasInput, fileInput] = row.querySelectorAll('input');
    aliasInput.value = alias;
    fileInput.value = file;
    aliasInput.addEventListener('change', () => {
        if (!fileInput.value) fileInput.value = aliasInput.value.trim();
        updateThumb(row);
    });
    fileInput.addEventListener('change', () => updateThumb(row));
    row.querySelector('button').addEventListener('click', () => {
        row.remove();
        if (posesList.children.length === 0) addPose();
    });
    posesList.append(row);
    updateThumb(row);
    return row;
}

function updateThumb(row) {
    const file = row.querySelector('.file').value.trim();
    // `visibility` y no `hidden`: la columna de la miniatura no debe colapsar.
    const image = row.querySelector('img');
    showImage(image, file && fBasepath.value.trim() + file).then((found) => {
        image.hidden = false;
        image.style.visibility = found ? 'visible' : 'hidden';
    });
}

byId('btn-add-pose').addEventListener('click', () => addPose()?.querySelector('.alias').focus());

/** @returns {{ character?: import('../src/core/models/Character.ts').CharacterData, error?: string }} */
function readForm() {
    const id = fId.value.trim(), name = fName.value.trim(), basePath = fBasepath.value.trim();
    if (!name) return { error: 'Escribe el nombre del personaje.' };
    if (!/^\w+$/.test(id)) return { error: 'El ID solo puede tener letras sin tilde, números y guion bajo.' };
    if (!/^\/.*\/$/.test(basePath)) return { error: 'La carpeta de imágenes debe empezar y terminar con /.' };

    const poses = [];
    for (const row of posesList.children) {
        const [alias, file] = [...row.querySelectorAll('input')].map((input) => input.value.trim());
        if (!alias && !file) continue;
        if (!alias || !file) return { error: `A la pose «${alias || file}» le falta ${alias ? 'el archivo' : 'el nombre'}.` };
        if (!/^\w+$/.test(alias)) return { error: `El nombre de pose «${alias}» solo puede tener letras sin tilde, números y guion bajo.` };
        if (poses.some((pose) => pose.alias === alias)) return { error: `La pose «${alias}» está repetida.` };
        poses.push({ alias, file });
    }
    return { character: { id, name, basePath, voicePrefix: fVoice.value.trim(), poses } };
}

byId('char-form').addEventListener('input', () => { formError.textContent = ''; });
byId('char-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const { character, error } = readForm();
    const duplicated = character && !editingId && await db.characters.get(character.id);
    formError.textContent = error ?? (duplicated ? `Ya existe un personaje con el ID «${character.id}».` : '');
    if (formError.textContent) return;
    await db.characters.put(character);
    dialog('form-dialog').close();
    await renderList();
    toast(`${character.name} guardado`);
});

byId('btn-new').addEventListener('click', () => openForm());

// ─── Exportar ─────────────────────────────────────────────────────────────

byId('btn-export').addEventListener('click', async () => {
    const characters = await db.characters.toArray();
    if (characters.length === 0) return toast('No hay personajes que exportar', true);
    const clean = characters.map(({ id, name, basePath, voicePrefix, poses }) =>
        ({ id, name, basePath, voicePrefix, poses: validPoses({ poses }) }));
    byId('export-code').textContent = `const CHARACTERS = ${JSON.stringify(clean, null, 4)};\n`;
    dialog('export-dialog').showModal();
});
byId('btn-export-copy').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(byId('export-code').textContent);
        dialog('export-dialog').close();
        toast('Copiado al portapapeles');
    } catch {
        // El aviso quedaría tapado por el diálogo: se selecciona el texto para copiarlo a mano.
        getSelection().selectAllChildren(byId('export-code'));
    }
});
byId('btn-export-dl').addEventListener('click', () =>
    download('seed_characters.js', byId('export-code').textContent, 'text/javascript'));

renderList();
