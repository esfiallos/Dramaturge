// dev/editor/document.ts — el guion en pantalla, sobre CodeMirror.
// El documento es siempre el .dan. En modo Escritura se dibuja como texto y
// etiquetas, y `editing.ts` adapta cada cambio para que siga siendo válido.

import { autocompletion, startCompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
    Annotation, Compartment, EditorSelection, EditorState, Prec, StateEffect, StateField, Transaction, type Extension, type Range,
} from '@codemirror/state';
import {
    Decoration, drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers, WidgetType, type DecorationSet,
} from '@codemirror/view';
import { commandFor, type Command, type Names } from '../../src/core/lang/commands.ts';
import { INDENT, isRule, titleSpan, valuesOf } from '../../src/core/lang/format.ts';
import { stageBefore } from '../../src/core/lang/stage.ts';
import { isMark, isStyled, parseMarkup, sliceMarkup, type TextStyle } from '../../src/core/markup.ts';
import type { Diagnostic, Statement } from '../../src/core/parser/Parser.ts';
import { richAttributes } from '../../src/modules/richText.ts';
import { icon } from '../../src/ui/icons.ts';
import { sceneName } from '../scenes/rules.ts';
import type { Project } from '../project.ts';
import { takeFor } from '../voices/lines.ts';
import * as editing from './editing.ts';
import { commandIcon } from './toolbar.ts';
import { findTools, mostUsed, usedIn, type Tool } from './tools.ts';

export type Mode = 'writing' | 'code';

interface Options {
    parent: HTMLElement;
    text: string;
    mode: Mode;
    onChange: () => void;
    onSelect: () => void;
    /** Quienes pueden seguir en pantalla desde la escena anterior. */
    carried: () => string[];
    /** Voz de un diálogo: abrir su menú, escucharla o ponerle un audio soltado encima. */
    onVoice: (action: 'menu' | 'play' | 'file', statement: Statement, file?: File) => void;
    /** Una acción del menú «/» que no es un comando. */
    onTool: (tool: Tool) => void;
}

/** Cambio ya preparado por `editing.ts`: no se vuelve a adaptar. */
const prepared = Annotation.define<boolean>();
/** Nombres para mostrar, el archivo de voz de una línea y quién venía de la escena anterior. */
type Labels = Names & { voice: (actor: string, vo?: string) => { name: string; recorded: boolean }; carried: () => string[];
    /** Tinta del personaje, de 0 a 5. */
    tone: (actor: string) => number };
const setNames    = StateEffect.define<Labels>();
const setProblems = StateEffect.define<Diagnostic[]>();

const rawNames: Labels = { voice: (_actor, vo = '') => ({ name: vo, recorded: false }), carried: () => [], tone: () => 0, actor: (id) => id, puzzle: (id) => id, scene: (id) => id, place: (id) => id, fact: (_actor, id) => id, cg: (id) => id, ending: (id) => id, item: (id) => id };

const statementsField = StateField.define<Statement[]>({
    create: (state) => editing.outline(state.doc.toString()),
    update: (value, tr) => (tr.docChanged ? editing.outline(tr.newDoc.toString()) : value),
});

const namesField = StateField.define<Labels>({
    create: () => rawNames,
    update: (value, tr) => tr.effects.find((effect) => effect.is(setNames))?.value ?? value,
});

const problemsField = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(value, tr) {
        const effect = tr.effects.find((candidate) => candidate.is(setProblems));
        if (!effect) return value.map(tr.changes);
        const worst = new Map<number, string>();
        for (const { line, severity } of effect.value as Diagnostic[]) {
            if (line <= tr.newDoc.lines && worst.get(line) !== 'error') worst.set(line, severity);
        }
        return Decoration.set([...worst].map(([line, severity]) =>
            Decoration.line({ class: `has-${severity}` }).range(tr.newDoc.line(line).from)), true);
    },
    provide: (field) => EditorView.decorations.from(field),
});

