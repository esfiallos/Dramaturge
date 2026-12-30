// dev/languages.ts — traducir la novela: se guarda en public/languages.json y public/lang/<id>.json.

import { NOVEL } from '../src/novel.ts';
import { h } from '../src/ui/dom.ts';
import { ENGINE_TEXTS, type Languages, NO_LANGUAGES, saveLanguage } from '../src/ui/language.ts';
import ENGINE from '../src/ui/lang/en.ts';
import { ask } from './editor/dialog.ts';
import { collectTexts, progress, sortTexts, textProblem, type TextEntry, type TextGroup, type Texts, unusedTexts } from './languages/rules.ts';
import { loadProject, loadScripts, openInterface, openLanguages, openStory, openTexts, openTitles, ProjectError, saveLanguages, saveTexts } from './project.ts';
import { sceneName } from './scenes/rules.ts';
import { toast } from './shared/shell.ts';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picker = byId<HTMLSelectElement>('language');
const adder = byId<HTMLSelectElement>('add-language');
const search = byId<HTMLInputElement>('search');
const onlyMissing = byId<HTMLInputElement>('only-missing');

/** Los que se ofrecen, cada uno en su propio idioma. */
const OFFERED = ['es', 'en', 'pt-BR', 'pt', 'fr', 'it', 'de', 'ca', 'gl', 'eu', 'nl', 'pl', 'ru', 'uk', 'tr', 'ar', 'hi', 'id', 'vi', 'th', 'ja', 'ko', 'zh-Hans', 'zh-Hant'];
const ownName = (id: string) => {
    const name = new Intl.DisplayNames([id], { type: 'language' }).of(id) ?? id;
    return name.charAt(0).toLocaleUpperCase(id) + name.slice(1);
};
const UNUSED = 'unused';
const KINDS = [['story', 'La historia'], ['data', 'Datos'], ['engine', 'El motor']] as const;

let file: Languages = NO_LANGUAGES;
let fileVersion: string | null = null;
let groups: TextGroup[] = [];
/** Idioma, sección y traducciones abiertas. */
let language = '';
let group = '';
let texts: Texts = {};
let textsVersion: string | null = null;
/** Lo que el motor ya trae traducido a este idioma. */
let engineTexts: Texts = {};

async function reload(): Promise<void> {
    const [project, scripts, { titles }, { moments }, languages, { ui }] = await Promise.all([loadProject(), loadScripts(), openTitles(), openStory(), openLanguages(), openInterface()]);
    const byScene = new Map(scripts.scenes.map(({ scene, text }) => [scene, text]));
    groups = collectTexts({
        scenes: project.sceneList.map(({ scene }) => ({ scene, name: sceneName(project.sceneList, scene), text: byScene.get(scene) ?? '' })),
        puzzles: scripts.puzzles, characters: project.characters, places: project.places, items: project.items, titles, cgs: project.cgs, moments, endings: project.endings, ui,
        novel: [NOVEL.title, NOVEL.subtitle], engine: Object.keys(ENGINE),
    });
    file = languages.file;
    fileVersion = languages.version;
    await openLanguage(file.languages.some(({ id }) => id === language) ? language : file.languages[0]?.id ?? '');
}

async function openLanguage(id: string): Promise<void> {
    language = id;
    texts = {};
    textsVersion = null;
    engineTexts = { ...(await ENGINE_TEXTS[id]?.())?.default };
    if (id) ({ texts, version: textsVersion } = await openTexts(id));
    render();
}

