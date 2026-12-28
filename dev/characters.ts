// dev/characters.ts — personajes del proyecto: se guardan en public/characters.json.

import { db } from '../src/core/database/db.ts';
import type { CharacterData } from '../src/core/models/Character.ts';
import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { aliasFor, derive, folderOf, folderProblem, imagesIn, pathOf, problemsOf, takesWith, type PoseDraft } from './characters/rules.ts';
import { ask } from './editor/dialog.ts';
import { characterUses, createSpriteFolder, loadProject, openCharacters, ProjectError, saveCharacters, uploadSprite, type Project } from './project.ts';
import { onChooseFiles, onDropFiles, toName } from './shared/drop.ts';
import { toast } from './shared/shell.js';
import { createSprites } from './shared/sprites.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const charList = byId('char-list'), posesList = byId('poses-list');
const formDialog = byId<HTMLDialogElement>('form-dialog');
const input = (field: string) => formDialog.querySelector<HTMLInputElement>(`[data-field="${field}"]`)!;

let project: Project;
let version: string | null = null;

/** Miniaturas: se renuevan con cada carga del proyecto. */
let sprite = createSprites();

async function reload() {
    const [next, file] = await Promise.all([loadProject(), openCharacters()]);
    project = { ...next, characters: file.characters };
    version = file.version;
    sprite = createSprites();
}

/** Guarda la lista entera. False si alguien la cambió mientras tanto. */
async function store(characters: CharacterData[]): Promise<boolean> {
    try {
        ({ version } = await saveCharacters(characters, version));
        project.characters = characters;
        return true;
    } catch (error) {
        if (error instanceof ProjectError && error.status === 409) {
            await reload();
            renderList();
            toast('Los personajes cambiaron en otra ventana. Ya están al día: vuelve a guardar.', true);
        } else toast((error as Error).message, true);
        return false;
    }
}

// ─── Lista ────────────────────────────────────────────────────────────────────

function renderList() {
    const { characters } = project;
    byId('char-count').textContent = characters.length === 1 ? '1 personaje' : `${characters.length} personajes`;
    charList.replaceChildren(...(characters.length ? characters.map(buildCard)
        : [h('p', { class: 'blank' }, 'Todavía no hay personajes. Crea el primero con «Nuevo personaje».')]));
}

function buildCard(character: CharacterData): HTMLElement {
    const poses = character.poses as PoseDraft[];
    const problems = problemsOf(character, character, project);
    const takes = takesWith(character.voicePrefix, project.voices).length;
    const portrait = h('div', { class: 'char__portrait' });
    const buttons = poses.map(({ alias, file }, index) =>
        h('button', { type: 'button', title: file, on: { click: () => showPose(index) } }, alias));
    const showPose = (index: number) => {
        buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
        portrait.replaceChildren(sprite(character.basePath + poses[index].file));
    };
    if (poses.length) showPose(0);

    const action = (name: Parameters<typeof icon>[0], label: string, run: () => void, danger = false) =>
        h('button', { type: 'button', class: `btn ${danger ? 'btn--danger' : ''}`, html: icon(name) + label, on: { click: run } });
    return h('article', { class: 'panel char' }, portrait,
        h('div', { class: 'char__body' },
            h('div', {}, h('h2', {}, character.name), h('code', {}, character.id)),
            h('div', { class: 'char__poses' }, ...buttons),
            h('p', { class: 'muted' }, `${takes === 1 ? '1 grabación' : `${takes} grabaciones`} de voz (${character.voicePrefix})`),
            ...problems.map(({ message }) => h('small', { class: 'problem' }, message)),
            h('div', { class: 'char__actions' },
                action('pen', 'Editar', () => openForm(character)),
                action('trash', 'Eliminar', () => remove(character), true))));
}

const sceneList = (scenes: string[]) => `${scenes.slice(0, 4).join(', ')}${scenes.length > 4 ? ` y ${scenes.length - 4} más` : ''}`;

async function remove({ id, name }: CharacterData) {
    const uses = await characterUses(id).catch(() => null);
    if (!uses) return toast('No se pudo comprobar dónde se usa. Inténtalo de nuevo.', true);
    const places = [
        uses.scenes.length && `las escenas ${sceneList(uses.scenes.map(({ scene }) => scene))}`,
        uses.puzzles.length && `los acertijos ${uses.puzzles.join(', ')}`,
        NOVEL.puzzleHost.character === id && 'todos los acertijos sin anfitrión propio (src/novel.ts)',
    ].filter(Boolean);
    const answer = await ask({
        title: `¿Eliminar a ${name}?`,
        message: `${places.length ? `Se usa en ${places.join('; ')}: ahí dejará de aparecer. ` : 'No se usa en ninguna escena. '}Sus imágenes y voces no se borran.`,
        actions: [{ value: 'delete', label: 'Eliminar', danger: true }],
    });
    if (!answer || !await store(project.characters.filter((character) => character.id !== id))) return;
    renderList();
    toast(`${name} eliminado`);
}