// ─── Modo Escritura ───────────────────────────────────────────────────────────

class ChipWidget extends WidgetType {
    constructor(readonly label: string, readonly command: Command) { super(); }
    override eq(other: ChipWidget) { return other.label === this.label && other.command === this.command; }
    toDOM() {
        const chip = document.createElement('span');
        chip.className = 'tag';
        chip.dataset.group = this.command.group;
        chip.dataset.command = this.command.id;
        chip.innerHTML = icon(commandIcon(this.command));
        chip.append(this.label);
        return chip;
    }
    override ignoreEvent() { return false; }
}

/** Quién habla y con qué pose, como en una obra impresa. */
class SpeakerWidget extends WidgetType {
    constructor(readonly name: string, readonly pose: string) { super(); }
    override eq(other: SpeakerWidget) { return other.name === this.name && other.pose === this.pose; }
    toDOM() {
        const speaker = document.createElement('span');
        speaker.className = 'cm-speaker';
        speaker.append(Object.assign(document.createElement('strong'), { textContent: this.name }),
            Object.assign(document.createElement('em'), { textContent: this.pose }));
        return speaker;
    }
    override ignoreEvent() { return false; }
}

const voiceAction = StateEffect.define<{ action: 'menu' | 'play'; at: number }>();

/** La voz de un diálogo: una anotación en el margen de la página. */
class VoiceWidget extends WidgetType {
    constructor(readonly name: string, readonly recorded: boolean) { super(); }
    override eq(other: VoiceWidget) { return other.name === this.name && other.recorded === this.recorded; }
    toDOM(view: EditorView) {
        const { name, recorded } = this;
        const chip = document.createElement('span');
        chip.className = 'voice-chip';
        chip.dataset.state = recorded ? 'ready' : name ? 'pending' : 'none';
        const button = (action: 'menu' | 'play', content: string, title: string) => {
            const element = Object.assign(document.createElement('button'), { type: 'button', innerHTML: content, title });
            element.setAttribute('aria-label', title);
            element.addEventListener('mousedown', (event) => event.preventDefault()); // el cursor se queda en el texto
            element.addEventListener('click', () => view.dispatch({ effects: voiceAction.of({ action, at: view.posAtDOM(chip) }) }));
            chip.append(element);
            return element;
        };
        if (recorded) button('play', icon('play'), `Escuchar ${name}`);
        button('menu', name && recorded ? '' : icon(name ? 'mic' : 'plus'),
            name ? `Voz ${name}${recorded ? '' : ', falta grabar'}: cambiarla` : 'Poner voz a este diálogo')
            .append(name ? `${name}` : 'Voz');
        return chip;
    }
    override ignoreEvent() { return true; }
}

class PlaceholderWidget extends WidgetType {
    constructor(readonly text: string) { super(); }
    override eq(other: PlaceholderWidget) { return other.text === this.text; }
    toDOM() {
        return Object.assign(document.createElement('span'), { className: 'cm-hint', textContent: this.text });
    }
}

/** Una pausa o un salto de línea dentro del texto. */
class MarkWidget extends WidgetType {
    constructor(readonly label: string, readonly title: string) { super(); }
    override eq(other: MarkWidget) { return other.label === this.label; }
    toDOM() {
        return Object.assign(document.createElement('span'), { className: 'cm-mark', textContent: this.label, title: this.title });
    }
    override ignoreEvent() { return false; }
}

const hidden = Decoration.replace({});

interface Drawing { decorations: DecorationSet; atomic: DecorationSet }

