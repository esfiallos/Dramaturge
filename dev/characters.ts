// dev/characters.ts — personajes del proyecto: se guardan en public/characters.json.

import { db } from '../src/core/database/db.ts';
import type { CharacterData, CharacterFact } from '../src/core/models/Character.ts';
import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { icon } from '../src/ui/icons.ts';
import { aliasFor, derive, dossierOf, folderOf, idFrom, imagesIn, ownerOf, pathOf, problemsOf, styleName, styleOf, styleProblem, stylesIn, takesWith, type PoseDraft } from './characters/rules.ts';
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
/** Datos de la ficha. `saved`: su ID no cambia, los guiones lo usan. */
let facts: (CharacterFact & { saved: boolean })[] = [];
/** Estilo elegido: adónde van las imágenes. Vacío: la carpeta del personaje. */
let style = '';
/** Campos escritos a mano: ya no se rellenan solos. */
let touched = new Set<string>();
/** Se enseñan todos los avisos: ya se intentó guardar. */
let strict = false;
let submitted = false;
/** Es nuevo y ya se ha creado algo en su carpeta. */
let started = false;
let before = '';

function openForm(character: CharacterData | null = null) {
    original = character;
    poses = ((character?.poses ?? []) as PoseDraft[]).map((pose) => ({ ...pose, was: pose.alias }));
    facts = (character?.facts ?? []).map((fact) => ({ ...fact, saved: true }));
    submitted = false;
    style = '';
    started = false;
    touched = new Set();
    strict = character !== null;
    byId('form-title').textContent = character ? `Editar a ${character.name}` : 'Nuevo personaje';
    input('name').value = character?.name ?? '';
    input('id').value = character?.id ?? '';
    input('id').disabled = false;
    input('voicePrefix').value = character?.voicePrefix ?? '';
    input('voicePrefix').disabled = Boolean(character && takesWith(character.voicePrefix, project.voices).length);
    input('role').value = character?.role ?? '';
    input('about').value = character?.about ?? '';
    renderFacts();
    renderPoses();
    before = JSON.stringify(readForm());
    formDialog.showModal();
    input('name').focus();
}

/** La carpeta es suya y no se elige: la que tenía, o la de su ID si es nuevo. */
const ownFolder = () => (original ? folderOf(original.basePath) : input('id').value.trim());

const BASE = 'Base';

/** Su carpeta y sus estilos. */
function renderStyles() {
    const folder = ownFolder();
    byId('folder').textContent = folder ? `sprites/${folder}/` : 'Se crea con el ID';
    const shared = original && ownerOf(folder, project.characters.filter(({ id }) => id !== original!.id));
    byId('folder-note').textContent = shared ? `También la usa ${shared.name}: verás sus imágenes mezcladas.` : 'Solo suya. Los demás personajes no la ven.';

    const styles = stylesIn(folder, project.spriteFolders);
    if (!styles.includes(style)) style = '';
    const images = imagesIn(folder, project.sprites);
    byId('styles').replaceChildren(
        ...['', ...styles].map((name) => {
            const count = images.filter((image) => styleOf(image) === name).length;
            return h('button', { type: 'button', class: 'style', 'aria-pressed': String(name === style), on: { click: () => { style = name; renderPoses(); } } },
                name || BASE, h('small', {}, count === 1 ? '1 imagen' : `${count} imágenes`));
        }),
        h('button', { type: 'button', class: 'style', html: `${icon('plus')}Nuevo estilo`, on: { click: newStyle } }));
    byId('drop-folder').textContent = folder ? [folder, style].filter(Boolean).join('/') : 'su carpeta';
}

