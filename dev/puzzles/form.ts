// dev/puzzles/form.ts — fichas del acertijo: enunciado, piezas, respuesta, pistas y acompañante.

import { ANSWERS, type Entry, PIECES } from '../../src/modules/puzzle/catalog.ts';
import { type AnswerSpec, type AnswerType, MAX_HINTS, type Piece, type PieceType, type PuzzleFile, scoreWith } from '../../src/modules/puzzle/types.ts';
import type { Problem } from '../../src/modules/puzzle/validate.ts';
import { h } from '../../src/ui/dom.ts';
import type { Project } from '../project.ts';
import { fieldRow, type FormContext, selectInput, small } from './fields.ts';

/** Ficha en la que se cambia cada dato que no tiene la suya. */
const home: Record<string, string> = { text: 'title', score: 'score', failCost: 'score', minScore: 'score', attempts: 'score', explanation: 'score', hintCost: 'hints', hintCoins: 'hints' };
const HINT_NAMES = ['Pista 1, la más vaga', 'Pista 2', 'Pista 3, la más clara'];

export function createForm(container: HTMLElement, onChange: () => void) {
    let puzzle: PuzzleFile;
    let context: FormContext;
    let dragged: number | null = null;
    /** Lo escrito en cada tipo de respuesta: cambiar de tipo y volver no lo pierde. */
    let kept: Partial<Record<AnswerType, AnswerSpec>> = {};

    const card = (at: string, title: string, help: string | null, content: (Node | null)[], tools: Node[] = []) =>
        h('section', { class: 'panel card', 'data-at': at }, h('h2', {}, title, h('span', { class: 'spacer' }), ...tools),
            h('div', { class: 'card__body' }, help ? h('p', { class: 'muted' }, help) : null, ...content, h('ul', { class: 'card__problems', role: 'alert' })));

    const fieldsOf = (entry: Entry<unknown>, target: object) => entry.fields.map((field) => fieldRow(target, field, context));

    function move(from: number, to: number) {
        const [piece] = puzzle.pieces.splice(from, 1);
        puzzle.pieces.splice(to, 0, piece);
        redraw();
    }

    function pieceCard(piece: Piece, i: number): HTMLElement {
        const entry = PIECES[piece.type] as Entry<Piece>;
        const last = puzzle.pieces.length - 1;
        const element = card(`pieces.${i}`, entry.label, entry.help, fieldsOf(entry, piece), [
            small('up', 'Subir', () => move(i, i - 1), i === 0),
            small('down', 'Bajar', () => move(i, i + 1), i === last),
            small('trash', 'Quitar la pieza', () => { puzzle.pieces.splice(i, 1); redraw(); }),
        ]);
        // Se arrastra por el rótulo: dentro de la ficha se selecciona texto.
        const handle = element.querySelector('h2')!;
        handle.draggable = true;
        handle.addEventListener('dragstart', (event) => {
            dragged = i;
            event.dataTransfer!.effectAllowed = 'move';
            event.dataTransfer!.setDragImage(element, 20, 20);
        });
        handle.addEventListener('dragend', () => { dragged = null; });
        element.addEventListener('dragover', (event) => {
            if (dragged === null || dragged === i) return;
            event.preventDefault();
            element.dataset.drop = dragged < i ? 'after' : 'before';
        });
        element.addEventListener('dragleave', () => { delete element.dataset.drop; });
        element.addEventListener('drop', (event) => {
            event.preventDefault();
            if (dragged !== null) move(dragged, i);
        });
        return element;
    }

    function pieceMenu(): HTMLElement {
        return h('div', { class: 'panel adder' }, h('strong', {}, 'Añadir pieza'), ...(Object.keys(PIECES) as PieceType[]).map((type) =>
            h('button', { type: 'button', class: 'btn', title: PIECES[type].help, on: { click: () => {
                puzzle.pieces.push(PIECES[type].create());
                redraw();
                container.querySelector(`[data-at="pieces.${puzzle.pieces.length - 1}"]`)?.scrollIntoView({ block: 'center' });
            } } }, PIECES[type].label)));
    }

    function answerCard(): HTMLElement {
        const { type } = puzzle.answer;
        const entry = ANSWERS[type] as Entry<AnswerSpec>;
        const types = (Object.keys(ANSWERS) as AnswerType[]).map((value) => ({ value, label: ANSWERS[value].label }));
        return card('answer', 'Respuesta', null, [
            h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Cómo se responde'),
                selectInput(type, 'Cómo se responde', types, (next) => {
                    kept[type] = puzzle.answer;
                    puzzle.answer = kept[next as AnswerType] ?? ANSWERS[next as AnswerType].create();
                    redraw();
                }), h('small', {}, entry.help)),
            ...fieldsOf(entry, puzzle.answer)]);
    }

    function hintsCard(): HTMLElement {
        const hints = puzzle.hints ??= [];
        return card('hints', 'Pistas', 'Si no hay ninguna, el botón no aparece.', [
            ...HINT_NAMES.slice(0, Math.min(hints.length + 1, MAX_HINTS)).map((label, i) => {
                const area = h('textarea', { rows: 2, 'aria-label': label, on: {
                    input: () => { hints[i] = area.value; context.changed(); },
                    // Vaciarla la quita; rellenarla deja sitio para la siguiente.
                    change: () => { puzzle.hints = hints.filter((hint) => hint.trim()); redraw(); },
                } });
                area.value = hints[i] ?? '';
                return h('div', { class: 'row' }, h('span', { class: 'row__label' }, label), area);
            }),
            h('div', { class: 'numbers' },
                fieldRow(puzzle, { key: 'hintCost', label: 'Puntos', kind: 'number' }, context),
                fieldRow(puzzle, { key: 'hintCoins', label: 'Monedas', kind: 'number' }, context)),
            h('p', { class: 'muted' }, 'Lo que cuesta cada pista; con 0 en las dos, son gratis. Las monedas se consiguen en el guion con «Dar monedas».')]);
    }

    function scoreCard(): HTMLElement {
        const example = h('p', { class: 'muted' });
        const ladder = () => {
            const { score = 0, attempts = Infinity } = puzzle;
            const prizes = [...new Set(Array.from({ length: Math.min(attempts, 50) }, (_, fails) => scoreWith(puzzle, 0, fails)))];
            const shown = prizes.length > 5 ? [...prizes.slice(0, 4), '…', prizes.at(-1)] : prizes;
            example.textContent = !score ? 'Sin puntos, el acertijo solo cuenta como resuelto o no.'
                : prizes.length > 1 ? `Según los fallos, se gana: ${shown.join(' → ')}.` : `Se ganan ${score}, falle las veces que falle.`;
        };
        const scoring: FormContext = { ...context, changed: () => { ladder(); context.changed(); } };
        ladder();
        return card('score', 'Puntos e intentos', 'Cada fallo resta de lo que vale, hasta el mínimo. Nunca quita puntos ya ganados.', [
            h('div', { class: 'numbers' },
                fieldRow(puzzle, { key: 'score', label: 'Vale', kind: 'number' }, scoring),
                fieldRow(puzzle, { key: 'failCost', label: 'Por fallo', kind: 'number' }, scoring),
                fieldRow(puzzle, { key: 'minScore', label: 'Mínimo', kind: 'number' }, scoring)),
            example,
            puzzle.required && puzzle.attempts === undefined ? null : fieldRow(puzzle, { key: 'attempts', label: 'Límite de intentos', kind: 'number', optional: true, help: 'Vacío: se puede fallar sin límite. Al agotarlos, la historia sigue como fallado.' }, scoring),
            fieldRow(puzzle, { key: 'explanation', label: 'Explicación', kind: 'textarea', optional: true, help: 'Aparece al acertar: por qué era esa la respuesta.' }, context)]);
    }

    function hostCard(): HTMLElement {
        const { actors } = context.project;
        const { host } = puzzle;
        const poses = actors.find(({ id }) => id === host?.character)?.poses ?? [];
        return card('host', 'Quién acompaña', 'Se le ve pensar y reaccionar al resultado.', [
            h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Personaje'),
                selectInput(host?.character ?? '', 'Personaje', [{ value: '', label: 'El de siempre en la novela' }, ...actors.map(({ id, name }) => ({ value: id, label: name }))], (character) => {
                    const [first = ''] = actors.find(({ id }) => id === character)?.poses ?? [];
                    if (character) puzzle.host = { character, poses: { thinking: first, pass: first, fail: first } };
                    else delete puzzle.host;
                    redraw();
                })),
            host ? h('div', { class: 'numbers' }, ...([['thinking', 'Al pensar'], ['pass', 'Al acertar'], ['fail', 'Al fallar']] as const).map(([key, label]) =>
                h('div', { class: 'row' }, h('span', { class: 'row__label' }, label),
                    selectInput(host.poses[key], label, poses.map((pose) => ({ value: pose, label: pose })), (pose) => { host.poses[key] = pose; context.changed(); })))) : null]);
    }

    function draw() {
        const { scrollTop } = container;
        container.replaceChildren(
            card('title', 'Enunciado', null, [
                fieldRow(puzzle, { key: 'title', label: 'Título', kind: 'text' }, context),
                fieldRow(puzzle, { key: 'text', label: 'Lo que se pregunta', kind: 'textarea' }, context),
                h('div', { class: 'row' }, h('span', { class: 'row__label' }, 'Tipo'),
                    selectInput(puzzle.required ? 'story' : 'side', 'Tipo', [{ value: 'side', label: 'De paso: se puede dejar' }, { value: 'story', label: 'De historia: obligatorio' }], (kind) => {
                        puzzle.required = kind === 'story' || undefined;
                        redraw();
                    }), h('small', {}, puzzle.required ? 'Se puede fallar sin límite. Fallar y abrir pistas rebajan el premio, pero no lo saltan.' : 'Si el jugador lo deja, no gana nada y la historia sigue.'))]),
            ...puzzle.pieces.map(pieceCard), pieceMenu(), answerCard(), hintsCard(), scoreCard(), hostCard());
        container.scrollTop = scrollTop;
    }

    /** Vuelve a dibujar y devuelve el foco al mismo control, si sigue ahí. */
    function redraw() {
        const active = document.activeElement as HTMLElement | null;
        const at = active?.closest<HTMLElement>('[data-at]')?.dataset.at;
        const label = active?.getAttribute('aria-label');
        draw();
        if (at && label) container.querySelector<HTMLElement>(`[data-at="${at}"] [aria-label="${CSS.escape(label)}"]`)?.focus({ preventScroll: true });
        onChange();
    }

    return {
        show(next: PuzzleFile, project: Project) {
            puzzle = next;
            kept = {};
            context = { project, changed: onChange, redraw };
            draw();
            container.scrollTop = 0;
        },
        showProblems(problems: Problem[]) {
            container.querySelectorAll<HTMLElement>('[data-at]').forEach((section) => {
                section.querySelector('.card__problems')!.replaceChildren(...problems
                    .filter(({ at }) => (home[at] ?? at) === section.dataset.at)
                    .map(({ severity, message }) => h('li', { class: `problem--${severity}` }, message)));
            });
        },
        goTo(at: string) {
            const section = container.querySelector<HTMLElement>(`[data-at="${home[at] ?? at}"]`);
            section?.scrollIntoView({ block: 'center' });
            section?.querySelector<HTMLElement>('.card__body :is(input, textarea, select)')?.focus({ preventScroll: true });
        },
    };
}