function draw(state: EditorState): Drawing {
    const { doc } = state;
    const source = doc.toString();
    const statements = state.field(statementsField);
    const names = state.field(namesField);
    const { head, empty } = state.selection.main;
    const active = editing.statementAt(source, statements, head);
    const marks: Range<Decoration>[] = [];
    const atomic: Range<Decoration>[] = [];
    const hide = (from: number, to: number) => {
        if (from < to) { marks.push(hidden.range(from, to)); atomic.push(hidden.range(from, to)); }
    };
    const line = (number: number, depth: number, className: string, attributes: Record<string, string> = {}) =>
        marks.push(Decoration.line({ attributes: { ...attributes, class: className, style: `--depth: ${depth}` } }).range(doc.line(number + 1).from));

    const covered = new Set<number>();
    const stage = stageBefore(statements, names.carried());
    for (const [index, statement] of statements.entries()) {
        const { instruction, from, to, depth, fields } = statement;
        for (let i = statement.line; i <= statement.endLine; i++) covered.add(i);
        const start = doc.line(statement.line + 1).from;
        const state = statement === active ? ' is-active' : '';

        if (editing.isText(statement)) {
            const speech = instruction.type === 'DIALOGUE';
            const kind = speech ? 'cm-dialogue' : 'cm-narration';
            const attributes: Record<string, string> = speech ? { 'data-tone': String(names.tone(instruction.actor)) } : {};
            line(statement.line, depth, `${kind}${state}`, attributes);
            for (let i = statement.line + 1; i <= statement.endLine; i++) line(i, depth, `${kind} cm-continued${state}`, attributes);
            if (speech) {
                // Sin estar en escena la pose no se ve.
                const pose = stage[index].has(instruction.actor) ? instruction.pose : 'fuera de escena';
                marks.push(Decoration.widget({ widget: new SpeakerWidget(names.actor(instruction.actor), pose), side: -2 }).range(start));
                const { name, recorded } = names.voice(instruction.actor, instruction.vo);
                marks.push(Decoration.widget({ widget: new VoiceWidget(name, recorded), side: -1 }).range(start));
            }
            hide(start, fields.text.from);
            hide(fields.text.to, to);
            if (fields.text.from === fields.text.to) {
                marks.push(Decoration.widget({ widget: new PlaceholderWidget(speech ? 'Escribe lo que dice…' : 'Escribe la narración…'), side: 1 }).range(fields.text.to));
            }
            // Los estilos se ven puestos y sus etiquetas no se ven.
            const markup = parseMarkup(source.slice(fields.text.from, fields.text.to));
            for (const tag of markup.tags) hide(fields.text.from + tag.from, fields.text.from + tag.to);
            for (const run of markup.runs) {
                if (isMark(run)) {
                    const widget = run.isBreak ? new MarkWidget('↵', 'Salto de línea')
                        : new MarkWidget(`${String(run.pause).replace('.', ',')} s`, 'Pausa: el texto se detiene aquí');
                    const chip = Decoration.replace({ widget }).range(fields.text.from + run.from, fields.text.from + run.to);
                    marks.push(chip);
                    atomic.push(chip);
                    continue;
                }
                if (isStyled(run.style)) marks.push(Decoration.mark({ attributes: richAttributes(run.style) }).range(fields.text.from + run.from, fields.text.from + run.to));
            }
            // `\"` se ve como `"`, y se recorre y se borra entero.
            for (const match of source.slice(fields.text.from, fields.text.to).matchAll(/\\["\\]/g)) {
                const at = fields.text.from + match.index;
                marks.push(hidden.range(at, at + 1));
                atomic.push(hidden.range(at, at + 2));
            }
        } else if (editing.isAction(statement)) {
            const command = commandFor(instruction)!;
            line(statement.line, depth, `cm-action${state}`);
            const chip = Decoration.replace({ widget: new ChipWidget(command.summary(valuesOf(instruction), names), command) });
            // Con textos de varias líneas, el resto de la etiqueta también se oculta.
            const end = statement.endLine > statement.line ? doc.line(statement.line + 1).to : to;
            marks.push(chip.range(start, end));
            atomic.push(chip.range(start, end));
            for (let i = statement.line + 1; i <= statement.endLine; i++) line(i, depth, 'cm-raw');
        } else if (instruction.type === 'COMMENT') {
            // Las rayas de adorno (`── Título ──`) se ven como un título, y las sueltas como una línea.
            const rule = isRule(instruction.text);
            const title = titleSpan(instruction.text) !== null;
            const written = editing.noteSpan(source, statement);
            line(statement.line, depth, `cm-note${rule ? ' cm-rule' : title ? ' cm-heading' : ''}${state}`);
            hide(start, rule ? to : written.from);
            if (!rule) hide(written.to, to);
            if (!rule && written.from === written.to) {
                marks.push(Decoration.widget({ widget: new PlaceholderWidget(title ? 'Escribe el título…' : 'Escribe la nota…'), side: 1 }).range(written.to));
            }
        } else {
            line(statement.line, depth, `${source[from] === '/' ? 'cm-slash' : 'cm-raw'}${state}`);
        }
    }

    for (let i = 0; i < doc.lines; i++) {
        if (covered.has(i)) continue;
        const blank = doc.line(i + 1);
        line(i, editing.indentAt(statements, blank.from).length / INDENT.length, 'cm-blank');
        hide(blank.from, blank.to);
        if (empty && head >= blank.from && head <= blank.to) {
            marks.push(Decoration.widget({ widget: new PlaceholderWidget('Escribe, o pulsa / para insertar'), side: 1 }).range(blank.to));
        }
    }
    return { decorations: Decoration.set(marks, true), atomic: Decoration.set(atomic, true) };
}

const drawingField = StateField.define<Drawing>({
    create: draw,
    update: (value, tr) => (tr.docChanged || tr.selection || tr.effects.some((effect) => effect.is(setNames)) ? draw(tr.state) : value),
    provide: (field) => [
        EditorView.decorations.from(field, ({ decorations }) => decorations),
        EditorView.atomicRanges.of((view) => view.state.field(field).atomic),
    ],
});

const context = (state: EditorState) => [state.doc.toString(), state.field(statementsField)] as const;

export function applyEdit(view: EditorView, edit: editing.Edit, userEvent = 'input'): void {
    view.dispatch({
        changes: { from: edit.from, to: edit.to, insert: edit.insert },
        selection: { anchor: edit.cursor },
        annotations: prepared.of(true),
        userEvent,
        scrollIntoView: true,
    });
}

const keepValid = EditorState.transactionFilter.of((tr) => {
    if (tr.annotation(prepared)) return tr;
    const [source, statements] = context(tr.startState);

    if (!tr.docChanged) {
        const main = tr.selection?.main;
        if (!main?.empty) return tr;
        const anchor = editing.clampToText(source, statements, main.head);
        return anchor === main.head ? tr : [tr, { selection: { anchor }, sequential: true }];
    }
    if (tr.isUserEvent('move')) return [];
    if (!tr.isUserEvent('input') && !tr.isUserEvent('delete')) return tr;

    const changes: { from: number; to: number; insert: string }[] = [];
    tr.changes.iterChanges((from, to, _from, _to, inserted) => changes.push({ from, to, insert: inserted.toString() }));
    if (changes.length !== 1) return tr;
    const [change] = changes;
    const edit = editing.adaptEdit(source, statements, change.from, change.to, change.insert);
    if (edit.from === change.from && edit.to === change.to && edit.insert === change.insert) return tr;
    return {
        changes: { from: edit.from, to: edit.to, insert: edit.insert },
        selection: { anchor: edit.cursor },
        scrollIntoView: true,
        userEvent: tr.isUserEvent('delete') ? 'delete' : 'input',
    };
});

/** Ejecuta una operación de `editing.ts` en el cursor; false si no aplica. */
const run = (action: (source: string, statements: Statement[], pos: number) => editing.Edit | null, userEvent: string) =>
    (view: EditorView) => {
        const { main } = view.state.selection;
        if (!main.empty) return false;
        const edit = action(...context(view.state), main.head);
        if (edit) applyEdit(view, edit, userEvent);
        return Boolean(edit);
    };

/** Flechas laterales en el borde de una línea: saltan lo que está oculto. */
const step = (direction: -1 | 1) => (view: EditorView) => {
    const { doc, selection } = view.state;
    const { main } = selection;
    if (!main.empty) return false;
    const [source, statements] = context(view.state);
    const line = doc.lineAt(main.head);
    const edge = editing.clampToText(source, statements, direction < 0 ? line.from : line.to);
    const next = line.number + direction;
    if (direction < 0 ? main.head > edge : main.head < edge) return false;
    if (next < 1 || next > doc.lines) return true;
    const target = direction < 0 ? doc.line(next).to : doc.line(next).from;
    view.dispatch({ selection: { anchor: editing.clampToText(source, statements, target) }, scrollIntoView: true, userEvent: 'select' });
    return true;
};

const PRINTABLE = new Set(['Dead', 'Process', 'Unidentified']);

const writing: Extension = [
    drawingField,
    keepValid,
    EditorView.lineWrapping,
    Prec.high(keymap.of([
        { key: 'Enter', run: (view) => run(editing.enter, 'input')(view), shift: (view) => run(editing.enter, 'input')(view) },
        { key: 'Backspace', run: (view) => run(editing.backspace, 'delete')(view) },
        { key: 'ArrowLeft', run: step(-1) },
        { key: 'ArrowRight', run: step(1) },
    ])),
    EditorView.domEventHandlers({
        // Escribir en una línea vacía empieza una narración. Se hace antes de que
        // llegue la letra para no interrumpir las tildes ni los teclados con composición.
        keydown(event, view) {
            const shortcut = (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph');
            if (shortcut || event.isComposing || !(event.key.length === 1 || PRINTABLE.has(event.key))) return false;
            const { main } = view.state.selection;
            if (!main.empty) return false;
            const statement = editing.statementAt(...context(view.state), main.head);
            if (event.key === '/' || (event.key === '#' && !statement)) {
                if (!editing.isAction(statement)) return false;
                run(editing.enter, 'input')(view);
                return false;
            }
            run(editing.beginNarration, 'input')(view);
            return false;
        },
    }),
    // Lo copiado de un texto sale sin barras de escape.
    EditorView.clipboardOutputFilter.of((text, state) => {
        const [source, statements] = context(state);
        const { from, to } = state.selection.main;
        const statement = editing.statementAt(source, statements, from);
        if (!editing.isText(statement) || to > statement.fields.text.to) return text;
        const { text: span } = statement.fields;
        return sliceMarkup(source.slice(span.from, span.to), from - span.from, to - span.from).replace(/\\(["\\])/g, '$1');
    }),
];

// ─── Modo Código ──────────────────────────────────────────────────────────────

const FIELD_CLASS: Record<string, string> = {
    actor: 'actor', fact: 'pose', place: 'pose', names: 'actor', pose: 'pose', text: 'string', passText: 'string', failText: 'string', title: 'string',
    time: 'time', duration: 'time', vo: 'time', key: 'flag', item: 'flag', value: 'bool', when: 'flag', counter: 'flag', amount: 'bool', fallback: 'string',
};

const highlight = StateField.define<DecorationSet>({
    create: colour,
    update: (value, tr) => (tr.docChanged ? colour(tr.state) : value),
    provide: (field) => EditorView.decorations.from(field),
});

function colour(state: EditorState): DecorationSet {
    const marks: Range<Decoration>[] = [];
    const mark = (name: string, from: number, to: number) => {
        if (from < to) marks.push(Decoration.mark({ class: `syn-${name}` }).range(from, to));
    };
    for (const { instruction, from, to, fields } of state.field(statementsField)) {
        if (instruction.type === 'COMMENT') { mark(titleSpan(instruction.text) ? 'title' : 'comment', from, to); continue; }
        if (instruction.type === 'UNKNOWN') continue;
        if (instruction.type !== 'DIALOGUE') {
            mark('keyword', from, from + state.sliceDoc(from, to).match(/^\S+/)![0].length);
        }
        for (const [name, span] of Object.entries(fields)) mark(FIELD_CLASS[name] ?? 'slot', span.from, span.to);
    }
    return Decoration.set(marks, true);
}

const code: Extension = [highlight, lineNumbers(), highlightActiveLine(), keymap.of([indentWithTab])];

// ─── Menú «/» ─────────────────────────────────────────────────────────────────

/** Con «/» solo, primero lo que más usa la escena. */
function slashMenu(use: (tool: Tool) => void) {
    return (completion: CompletionContext): CompletionResult | null => {
        const match = completion.matchBefore(/^\s*\/[\p{L} ]*/u);
        if (!match) return null;
        const query = match.text.trim().slice(1);
        const used = usedIn(completion.state.field(statementsField));
        const first = query ? [] : mostUsed(used);
        return {
            from: match.to - query.length,
            filter: false,
            options: [...first, ...findTools(query, used).filter((tool) => !first.includes(tool))]
                .map((tool) => ({ label: tool.label, detail: tool.help, apply: () => use(tool) })),
        };
    };
}

// ─── API ──────────────────────────────────────────────────────────────────────

export type ScriptEditor = ReturnType<typeof createScriptEditor>;

export function createScriptEditor({ parent, text, mode, onChange, onSelect, carried, onVoice, onTool }: Options) {
    const modeSlot = new Compartment();
    let content: Pick<Project, 'actors' | 'puzzles' | 'scenes' | 'backgrounds' | 'music' | 'sounds'> & Partial<Pick<Project, 'cgs' | 'places' | 'items' | 'videos'>> =
        { actors: [], puzzles: [], scenes: [], backgrounds: [], music: [], sounds: [] };
    let current = mode;

    const insert = (command: Command) => {
        applyEdit(view, editing.insertCommand(...context(view.state), view.state.selection.main.head, command, { ...content, carried: carried() }));
        view.focus();
    };

    /** Quita lo escrito tras «/» antes de abrir lo que no es un comando. */
    const use = (tool: Tool) => {
        if (tool.command) return insert(tool.command);
        const [source, list] = context(view.state);
        const typed = editing.statementAt(source, list, view.state.selection.main.head);
        if (typed) applyEdit(view, editing.remove(source, list, typed), 'delete');
        onTool(tool);
    };
    const dialogueAt = (pos: number) => {
        const line = view.state.doc.lineAt(pos).number - 1;
        return statements().find((statement) => statement.instruction.type === 'DIALOGUE' && statement.line <= line && line <= statement.endLine);
    };

    const base: Extension = [
        // Un audio soltado sobre un diálogo es su voz. Sin esto se pegaría como texto.
        EditorView.domEventHandlers({
            drop(event, target) {
                const file = event.dataTransfer?.files[0];
                if (!file) return false;
                event.preventDefault();
                const pos = target.posAtCoords({ x: event.clientX, y: event.clientY });
                const statement = pos === null ? undefined : dialogueAt(pos);
                if (statement) onVoice('file', statement, file);
                return true;
            },
        }),
        statementsField, namesField, problemsField,
        Prec.high(keymap.of([
            { key: 'Mod-b', run: () => style({ bold: true }) || true },
            { key: 'Mod-i', run: () => style({ italic: true }) || true },
        ])),
        history(), drawSelection(),
        autocompletion({ override: [slashMenu(use)], icons: false, maxRenderedOptions: 60 }),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorState.tabSize.of(4),
        EditorView.contentAttributes.of({ 'aria-label': 'Guion', spellcheck: 'true', lang: 'es' }),
        EditorView.updateListener.of((update) => {
            if (update.docChanged) onChange();
            if (update.docChanged || update.selectionSet) onSelect();
            for (const { effects } of update.transactions) for (const effect of effects) {
                const statement = effect.is(voiceAction) && dialogueAt(effect.value.at);
                // Fuera de esta actualización: abrir el menú puede cambiar el guion.
                if (statement) queueMicrotask(() => onVoice((effect.value as { action: 'menu' | 'play' }).action, statement));
            }
        }),
    ];
    /** Estilo para lo seleccionado o, sin selección, para la palabra del cursor. False si no hay texto. */
    const style = (next: TextStyle | null): boolean => {
        const { main } = view.state.selection;
        const range = main.empty ? view.state.wordAt(main.head) ?? main : main;
        const edit = range.empty ? null : editing.applyStyle(...context(view.state), range.from, range.to, next);
        if (!edit) return false;
        view.dispatch({
            changes: { from: edit.from, to: edit.to, insert: edit.insert },
            selection: { anchor: edit.anchor, head: edit.head },
            annotations: prepared.of(true), userEvent: 'input.style', scrollIntoView: true,
        });
        view.focus();
        return true;
    };

    /** Pausa o salto de línea en el cursor. False si no hay texto. */
    const mark = (tag: string): boolean => {
        const edit = editing.insertMark(...context(view.state), view.state.selection.main.head, tag);
        if (!edit) return false;
        applyEdit(view, edit);
        view.focus();
        return true;
    };

    const createState = (doc: string) =>
        EditorState.create({ doc, extensions: [modeSlot.of(current === 'writing' ? writing : code), base] });

    const view = new EditorView({ parent, state: createState(text) });
    parent.dataset.mode = mode;
    let names = rawNames;

    const statements = () => view.state.field(statementsField);
    return {
        view, insert, statements, style, mark,
        text: () => view.state.doc.toString(),
        /** La instrucción donde está el cursor. */
        selected: () => editing.statementAt(...context(view.state), view.state.selection.main.head) ?? null,
        cursor: () => view.state.selection.main.head,
        /** Dónde está en pantalla la voz de un diálogo, o su texto en modo Código. */
        voiceBox(statement: Statement): DOMRect | null {
            view.dispatch({ effects: EditorView.scrollIntoView(statement.from) });
            const line = view.domAtPos(statement.from).node;
            const element = (line instanceof Element ? line : line.parentElement)?.closest('.cm-line');
            return (element?.querySelector('.voice-chip') ?? element)?.getBoundingClientRect() ?? null;
        },
        cursorLine: () => view.state.doc.lineAt(view.state.selection.main.head).number - 1,

        /** Otro guion: el historial de deshacer empieza de cero. */
        open(doc: string) {
            view.setState(createState(doc));
            view.dispatch({ effects: setNames.of(names) });
            onChange();
            onSelect();
        },
        /** Cambia el texto conservando el historial. */
        replaceAll(doc: string) {
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc }, annotations: prepared.of(true) });
        },
        apply: (edit: editing.Edit) => applyEdit(view, edit),
        /** Cambia datos desde la ficha, sin mover el cursor de línea ni quitarle el foco. */
        setValues(statement: Statement, values: Parameters<typeof editing.setValues>[2]) {
            const edit = editing.setValues(view.state.doc.toString(), statement, values);
            view.dispatch({
                changes: { from: edit.from, to: edit.to, insert: edit.insert },
                selection: EditorSelection.cursor(editing.isText(statement)
                    ? edit.from + edit.insert.indexOf('"') + 1 : edit.from + edit.insert.length),
                annotations: prepared.of(true), userEvent: 'input.field',
            });
        },
        remove: (statement: Statement) => {
            applyEdit(view, editing.remove(...context(view.state), statement), 'delete');
            view.focus();
        },
        /** Añade al reparto los personajes que falten. No cuenta como paso de deshacer. */
        syncCast() {
            const edit = editing.syncCast(...context(view.state), content);
            if (edit) {
                view.dispatch({
                    changes: { from: edit.from, to: edit.to, insert: edit.insert },
                    // Fuera del historial: si no, deshacer lo quitaría y volvería a ponerse solo, sin avanzar nunca.
                    annotations: [prepared.of(true), Transaction.addToHistory.of(false)],
                });
            }
        },
        /** Cambia el reparto sin mover el cursor. */
        setCast(names: string[]) {
            const edit = editing.setCast(...context(view.state), names);
            if (edit) {
                view.dispatch({
                    changes: { from: edit.from, to: edit.to, insert: edit.insert },
                    annotations: prepared.of(true), userEvent: 'input.field',
                });
            }
        },
        /** Quién está en escena justo antes de la instrucción. */
        onStage: (statement: Statement): ReadonlySet<string> => {
            const index = statements().findIndex(({ from }) => from === statement.from);
            return stageBefore(statements(), carried())[Math.max(index, 0)];
        },
        addOption(statement: Statement) {
            applyEdit(view, editing.addOption(...context(view.state), statement));
        },
        addToDuel(statement: Statement, type: 'ROUND' | 'DUEL_OPTION') {
            applyEdit(view, editing.addToDuel(...context(view.state), statement, type));
        },
        addCase(statement: Statement) {
            const edit = editing.addCase(...context(view.state), statement);
            if (edit) applyEdit(view, edit);
        },
        /** Sube o baja una opción sin salir de su elección. */
        moveOption(choice: Statement, position: number, step: -1 | 1) {
            const edit = editing.moveOption(...context(view.state), choice, position, step);
            if (edit) view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, annotations: prepared.of(true), userEvent: 'input.field' });
        },
        /** Cambia una opción desde la ficha de su elección, que sigue elegida. */
        setOption(option: Statement, values: Parameters<typeof editing.setValues>[2]) {
            const edit = editing.setValues(view.state.doc.toString(), option, values);
            view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, annotations: prepared.of(true), userEvent: 'input.field' });
        },
        removeOption(option: Statement) {
            const edit = editing.remove(...context(view.state), option);
            view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, annotations: prepared.of(true), userEvent: 'delete' });
        },
        /** Pone en escena a `actor` antes de la instrucción, y deja elegida su entrada. */
        addEntrance(statement: Statement, actor: string) {
            applyEdit(view, editing.addEntrance(...context(view.state), statement, actor, content));
            view.focus();
        },
        setMode(next: Mode) {
            current = next;
            parent.dataset.mode = next;
            view.dispatch({ effects: modeSlot.reconfigure(next === 'writing' ? writing : code) });
            view.focus();
        },
        mode: () => current,
        setProject(next: Project) {
            content = next;
            const label = (list: { id: string }[], id: string, key: 'name' | 'title') =>
                ((list.find((item) => item.id === id) as Record<string, string> | undefined)?.[key]) ?? id;
            names = {
                actor:  (id) => label(next.actors, id, 'name'),
                puzzle: (id) => label(next.puzzles, id, 'title'),
                scene:  (path) => sceneName(next.sceneList, path),
                place:  (id) => label(next.places ?? [], id, 'name'),
                fact:   (actor, id) => next.actors.find((item) => item.id === actor)?.facts?.find((fact) => fact.id === id)?.label || id,
                cg:     (id) => label(next.cgs ?? [], id, 'title'),
                item:   (id) => label(next.items ?? [], id, 'name'),
                ending: (id) => label(next.endings ?? [], id, 'name'),
                voice: (actor, vo) => {
                    const file = takeFor(actor, vo, next);
                    return { name: vo ? file?.replace(/\.\w+$/, '') ?? `${next.voicePrefixes[actor] ?? ''}${vo}` : '', recorded: Boolean(file) };
                },
                carried,
                tone: (id) => Math.max(next.actors.findIndex((actor) => actor.id === id), 0) % 6,
            };
            view.dispatch({ effects: setNames.of(names) });
        },
        setProblems: (problems: Diagnostic[]) => view.dispatch({ effects: setProblems.of(problems) }),
        goTo(line: number, column = 1) {
            const target = view.state.doc.line(Math.min(line, view.state.doc.lines));
            const anchor = Math.min(target.from + column - 1, target.to);
            view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
            view.focus();
        },
        openMenu: () => startCompletion(view),
    };
}