function readForm(): CharacterData {
    const folder = ownFolder();
    return {
        id: input('id').value.trim(), name: input('name').value.trim(), basePath: folder && pathOf(folder),
        voicePrefix: input('voicePrefix').value.trim(), poses: poses.map(({ alias, file }) => ({ alias: alias.trim(), file })),
        ...dossierOf(input('role').value, input('about').value, facts),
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
        if (field.startsWith('facts') ? !submitted : !strict && !touched.has(field.split('.')[0]) && !(field === 'id' && input('id').value)) continue;
        if (slot && !slot.textContent) slot.textContent = message;
        control?.setAttribute('aria-invalid', 'true');
    }
    const hint = input('voicePrefix').parentElement!.querySelector('.problem')!;
    if (input('voicePrefix').disabled && !hint.textContent) {
        hint.textContent = 'Fijo: ya hay grabaciones con este prefijo.';
        hint.classList.add('is-hint');
    }
    // Con imágenes dentro, su carpeta ya no puede cambiar de nombre.
    const idHint = input('id').parentElement!.querySelector('.problem')!;
    if (!original && input('id').disabled && !idHint.textContent) {
        idHint.textContent = 'Fijo: su carpeta ya está creada.';
        idHint.classList.add('is-hint');
    }
    return problems.length === 0;
}

function renderPoses() {
    renderStyles();
    input('id').disabled = Boolean(original) || started || poses.length > 0;
    const folder = ownFolder();
    const images = imagesIn(folder, project.sprites);
    posesList.replaceChildren(...poses.map((pose, index) => {
        const name = h('input', { value: pose.alias, placeholder: 'feliz', 'aria-label': 'Nombre de la pose', autocomplete: 'off', spellcheck: 'false', 'data-field': `poses.${index}` });
        name.addEventListener('input', () => { pose.alias = name.value; touched.add('poses'); check(); });
        name.addEventListener('change', () => { name.value = pose.alias = toName(pose.alias); check(); });

        const missing = pose.file && !images.includes(pose.file.replace(/\.\w+$/, ''));
        const select = h('select', { 'aria-label': 'Imagen' },
            ...(missing || !pose.file ? [new Option(pose.file ? `${pose.file} (no existe)` : 'Elige una imagen', pose.file)] : []),
            ...['', ...stylesIn(folder, project.spriteFolders)].flatMap((name) => {
                const options = images.filter((image) => styleOf(image) === name).map((image) => new Option(image.slice(name && name.length + 1), image));
                return options.length ? [h('optgroup', { label: name || BASE }, ...options)] : [];
            }));
        select.value = missing ? pose.file : pose.file.replace(/\.\w+$/, '');
        select.addEventListener('change', () => { pose.file = select.value; renderPoses(); });

        const first = h('button', { type: 'button', class: 'btn btn--icon', html: icon('up'), title: 'Poner la primera', 'aria-label': 'Poner la primera', disabled: index === 0 });
        first.addEventListener('click', () => { poses.unshift(...poses.splice(index, 1)); renderPoses(); });
        const drop = h('button', { type: 'button', class: 'btn btn--icon btn--danger', html: icon('trash'), title: 'Quitar pose', 'aria-label': `Quitar la pose ${pose.alias}` });
        drop.addEventListener('click', () => { poses.splice(index, 1); touched.add('poses'); renderPoses(); });
        return h('div', { class: 'pose-row' }, sprite(pathOf(folder) + pose.file), name, select, first, drop,
            h('small', { class: 'problem', 'data-problem': `poses.${index}`, role: 'alert' }));
    }));

    const spare = images.filter((image) => styleOf(image) === style && !poses.some(({ file }) => file.replace(/\.\w+$/, '') === image));
    byId('spare').hidden = spare.length === 0;
    byId('spare-list').replaceChildren(
        ...spare.map((image) => h('button', { type: 'button', class: 'spare', on: { click: () => addPoses([image]) } }, sprite(`${pathOf(folder)}${image}`), image.slice(style && style.length + 1))),
        ...(spare.length > 1 ? [h('button', { type: 'button', class: 'btn', on: { click: () => addPoses(spare) } }, 'Añadir todas')] : []));
    check();
}