// ─── Formulario ───────────────────────────────────────────────────────────────

/** El personaje guardado, o null al crear. */
let original: CharacterData | null = null;
/** Poses del formulario. `was`: con qué nombre estaba guardada. */
let poses: (PoseDraft & { was?: string })[] = [];
/** Campos escritos a mano: ya no se rellenan solos. */
let touched = new Set<string>();
/** Se enseñan todos los avisos: ya se intentó guardar. */
let strict = false;
let before = '';

function openForm(character: CharacterData | null = null) {
    original = character;
    poses = ((character?.poses ?? []) as PoseDraft[]).map((pose) => ({ ...pose, was: pose.alias }));
    touched = new Set();
    strict = character !== null;
    byId('form-title').textContent = character ? `Editar a ${character.name}` : 'Nuevo personaje';
    input('name').value = character?.name ?? '';
    input('id').value = character?.id ?? '';
    input('id').disabled = Boolean(character);
    input('voicePrefix').value = character?.voicePrefix ?? '';
    input('voicePrefix').disabled = Boolean(character && takesWith(character.voicePrefix, project.voices).length);
    listFolders(character ? folderOf(character.basePath) : '');
    renderPoses();
    before = JSON.stringify(readForm());
    formDialog.showModal();
    input('name').focus();
}

/** Las carpetas que hay, más la que se creará con el ID al subir imágenes. */
function listFolders(selected: string) {
    const known = project.spriteFolders;
    const fresh = [selected, original ? '' : input('id').value].filter((name) => name && !known.includes(name));
    input('folder').replaceChildren(
        ...(selected ? [] : [new Option('Se crea con el ID', '')]),
        ...[...new Set(fresh)].map((name) => new Option(`${name} (nueva)`, name)),
        ...known.map((name) => new Option(name, name)));
    input('folder').value = selected;
}

function readForm(): CharacterData {
    const folder = input('folder').value;
    return {
        id: input('id').value.trim(), name: input('name').value.trim(), basePath: folder && pathOf(folder),
        voicePrefix: input('voicePrefix').value.trim(), poses: poses.map(({ alias, file }) => ({ alias: alias.trim(), file })),
    };
}

/** Enseña los avisos en su sitio. Devuelve si se puede guardar. */
function check(): boolean {
    const problems = problemsOf(readForm(), original, project);
    formDialog.querySelectorAll<HTMLElement>('.problem').forEach((element) => { element.textContent = ''; element.classList.remove('is-hint'); });
    formDialog.querySelectorAll('[aria-invalid]').forEach((element) => element.removeAttribute('aria-invalid'));
    for (const { field, message } of problems) {
        const control = formDialog.querySelector<HTMLElement>(`[data-field="${field}"]`);
        const slot = formDialog.querySelector(`[data-problem="${field}"]`) ?? control?.parentElement!.querySelector('.problem');
        // Lo que aún no se ha tocado no se regaña hasta intentar guardar.
        if (!strict && !touched.has(field.split('.')[0])) continue;
        if (slot && !slot.textContent) slot.textContent = message;
        control?.setAttribute('aria-invalid', 'true');
    }
    const hint = input('voicePrefix').parentElement!.querySelector('.problem')!;
    if (input('voicePrefix').disabled && !hint.textContent) {
        hint.textContent = 'Fijo: ya hay grabaciones con este prefijo.';
        hint.classList.add('is-hint');
    }
    return problems.length === 0;
}

