// dev/voices/dubbing.ts — doblaje de la escena abierta: escuchar, grabar, subir y emparejar.
// Lo usan la ficha del diálogo, el menú de su voz en el guion y el panel «Doblaje».

import { valuesOf } from '../../src/core/lang/format.ts';
import { h } from '../../src/ui/dom.ts';
import { icon, type IconName } from '../../src/ui/icons.ts';
import type { Statement } from '../../src/core/parser/Parser.ts';
import type { ScriptEditor } from '../editor/document.ts';
import { ask } from '../editor/dialog.ts';
import { deleteVoice, uploadVoice, type Project } from '../project.ts';
import { onChooseFiles, onDropFiles } from '../shared/drop.ts';
import { download, toast } from '../shared/shell.js';
import { baseOf, dialogueNear, matchFiles, nextVoice, numberLines, spareTakes, voiceLines, voiceSheet, type VoiceLine, type VoiceState } from './lines.ts';
import { recordLine } from './recorder.ts';

const ACCEPT = '.mp3,.ogg,.wav,.webm,.m4a';
export const STATE_LABELS: Record<VoiceState, string> = { ready: 'Grabada', pending: 'Falta grabar', none: 'Sin voz' };

interface Options {
    editor: ScriptEditor;
    getProject: () => Project;
    /** Vuelve a leer lo que hay en el disco. */
    refresh: () => Promise<void>;
    /** Escena abierta y nombre para los archivos descargados. */
    scene: () => { path: string; name: string };
}

export type Dubbing = ReturnType<typeof createDubbing>;