function renderFacts() {
    byId('facts-list').replaceChildren(...facts.map((fact, index) => {
        const code = h('code');
        const showCode = () => { code.textContent = fact.secret && fact.id ? `reveal ${input('id').value || '…'}.${fact.id}` : ''; };
        const label = h('input', { value: fact.label, placeholder: 'Su miedo', 'aria-label': 'Nombre del dato', autocomplete: 'off', 'data-field': `facts.${index}` });
        label.addEventListener('input', () => {
            fact.label = label.value;
            if (!fact.saved) fact.id = idFrom(label.value, facts.filter((other) => other !== fact).map(({ id }) => id));
            showCode();
            check();
        });
        const text = h('textarea', { rows: '2', placeholder: 'No soporta el sonido del mar.', 'aria-label': 'Texto del dato' }, fact.text);
        text.addEventListener('input', () => { fact.text = text.value; check(); });
        const secret = h('input', { type: 'checkbox', checked: Boolean(fact.secret) });
        secret.addEventListener('change', () => { fact.secret = secret.checked; showCode(); });
        const drop = h('button', { type: 'button', class: 'btn btn--icon btn--danger', html: icon('trash'), title: 'Quitar dato', 'aria-label': `Quitar el dato ${fact.label}`,
            on: { click: () => { facts.splice(index, 1); renderFacts(); check(); } } });
        showCode();
        return h('div', { class: 'fact-row' }, label, h('label', { title: 'El jugador verá ??? hasta que el guion lo descubra' }, secret, 'Secreto'), drop, text, code,
            h('small', { class: 'problem', 'data-problem': `facts.${index}`, role: 'alert' }));
    }));
}
byId('btn-fact').addEventListener('click', () => {
    facts.push({ id: '', label: '', text: '', secret: true, saved: false });
    renderFacts();
    byId('facts-list').lastElementChild!.querySelector('input')!.focus();
});

function addPoses(images: string[]) {
    for (const file of images) poses.push({ file, alias: aliasFor(file, input('id').value, poses.map(({ alias }) => alias)) });
    touched.add('poses');
    renderPoses();
}

for (const field of ['name', 'id', 'voicePrefix']) {
    input(field).addEventListener('input', () => {
        touched.add(field);
        if (original) return void check();
        const fixed = touched.has('id') || input('id').disabled;
        const derived = derive(fixed ? input('id').value : input('name').value, project.characters);
        if (!fixed) input('id').value = derived.id;
        if (!touched.has('voicePrefix')) input('voicePrefix').value = derived.voicePrefix;
        // Otro ID, otra carpeta.
        renderPoses();
    });
}

/** Su carpeta, o null si aún no se puede crear nada en ella; entonces dice por qué. */
function folderToWrite(): string | null {
    const folder = ownFolder();
    const problem = original ? null : problemsOf(readForm(), null, project).find(({ field }) => field === 'id');
    if (problem) {
        touched.add('name'); // `id` no: dejaría de rellenarse solo
        check();
        toast(input('name').value.trim() ? problem.message : 'Escribe primero el nombre: las imágenes van en su carpeta.', true);
        return null;
    }
    if (/^[\w-]+(\/[\w-]+)*$/.test(folder)) return folder;
    toast('En esta carpeta no se puede escribir desde aquí. Pon las imágenes a mano.', true);
    return null;
}

async function newStyle() {
    const folder = folderToWrite();
    if (!folder) return;
    const answer = await ask({
        title: 'Nuevo estilo',
        message: `Crea una carpeta dentro de ${folder}, solo para este personaje. Sus poses llevarán el nombre delante: uniforme_feliz.`,
        input: { label: 'Nombre', value: '', validate: (text) => styleProblem(text, stylesIn(folder, project.spriteFolders)) },
        actions: [{ value: 'create', label: 'Crear estilo' }],
    });
    if (!answer) return;
    const name = styleName(answer.text);
    try {
        await createSpriteFolder(`${folder}/${name}`);
        project.spriteFolders = (await loadProject()).spriteFolders;
    } catch (error) {
        return toast((error as Error).message, true);
    }
    started = true;
    style = name;
    renderPoses();
    toast(`Estilo ${name} creado. Arrastra aquí sus imágenes.`);
}