function renderPoses() {
    const folder = input('folder').value;
    const images = imagesIn(folder, project.sprites);
    posesList.replaceChildren(...poses.map((pose, index) => {
        const name = h('input', { value: pose.alias, placeholder: 'feliz', 'aria-label': 'Nombre de la pose', autocomplete: 'off', spellcheck: 'false', 'data-field': `poses.${index}` });
        name.addEventListener('input', () => { pose.alias = name.value; touched.add('poses'); check(); });
        name.addEventListener('change', () => { name.value = pose.alias = toName(pose.alias); check(); });

        const missing = pose.file && !images.includes(pose.file.replace(/\.\w+$/, ''));
        const select = h('select', { 'aria-label': 'Imagen' },
            ...(missing || !pose.file ? [new Option(pose.file ? `${pose.file} (no existe)` : 'Elige una imagen', pose.file)] : []),
            ...images.map((image) => new Option(image, image)));
        select.value = missing ? pose.file : pose.file.replace(/\.\w+$/, '');
        select.addEventListener('change', () => { pose.file = select.value; renderPoses(); });

        const first = h('button', { type: 'button', class: 'btn btn--icon', html: icon('up'), title: 'Poner la primera', 'aria-label': 'Poner la primera', disabled: index === 0 });
        first.addEventListener('click', () => { poses.unshift(...poses.splice(index, 1)); renderPoses(); });
        const drop = h('button', { type: 'button', class: 'btn btn--icon btn--danger', html: icon('trash'), title: 'Quitar pose', 'aria-label': `Quitar la pose ${pose.alias}` });
        drop.addEventListener('click', () => { poses.splice(index, 1); touched.add('poses'); renderPoses(); });
        return h('div', { class: 'pose-row' }, sprite(pathOf(folder) + pose.file), name, select, first, drop,
            h('small', { class: 'problem', 'data-problem': `poses.${index}`, role: 'alert' }));
    }));

    const spare = images.filter((image) => !poses.some(({ file }) => file.replace(/\.\w+$/, '') === image));
    byId('spare').hidden = spare.length === 0;
    byId('spare-list').replaceChildren(
        ...spare.map((image) => h('button', { type: 'button', class: 'spare', on: { click: () => addPoses([image]) } }, sprite(`${pathOf(folder)}${image}`), image)),
        ...(spare.length > 1 ? [h('button', { type: 'button', class: 'btn', on: { click: () => addPoses(spare) } }, 'Añadir todas')] : []));
    check();
}

function addPoses(images: string[]) {
    for (const file of images) poses.push({ file, alias: aliasFor(file, input('id').value, poses.map(({ alias }) => alias)) });
    touched.add('poses');
    renderPoses();
}

for (const field of ['name', 'id', 'voicePrefix', 'folder']) {
    input(field).addEventListener('input', () => {
        touched.add(field);
        if (!original) {
            const derived = derive(touched.has('id') ? input('id').value : input('name').value, project.characters);
            if (!touched.has('id')) input('id').value = derived.id;
            if (!touched.has('voicePrefix')) input('voicePrefix').value = derived.voicePrefix;
            if (!touched.has('folder')) listFolders(input('id').value.trim());
        }
        // Otra carpeta, otras imágenes.
        if (field === 'folder' || (!original && !touched.has('folder'))) renderPoses();
        else check();
    });
}

async function newFolder() {
    const current = input('folder').value || input('id').value.trim();
    const answer = await ask({
        title: 'Nueva carpeta',
        message: 'Se crea en public/assets/sprites. Con / haces una subcarpeta, por ejemplo una por cada ropa.',
        input: { label: 'Nombre', value: /^[\w-]/.test(current) ? (project.spriteFolders.includes(current) ? `${current}/` : current) : '', validate: (path) => folderProblem(path, project.spriteFolders) },
        actions: [{ value: 'create', label: 'Crear carpeta' }],
    });
    if (!answer) return;
    try {
        await createSpriteFolder(answer.text);
        project.spriteFolders = (await loadProject()).spriteFolders;
    } catch (error) {
        return toast((error as Error).message, true);
    }
    touched.add('folder');
    listFolders(answer.text);
    renderPoses();
    toast(`Carpeta ${answer.text} creada. Arrastra aquí sus imágenes.`);
}
byId('btn-folder').addEventListener('click', newFolder);

async function upload(files: File[]) {
    const folder = input('folder').value;
    if (!folder) {
        touched.add('name');
        check();
        return toast('Escribe primero el nombre: las imágenes van en su carpeta.', true);
    }
    if (!/^[\w-]+(\/[\w-]+)*$/.test(folder)) return toast('En esta carpeta no se pueden subir imágenes. Ponlas a mano.', true);
    touched.add('folder'); // aunque cambie el ID, las imágenes se quedan donde están
    const added: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
        const [, base, extension] = /^(.*)\.(\w+)$/.exec(file.name) ?? [, file.name, ''];
        const name = toName(base!, /[^\w-]/g).toLowerCase() || 'pose';
        try {
            await uploadSprite(`${folder}/${name}.${extension!.toLowerCase()}`, file);
            added.push(name);
        } catch (error) {
            failed.push(`${file.name}: ${(error as Error).message}`);
        }
    }
    if (added.length) {
        const { sprites, spriteFolders } = await loadProject();
        Object.assign(project, { sprites, spriteFolders });
        sprite = createSprites();
        listFolders(folder);
        addPoses(added);
    }
    if (failed.length) await ask({ title: failed.length === 1 ? 'Una imagen no se subió' : `${failed.length} imágenes no se subieron`, message: failed.join(' · '), actions: [] });
}
onChooseFiles(byId('drop'), upload);
onDropFiles(formDialog, upload); // soltar fuera de la zona no debe abrir la imagen en la pestaña