export function createDubbing({ editor, getProject, refresh, scene }: Options) {
    const lines = () => voiceLines(editor.statements(), getProject());
    const player = new Audio();
    let playing: string | null = null;
    let onPlaying = () => {};
    const stopped = () => { playing = null; onPlaying(); };
    player.addEventListener('ended', stopped);

    /** Escucha una grabación; si ya sonaba, la para. */
    function play(file: string) {
        player.pause();
        if (playing === file) return stopped();
        playing = file;
        // El nombre puede ser el mismo tras repetir la toma: sin esto sonaría la anterior.
        player.src = `/assets/audio/voice/${file}?t=${Date.now()}`;
        player.play().catch(() => { if (playing === file) { stopped(); toast(`No se pudo reproducir ${file}`, true); } });
        onPlaying();
    }

    /** `index`: qué diálogo es. Se busca de nuevo porque el guion pudo moverse mientras se grababa. */
    function setVoice(index: number, vo: string) {
        const line = lines()[index];
        if (line && (line.vo ?? '') !== vo) editor.setValues(line.statement, { ...valuesOf(line.statement.instruction), vo });
    }

    /** Guarda un audio para una línea y le da número si no lo tiene. */
    async function store(line: VoiceLine, blob: Blob, extension: string) {
        const project = getProject();
        const prefix = project.voicePrefixes[line.actor];
        if (!prefix) throw new Error(`${line.name} no tiene prefijo de voces: ponlo en Personajes.`);
        const vo = line.vo ?? nextVoice(line.actor, lines(), project);
        await uploadVoice(`${prefix}${vo}.${extension.toLowerCase()}`, blob, line.state === 'ready');
        project.voices = [...project.voices.filter((file) => file !== line.file), `${prefix}${vo}.${extension.toLowerCase()}`];
        setVoice(line.index, vo);
    }

    /** Otras líneas que suenan con el mismo archivo. */
    const sharing = (line: VoiceLine) => (line.vo
        ? lines().filter((other) => other.index !== line.index && other.actor === line.actor && other.vo === line.vo).length
            + getProject().voiceUses.filter((use) => use.scene !== scene().path && use.actor === line.actor && use.vo === line.vo).length
        : 0);

    async function canReplace(line: VoiceLine): Promise<boolean> {
        const others = sharing(line);
        if (line.state !== 'ready') return true;
        return Boolean(await ask({
            title: '¿Sustituir la grabación?',
            message: `${line.file} se pierde.${others ? ` También la usa${others === 1 ? ' otra línea' : `n otras ${others} líneas`}, que sonarán con la nueva.` : ''}`,
            actions: [{ value: 'ok', label: 'Sustituir', danger: true }],
        }));
    }

    async function attempt(action: () => Promise<void>) {
        try { await action(); } catch (error) { toast((error as Error).message, true); }
        await refresh().catch(() => {});
        render();
    }

    async function record(line: VoiceLine) {
        player.pause();
        stopped();
        const take = await recordLine(line);
        if (take && await canReplace(line)) await attempt(() => store(line, take.blob, take.extension));
    }

    async function upload(line: VoiceLine, file: File) {
        if (await canReplace(line)) await attempt(() => store(line, file, file.name.split('.').at(-1)!));
    }

    function choose(line: VoiceLine) {
        const input = h('input', { type: 'file', accept: ACCEPT });
        input.addEventListener('change', () => { if (input.files?.[0]) void upload(line, input.files[0]); });
        input.click();
    }

    /** Botones de una línea, iguales en la ficha y en el panel. */
    function controls(line: VoiceLine): HTMLElement {
        const button = (name: IconName, label: string, run: () => void, text = false) => h('button', {
            type: 'button', class: `btn ${text ? '' : 'btn--icon'}`, title: label, 'aria-label': label,
            html: icon(name) + (text ? label : ''), on: { click: run },
        });
        const ready = line.state === 'ready';
        const listening = ready && playing === line.file;
        const unknown = !(line.actor in getProject().voicePrefixes);
        if (unknown) return h('div', { class: 'voice__buttons muted' }, 'Este personaje no existe.');
        return h('div', { class: 'voice__buttons' },
            ready ? button(listening ? 'pause' : 'play', listening ? 'Parar' : 'Escuchar', () => play(line.file!)) : null,
            button('mic', ready ? 'Volver a grabar' : 'Grabar', () => void record(line), !ready),
            button('folder', 'Subir un audio', () => choose(line)),
            line.vo ? button('close', 'Quitar la voz de esta línea', () => { setVoice(line.index, ''); render(); }) : null);
    }

    // ─── Menú de la voz, junto a su diálogo ───────────────────────────────────

    const menu = h('div', { class: 'voice-menu', popover: 'auto', role: 'dialog', 'aria-label': 'Voz del diálogo' });
    document.body.append(menu);
    let menuLine = -1;
    menu.addEventListener('toggle', (event) => {
        if ((event as ToggleEvent).newState !== 'closed') return;
        menuLine = -1;
        if (playing && !panel.open) { player.pause(); stopped(); }
    });

    function renderMenu() {
        const all = lines();
        const line = all[menuLine];
        if (!line) return;
        const project = getProject();
        const prefix = project.voicePrefixes[line.actor];
        const pick = (vo: string) => { setVoice(line.index, vo); menu.hidePopover(); };
        const free = prefix ? nextVoice(line.actor, all, project) : null;
        const takes = spareTakes(all, scene().path, project).filter(({ actor, vo }) => actor === line.actor && vo && vo !== line.vo);
        const name = line.file ?? (line.vo ? `${prefix ?? ''}${line.vo}` : '');
        menu.replaceChildren(...[
            h('p', {}, h('strong', {}, `Voz de ${line.name}`), ' ', h('span', { class: 'voice__state', 'data-state': line.state }, STATE_LABELS[line.state]),
                name ? h('code', {}, name) : null),
            controls(line),
            free && line.state === 'none' ? h('button', { type: 'button', class: 'voice-menu__item', on: { click: () => pick(free) } },
                `Reservar ${prefix}${free}`, h('small', {}, 'El siguiente nombre libre, para grabarla después.')) : null,
            takes.length ? h('h3', {}, 'Ya grabadas, sin usar') : null,
            takes.length ? h('div', { class: 'voice-menu__takes' }, ...takes.map(({ file, vo }) => h('div', {},
                h('button', { type: 'button', class: 'btn btn--icon', 'aria-label': `Escuchar ${file}`, html: icon(playing === file ? 'pause' : 'play'), on: { click: () => play(file) } }),
                h('button', { type: 'button', class: 'voice-menu__item', title: `Usar ${file} en este diálogo`, on: { click: () => pick(vo!) } }, baseOf(file))))) : null,
            h('button', { type: 'button', class: 'voice-menu__item', on: { click: () => { menu.hidePopover(); openPanel(); } } }, 'Ver todo el doblaje…'),
        ].filter((item) => item !== null));
    }

    /** Abre el menú debajo de la voz, o encima si no cabe. */
    function openMenu(line: VoiceLine) {
        const box = editor.voiceBox(line.statement);
        menuLine = line.index;
        renderMenu();
        menu.showPopover();
        if (!box) return;
        const { offsetWidth, offsetHeight } = menu;
        const below = box.bottom + 6;
        menu.style.left = `${Math.max(8, Math.min(box.right - offsetWidth, innerWidth - offsetWidth - 8))}px`;
        menu.style.top = `${below + offsetHeight > innerHeight - 8 ? Math.max(8, box.top - offsetHeight - 6) : below}px`;
        menu.querySelector('button')?.focus();
    }

    const lineAt = (from: number) => lines().find(({ statement }) => statement.from === from);

    // ─── Panel ────────────────────────────────────────────────────────────────

    const summary = h('p', { role: 'status' });
    const bar = h('progress', { max: 1, 'aria-label': 'Líneas grabadas' });
    const who = h('select', { 'aria-label': 'Personaje' });
    const what = h('select', { 'aria-label': 'Estado' },
        new Option('Todas las líneas', ''), new Option('Solo lo que falta', 'missing'), new Option('Solo grabadas', 'ready'));
    const rows = h('div', { class: 'dub__rows' });
    const spare = h('div', { class: 'dub__spare' });
    const dropZone = h('label', { class: 'drop' }, 'Arrastra aquí varios audios, o ', h('u', {}, 'elígelos'),
        '. Se emparejan por nombre (VAL_003.mp3); los demás, en orden con lo que falta.',
        h('input', { type: 'file', accept: ACCEPT, multiple: true }));
    const numberButton = h('button', { type: 'button', class: 'btn', on: { click: number } }, 'Numerar lo que falta');
    const closeButton = h('button', { type: 'button', class: 'btn btn--primary', on: { click: () => panel.close() } }, 'Volver al guion');
    const panel = h('dialog', { class: 'dub' },
        h('header', {}, h('h2', {}, 'Doblaje de la escena'), h('div', { class: 'dub__bar' }, summary, bar, h('span', { class: 'spacer' }), who, what)),
        h('div', { class: 'dialog__body' }, dropZone, spare, rows),
        h('div', { class: 'dialog__actions' },
            numberButton,
            h('button', { type: 'button', class: 'btn', html: `${icon('save')}Guion para grabar (CSV)`, on: { click: sheet } }),
            h('span', { class: 'spacer' }), closeButton));
    document.body.append(panel);
    panel.addEventListener('close', () => { if (playing) { player.pause(); stopped(); } });
    who.addEventListener('change', render);
    what.addEventListener('change', render);

    function openPanel() { panel.showModal(); render(); }

    const visible = () => lines().filter((line) => (!who.value || line.actor === who.value)
        && (!what.value || (what.value === 'ready') === (line.state === 'ready')));

    function render() {
        renderMenu();
        if (!panel.open) return;
        const all = lines();
        const actors = new Map(all.map(({ actor, name }) => [actor, name]));
        const chosen = who.value;
        who.replaceChildren(new Option('Todos los personajes', ''), ...[...actors].map(([id, name]) => new Option(name, id)));
        who.value = actors.has(chosen) ? chosen : '';

        const scope = all.filter(({ actor }) => !who.value || actor === who.value);
        const ready = scope.filter(({ state }) => state === 'ready').length;
        summary.textContent = `${ready} de ${scope.length} grabadas`;
        bar.value = scope.length ? ready / scope.length : 0;
        numberButton.hidden = !all.some(({ state }) => state === 'none');

        const list = visible();
        rows.replaceChildren(...(list.length ? list.map(row)
            : [h('p', { class: 'blank' }, all.length ? 'No hay líneas con ese filtro.' : 'Esta escena todavía no tiene diálogos.')]));
        renderSpare(all);
    }

    function row(line: VoiceLine): HTMLElement {
        const others = sharing(line);
        const element = h('article', { class: 'dub__row', 'data-state': line.state },
            h('div', {},
                h('p', { class: 'dub__who' }, h('strong', {}, line.name), ` · ${line.pose}`,
                    h('span', { class: 'voice__state', 'data-state': line.state }, STATE_LABELS[line.state]),
                    h('code', {}, line.file ?? (line.vo ? `${getProject().voicePrefixes[line.actor] ?? ''}${line.vo}` : ''))),
                h('button', { type: 'button', class: 'dub__text', title: 'Ir a esta línea del guion',
                    on: { click: () => { panel.close(); editor.goTo(line.statement.line + 1); } } }, line.text || '(sin texto)'),
                others ? h('small', { class: 'dub__warn' }, `Comparte grabación con ${others === 1 ? 'otra línea' : `otras ${others} líneas`}.`) : null),
            controls(line));
        onDropFiles(element, ([file]) => void upload(line, file));
        return element;
    }

    function renderSpare(all: VoiceLine[]) {
        const takes = spareTakes(all, scene().path, getProject());
        spare.hidden = takes.length === 0;
        spare.replaceChildren(h('h3', {}, `Grabaciones sin usar (${takes.length})`),
            h('p', { class: 'muted' }, 'Ninguna escena guardada las nombra.'),
            ...takes.map(({ file, actor, vo }) => {
                const options = all.filter((line) => line.actor === actor && line.state !== 'ready');
                const assign = h('select', { 'aria-label': `Usar ${file} en` }, new Option('Usar en…', ''),
                    ...options.map((line) => new Option(`Línea ${line.statement.line + 1}: ${line.text.slice(0, 60)}`, String(line.index))));
                assign.disabled = !vo || options.length === 0;
                assign.addEventListener('change', () => { setVoice(Number(assign.value), vo!); render(); });
                return h('div', { class: 'dub__take' }, h('code', {}, file),
                    h('button', { type: 'button', class: 'btn btn--icon', 'aria-label': `Escuchar ${file}`, html: icon(playing === file ? 'pause' : 'play'), on: { click: () => play(file) } }),
                    assign,
                    h('button', { type: 'button', class: 'btn btn--icon btn--danger', 'aria-label': `Borrar ${file}`, html: icon('trash'), on: { click: () => void discard(file) } }));
            }));
    }

    async function discard(file: string) {
        if (await ask({ title: `¿Borrar ${file}?`, message: 'Se borra del proyecto y no se puede recuperar.', actions: [{ value: 'ok', label: 'Borrar', danger: true }] })) {
            await attempt(async () => { await deleteVoice(file); });
        }
    }

    function number() {
        const result = numberLines(editor.text(), editor.statements(), getProject());
        if (!result) return;
        editor.replaceAll(result.text);
        render();
        toast(result.count === 1 ? '1 línea numerada' : `${result.count} líneas numeradas`);
    }

    function sheet() {
        const list = visible();
        if (!list.length) return toast('No hay diálogos que exportar', true);
        if (list.some(({ state }) => state === 'none')) number(); // sin número no habría nombre de archivo
        download(`${scene().name}_voces.csv`, voiceSheet(visible(), getProject()), 'text/csv');
    }

    /** Reparte varios audios, después de enseñar cómo quedarían. */
    async function uploadMany(files: File[]) {
        const { matches, left } = matchFiles(files, visible(), getProject());
        if (!matches.length) return toast('Ningún audio encaja: no quedan líneas por grabar con este filtro.', true);
        const answer = await ask({
            title: matches.length === 1 ? 'Guardar 1 audio' : `Guardar ${matches.length} audios`,
            message: left.length ? `Sin línea: ${left.map(({ name }) => name).join(', ')}.` : 'Comprueba que cada audio va con su línea.',
            list: matches.map(({ file, line }) => `${file.name} → ${line.name}: ${line.text}${line.state === 'ready' ? ' (sustituye a la actual)' : ''}`),
            actions: [{ value: 'ok', label: 'Guardar' }],
        });
        if (!answer) return;
        await attempt(async () => {
            const failed: string[] = [];
            for (const { file, line } of matches) {
                try { await store(line, file, file.name.split('.').at(-1)!); }
                catch (error) { failed.push(`${file.name}: ${(error as Error).message}`); }
            }
            if (failed.length) throw new Error(failed.join(' · '));
            toast(matches.length === 1 ? '1 audio guardado' : `${matches.length} audios guardados`);
        });
    }
    onChooseFiles(dropZone, uploadMany);
    onDropFiles(panel, uploadMany); // fuera de una línea vale en todo el panel

    return {
        controls,
        lineAt,
        /** Lo que se hace con la voz desde el propio guion. */
        onVoice(action: 'menu' | 'play' | 'file', statement: Statement, file?: File) {
            const line = lineAt(statement.from);
            if (!line) return;
            if (action === 'file') void upload(line, file!);
            else if (action === 'play' && line.file) play(line.file);
            else openMenu(line);
        },
        /** Botón «Voz»: la del diálogo del cursor. */
        addVoice() {
            const statement = dialogueNear(editor.statements(), editor.cursor());
            const line = statement && lineAt(statement.from);
            if (line) openMenu(line);
            else toast('Pon el cursor en un diálogo, o después de él.', true);
        },
        /** Avisa cuando empieza o para una escucha. */
        onPlaying(listener: () => void) { onPlaying = () => { listener(); render(); }; },
        open: openPanel,
    };
}