async function upload(files: File[]) {
    const folder = folderToWrite();
    if (!folder) return;
    const into = style ? `${style}/` : '';
    const added: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
        const [, base, extension] = /^(.*)\.(\w+)$/.exec(file.name) ?? [, file.name, ''];
        const name = toName(base!, /[^\w-]/g).toLowerCase() || 'pose';
        try {
            await uploadSprite(`${folder}/${into}${name}.${extension!.toLowerCase()}`, file);
            added.push(into + name);
        } catch (error) {
            failed.push(`${file.name}: ${(error as Error).message}`);
        }
    }
    if (added.length) {
        const { sprites, spriteFolders } = await loadProject();
        Object.assign(project, { sprites, spriteFolders });
        sprite = createSprites();
        started = true;
        addPoses(added);
    }
    if (failed.length) await ask({ title: failed.length === 1 ? 'Una imagen no se subió' : `${failed.length} imágenes no se subieron`, message: failed.join(' · '), actions: [] });
}
onChooseFiles(byId('drop'), upload);
onDropFiles(formDialog, upload); // soltar fuera de la zona no debe abrir la imagen en la pestaña

/** Poses y datos usados en escenas que desaparecen con estos cambios. */
async function lostNames(): Promise<string | null> {
    if (!original) return null;
    const kept = poses.map(({ alias }) => alias);
    const gone = (original.poses as PoseDraft[]).map(({ alias }) => alias).filter((alias) => !kept.includes(alias));
    const goneFacts = (original.facts ?? []).filter(({ id }) => !facts.some((fact) => fact.id === id));
    if (!gone.length && !goneFacts.length) return null;
    const { scenes } = await characterUses(original.id);
    const lines = gone.map((alias) => ({ alias, in: scenes.filter(({ poses: used }) => used.includes(alias)).map(({ scene }) => scene) }))
        .filter((pose) => pose.in.length).map((pose) => `«${pose.alias}» se usa en ${sceneList(pose.in)}.`);
    for (const { id, label } of goneFacts) {
        const used = scenes.filter((scene) => scene.facts.includes(id)).map(({ scene }) => scene);
        if (used.length) lines.push(`El dato «${label}» se descubre en ${sceneList(used)}.`);
    }
    return lines.length ? lines.join(' ') : null;
}

byId('char-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    strict = submitted = true;
    if (!check()) return formDialog.querySelector<HTMLElement>('[aria-invalid]')?.focus();
    const character = readForm();
    try {
        const lost = await lostNames();
        if (lost && !await ask({
            title: 'Hay escenas que usan lo que has quitado',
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
    const different = stored.filter((old) => {
        // Entonces no había fichas: no cuentan como diferencia, ni se pierden al recuperar.
        const current = project.characters.find(({ id }) => id === old.id);
        return !current || JSON.stringify(old) !== JSON.stringify(clean(current));
    });
    const notice = byId('rescue');
    notice.hidden = different.length === 0;
    if (!different.length) return;
    const finish = async () => { await db.characters.clear(); notice.hidden = true; renderList(); };
    notice.replaceChildren(
        h('p', {}, `En este navegador hay versiones antiguas que no están en el proyecto: ${different.map(({ name }) => name).join(', ')}.`),
        h('button', { type: 'button', class: 'btn btn--primary', on: { click: async () => {
            const kept = project.characters.map((item) => ({ ...item, ...different.find(({ id }) => id === item.id) }));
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
    // Desde el guion se llega con el formulario abierto.
    const query = new URLSearchParams(location.search);
    if (location.search) history.replaceState(null, '', location.pathname);
    const asked = project.characters.find(({ id }) => id === query.get('id'));
    if (asked) openForm(asked);
    else if (query.has('new')) openForm();
} catch (error) {
    toast(`No se pudo leer el proyecto: ${(error as Error).message}`, true);
}