/** Los cambios se guardan de uno en uno: cada uno parte de lo que dejó el anterior. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue(action: () => Promise<void>): void {
    queue = queue.then(action).catch(async (error) => {
        const conflict = error instanceof ProjectError && error.status === 409;
        toast(conflict ? 'Las traducciones cambiaron en otra ventana. Ya están al día: repite el cambio.' : (error as Error).message, true);
        await reload().catch(render);
    });
}

function translate(source: string, value: string): void {
    const id = language;
    enqueue(async () => {
        if (id !== language) return;
        const next = sortTexts(groups, { ...texts, [source]: value });
        ({ version: textsVersion } = await saveTexts(id, next, textsVersion));
        texts = next;
        renderGroups();
    });
}

// ─── Dibujo ───────────────────────────────────────────────────────────────────

function render(): void {
    picker.replaceChildren(...file.languages.map(({ id, name }) => h('option', { value: id }, name)));
    picker.value = language;
    const taken = new Set([file.source, ...file.languages].map(({ id }) => id));
    adder.replaceChildren(h('option', { value: '' }, 'Añadir idioma…'), ...OFFERED.filter((id) => !taken.has(id)).map((id) => h('option', { value: id }, ownName(id))));
    for (const id of ['btn-play', 'btn-remove']) byId(id).hidden = !language;
    for (const element of [picker, onlyMissing]) element.closest('label')!.hidden = !language;
    search.hidden = !language;
    renderGroups();
    renderTexts();
}

function renderGroups(): void {
    const box = byId('groups');
    const label = byId('language-progress');
    if (!language) {
        label.textContent = `La novela solo está en ${file.source.name}`;
        return box.replaceChildren(h('p', { class: 'blank' }, 'Aquí saldrán las partes de la novela.'));
    }
    const unused = unusedTexts(groups, texts);
    if (group !== UNUSED && !groups.some(({ id }) => id === group)) group = groups[0]?.id ?? '';
    if (group === UNUSED && !unused.length) group = groups[0]?.id ?? '';

    const total = progress(groups.flatMap(({ entries }) => entries), texts, engineTexts);
    label.textContent = total.done === total.total ? 'Todo traducido' : `${total.done} de ${total.total} textos`;
    const row = (id: string, name: string, count: string, isDone: boolean) => h('button', {
        type: 'button', class: `group${isDone ? ' is-done' : ''}`, 'aria-current': id === group ? 'true' : null,
        on: { click: () => { group = id; renderGroups(); renderTexts(); } },
    }, name, h('small', {}, count));
    box.replaceChildren(
        ...KINDS.flatMap(([kind, title]) => {
            const own = groups.filter((item) => item.kind === kind);
            return own.length ? [h('h3', {}, title), ...own.map(({ id, name, entries }) => {
                const { done, total } = progress(entries, texts, engineTexts);
                return row(id, name, `${done}/${total}`, done === total);
            })] : [];
        }),
        ...(unused.length ? [h('h3', {}, 'Para revisar'), row(UNUSED, 'Ya no se usan', String(unused.length), false)] : []));
}

function renderTexts(): void {
    const box = byId('texts');
    box.scrollTop = 0;
    if (!language) {
        return box.replaceChildren(h('p', { class: 'blank' },
            'Añade un idioma, arriba a la derecha. El jugador podrá elegirlo en Ajustes; lo que no traduzcas se verá en el original.'));
    }
    const query = search.value.trim().toLocaleLowerCase();
    if (group === UNUSED && !query) {
        return box.replaceChildren(h('p', { class: 'blank' }, 'El original cambió o se borró. Copia lo que te sirva a su texto nuevo y elimina el resto.'),
            ...unusedTexts(groups, texts).map((source) => h('div', { class: 'text' },
                h('div', { class: 'text__source' }, source, h('p', {}, `→ ${texts[source]}`)),
                h('button', { type: 'button', class: 'btn btn--danger', on: { click: () => { translate(source, ''); enqueue(async () => renderTexts()); } } }, 'Eliminar'))));
    }
    // Al buscar se mira en toda la novela.
    const from = query ? groups : groups.filter(({ id }) => id === group);
    const shown = from.flatMap(({ entries }) => entries).filter(({ text }) =>
        (!onlyMissing.checked || !(texts[text] || engineTexts[text]))
        && (!query || `${text}\n${texts[text] ?? ''}`.toLocaleLowerCase().includes(query)));
    box.replaceChildren(...(shown.length ? shown.map(textRow)
        : [h('p', { class: 'blank' }, query ? 'Ningún texto dice eso.' : 'Aquí está todo traducido.')]));
}

function textRow({ text, note }: TextEntry): HTMLElement {
    const problem = h('p', { class: 'text__problem' });
    const input = h('textarea', { lang: language, rows: 1, spellcheck: 'true', 'aria-label': `Traducción de: ${text}`, placeholder: engineTexts[text] ?? '' });
    input.value = texts[text] ?? '';
    const check = () => { problem.textContent = textProblem(text, input.value.trim()) ?? ''; };
    input.addEventListener('input', check);
    input.addEventListener('change', () => translate(text, input.value.trim()));
    check();
    return h('div', { class: 'text' }, h('p', { class: 'text__note' }, note), h('p', { class: 'text__source' }, text), input, problem);
}

// ─── Barra ────────────────────────────────────────────────────────────────────

picker.addEventListener('change', () => enqueue(() => openLanguage(picker.value)));
onlyMissing.addEventListener('change', renderTexts);
search.addEventListener('input', renderTexts);
byId('btn-play').addEventListener('click', () => { saveLanguage(language); open('/', '_blank'); });

adder.addEventListener('change', () => {
    const id = adder.value;
    enqueue(async () => {
        const next = { ...file, languages: [...file.languages, { id, name: ownName(id) }] };
        ({ version: fileVersion } = await saveLanguages(next, fileVersion));
        file = next;
        toast(`${ownName(id)} añadido`);
        await openLanguage(id);
    });
});

byId('btn-remove').addEventListener('click', async () => {
    const id = language;
    const answer = await ask({
        title: `¿Quitar ${ownName(id)}?`, message: 'El jugador dejará de poder elegirlo. Las traducciones no se borran: si lo vuelves a añadir, ahí estarán.',
        actions: [{ value: 'ok', label: 'Quitar idioma', danger: true }],
    });
    if (!answer) return;
    enqueue(async () => {
        const next = { ...file, languages: file.languages.filter((item) => item.id !== id) };
        ({ version: fileVersion } = await saveLanguages(next, fileVersion));
        file = next;
        toast(`${ownName(id)} quitado`);
        await openLanguage(file.languages[0]?.id ?? '');
    });
});

// Al volver, por si hay textos nuevos. Si se está escribiendo, se espera.
addEventListener('focus', () => {
    if (document.activeElement?.matches('input, textarea') || document.querySelector('dialog[open]')) return;
    enqueue(reload);
});

await reload().catch((error) => toast(`No se pudo leer el proyecto: ${error.message}`, true));