/** Poses usadas en escenas que desaparecen con estos cambios. */
async function lostPoses(): Promise<string | null> {
    if (!original) return null;
    const kept = poses.map(({ alias }) => alias);
    const gone = (original.poses as PoseDraft[]).map(({ alias }) => alias).filter((alias) => !kept.includes(alias));
    if (!gone.length) return null;
    const { scenes } = await characterUses(original.id);
    const lines = gone.map((alias) => ({ alias, in: scenes.filter(({ poses: used }) => used.includes(alias)).map(({ scene }) => scene) }))
        .filter((pose) => pose.in.length).map((pose) => `«${pose.alias}» se usa en ${sceneList(pose.in)}.`);
    return lines.length ? lines.join(' ') : null;
}

byId('char-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    strict = true;
    if (!check()) return formDialog.querySelector<HTMLElement>('[aria-invalid]')?.focus();
    const character = readForm();
    try {
        const lost = await lostPoses();
        if (lost && !await ask({
            title: 'Hay escenas que usan esas poses',
            message: `${lost} Si sigues, el editor te avisará en esas líneas para que elijas otra.`,
            actions: [{ value: 'ok', label: 'Guardar igualmente' }],
        })) return;
    } catch (error) {
        return toast((error as Error).message, true);
    }
    const previous = original;
    const characters = previous
        ? project.characters.map((item) => (item.id === previous.id ? character : item))
        : [...project.characters, character];
    if (!await store(characters)) return;
    formDialog.close();
    renderList();
    toast(`${character.name} guardado en el proyecto`);
});

async function cancel() {
    if (JSON.stringify(readForm()) === before || await ask({
        title: '¿Descartar los cambios?', message: 'Lo que cambiaste en este personaje se perderá.',
        actions: [{ value: 'ok', label: 'Descartar', danger: true }],
    })) formDialog.close();
}
byId('btn-cancel').addEventListener('click', cancel);
formDialog.addEventListener('cancel', (event) => {
    if (event.target !== formDialog) return; // el selector de archivos también lanza `cancel`
    event.preventDefault();
    void cancel();
});
byId('btn-new').addEventListener('click', () => openForm());

// ─── Personajes de versiones anteriores ───────────────────────────────────────

/** Antes se guardaban en este navegador. Los que no coincidan con el proyecto se ofrecen una vez. */
async function offerRescue() {
    const clean = ({ id, name, basePath, voicePrefix, poses: list }: CharacterData): CharacterData => ({
        id, name, basePath, voicePrefix: voicePrefix ?? '',
        poses: (list ?? []).filter((pose) => pose?.alias && pose.file).map((pose) => ({ alias: pose!.alias, file: pose!.file })),
    });
    const stored = (await db.characters.toArray()).map(clean);
    const different = stored.filter((old) => JSON.stringify(old) !== JSON.stringify(project.characters.find(({ id }) => id === old.id)));
    const notice = byId('rescue');
    notice.hidden = different.length === 0;
    if (!different.length) return;
    const finish = async () => { await db.characters.clear(); notice.hidden = true; renderList(); };
    notice.replaceChildren(
        h('p', {}, `En este navegador hay versiones antiguas que no están en el proyecto: ${different.map(({ name }) => name).join(', ')}.`),
        h('button', { type: 'button', class: 'btn btn--primary', on: { click: async () => {
            const kept = project.characters.map((item) => different.find(({ id }) => id === item.id) ?? item);
            const added = different.filter(({ id }) => !project.characters.some((item) => item.id === id));
            if (await store([...kept, ...added])) await finish();
        } } }, 'Pasarlos al proyecto'),
        h('button', { type: 'button', class: 'btn', on: { click: async () => {
            if (await ask({ title: '¿Descartar las versiones antiguas?', message: 'Se borran de este navegador y no se pueden recuperar. Los personajes del proyecto quedan como están.',
                actions: [{ value: 'ok', label: 'Descartar', danger: true }] })) await finish();
        } } }, 'Descartar'));
}

try {
    await reload();
    renderList();
    await offerRescue();
    // Desde el panel «Reparto» del guion se llega con el formulario abierto.
    if (new URLSearchParams(location.search).has('new')) {
        history.replaceState(null, '', location.pathname);
        openForm();
    }
} catch (error) {
    toast(`No se pudo leer el proyecto: ${(error as Error).message}`, true);
}
