// dev/puzzles/fields.ts — un control para cada tipo de dato del catálogo. Escriben directamente en el acertijo.

import { isBlank, wheelSymbols } from '../../src/modules/puzzle/answers.ts';
import { CIPHERS, type Field, type FieldKind } from '../../src/modules/puzzle/catalog.ts';
import { type AnswerOf, type Cipher, CIPHER_METHODS, type ItemReply, type Zone } from '../../src/modules/puzzle/types.ts';
import { h } from '../../src/ui/dom.ts';
import { icon } from '../../src/ui/icons.ts';
import { type Project, uploadImage } from '../project.ts';
import { toast } from '../shared/shell.ts';

export interface FormContext {
    project: Project;
    /** Cambió un dato. */
    changed: () => void;
    /** Cambió la forma de la ficha: hay que volver a dibujarla. */
    redraw: () => void;
}

/** Pieza o respuesta que se edita; los campos del catálogo son sus claves. */
type Target = Record<string, any>;
type Control = (target: Target, field: Field, context: FormContext) => HTMLElement;

export const small = (name: Parameters<typeof icon>[0], label: string, click: () => void, disabled = false) =>
    h('button', { type: 'button', class: 'btn btn--icon', 'aria-label': label, title: label, disabled, html: icon(name), on: { click } });

const add = (label: string, click: () => void) => {
    const button = h('button', { type: 'button', class: 'btn', html: icon('plus'), on: { click } });
    button.append(label);
    return button;
};

export function textInput(value: string, label: string, onInput: (value: string) => void, props: Record<string, unknown> = {}): HTMLInputElement {
    const input = h('input', { type: 'text', value, 'aria-label': label, autocomplete: 'off', ...props, on: { input: () => onInput(input.value) } });
    return input;
}

export function selectInput(value: string, label: string, options: { value: string; label: string }[], onChange: (value: string) => void): HTMLSelectElement {
    const known = options.some((option) => option.value === value);
    const select = h('select', { 'aria-label': label, on: { change: () => onChange(select.value) } },
        ...(known ? options : [{ value, label: value ? `${value} (no existe)` : 'Elige…' }, ...options]).map((option) =>
            h('option', { value: option.value, selected: option.value === value }, option.label)));
    return select;
}

/** Filas con un botón para quitarlas y otro para añadir. */
function rows<T>(items: T[], minimum: number, create: () => T, addLabel: string, { redraw }: FormContext,
    draw: (item: T, index: number) => (Node | string)[], onRemove?: (index: number) => void): HTMLElement {
    return h('div', { class: 'rows' },
        ...items.map((item, i) => h('div', { class: 'rows__row' }, ...draw(item, i),
            small('close', `Quitar ${i + 1}`, () => { items.splice(i, 1); onRemove?.(i); redraw(); }, items.length <= minimum))),
        add(addLabel, () => { items.push(create()); redraw(); }));
}

/** Tabla de casillas que crece por filas y columnas. */
function cells(table: string[][], { redraw }: FormContext, draw: (row: string[], column: number, label: string) => HTMLElement): HTMLElement {
    const width = table[0].length;
    const sized = (label: string, more: () => void, less: () => void, count: number, max: number) => h('span', { class: 'sizer' }, label,
        h('button', { type: 'button', class: 'btn btn--icon', 'aria-label': `Quitar: ${label}`, disabled: count <= 1, on: { click: () => { less(); redraw(); } } }, '−'),
        String(count),
        h('button', { type: 'button', class: 'btn btn--icon', 'aria-label': `Añadir: ${label}`, disabled: count >= max, on: { click: () => { more(); redraw(); } } }, '+'));
    return h('div', { class: 'cells' },
        h('table', {}, ...table.map((row, r) => h('tr', {}, ...row.map((_, c) => h('td', {}, draw(row, c, `Fila ${r + 1}, columna ${c + 1}`)))))),
        h('div', { class: 'cells__size' },
            sized('Filas', () => table.push(Array(width).fill('')), () => table.pop(), table.length, 12),
            sized('Columnas', () => table.forEach((row) => row.push('')), () => table.forEach((row) => row.pop()), width, 10)));
}

const toFileName = (name: string) => {
    const [, base, extension] = /^(.*?)\.?([^.]*)$/.exec(name.toLowerCase())!;
    return `${base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'imagen'}.${extension}`;
};

const itemOptions = ({ items }: Project) => items.map(({ id, name }) => ({ value: id, label: name }));

const CONTROLS: Record<FieldKind, Control> = {
    text: (target, { key, label }, { changed }) => textInput(target[key] ?? '', label, (value) => { target[key] = value; changed(); }),

    item: (target, { key, label }, { project, changed }) => h('div', { class: 'item-field' },
        selectInput(target[key] ?? '', label, itemOptions(project), (value) => { target[key] = value; changed(); }),
        h('a', { class: 'btn', target: 'dan-items', href: '/dev/items.html', html: `${icon('pen')}Objetos` })),

    replies: (target, { key }, context) => rows<ItemReply>(target[key] ??= [], 0, () => ({ item: '', text: '' }), 'Añadir respuesta', context, (reply, i) => [
        selectInput(reply.item, `Objeto ${i + 1}`, itemOptions(context.project), (value) => { reply.item = value; context.changed(); }),
        textInput(reply.text, `Lo que se lee ${i + 1}`, (value) => { reply.text = value; context.changed(); }, { placeholder: 'Entra, pero no gira.' })]),

    textarea: (target, { key, label }, { changed }) => {
        const area = h('textarea', { rows: 3, 'aria-label': label, on: { input: () => { target[key] = area.value; changed(); } } });
        area.value = target[key] ?? '';
        return area;
    },

    number: (target, { key, label }, { changed }) => {
        const input = h('input', { type: 'number', min: 0, value: target[key] ?? '', 'aria-label': label, on: {
            input: () => { target[key] = input.value === '' ? undefined : Number(input.value); changed(); },
        } });
        return input;
    },

    toggle: (target, { key, label }, { changed }) => {
        const input = h('input', { type: 'checkbox', checked: Boolean(target[key]), on: { change: () => { target[key] = input.checked; changed(); } } });
        return h('label', { class: 'check' }, input, label);
    },

    list: (target, { key, label, optional }, context) => rows<string>(target[key] ??= [], optional ? 0 : 1, () => '', 'Añadir', context, (_text, i) => [
        textInput(target[key][i], `${label} ${i + 1}`, (value) => { target[key][i] = value; context.changed(); })]),

    options: (target, _field, context) => rows<string>(target.options, 2, () => '', 'Añadir opción', context, (_text, i) => {
        const right = h('input', { type: 'checkbox', checked: target.correct.includes(i), 'aria-label': `La opción ${i + 1} es correcta`, title: 'Correcta', on: { change: () => {
            target.correct = (right.checked ? [...target.correct, i] : target.correct.filter((index: number) => index !== i)).sort((a: number, b: number) => a - b);
            context.changed();
        } } });
        return [right, textInput(target.options[i], `Opción ${i + 1}`, (value) => { target.options[i] = value; context.changed(); })];
    }, (removed) => {
        target.correct = target.correct.filter((index: number) => index !== removed).map((index: number) => (index > removed ? index - 1 : index));
    }),

    pairs: (target, _field, context) => rows<{ left: string; right: string }>(target.pairs, 2, () => ({ left: '', right: '' }), 'Añadir pareja', context, (pair, i) => [
        textInput(pair.left, `Pareja ${i + 1}: izquierda`, (value) => { pair.left = value; context.changed(); }), '→',
        textInput(pair.right, `Pareja ${i + 1}: derecha`, (value) => { pair.right = value; context.changed(); })]),

    cipher: (target, _field, { changed, redraw }) => {
        const cipher = target as Cipher;
        const { help, key } = CIPHERS[cipher.method];
        return h('div', { class: 'cipher' },
            selectInput(cipher.method, 'Cifrado', CIPHER_METHODS.map((value) => ({ value, label: CIPHERS[value].label })), (method) => {
                cipher.method = method as Cipher['method'];
                if (method === 'caesar') cipher.key = '3';
                else delete cipher.key;
                redraw();
            }),
            key ? h('label', {}, key, textInput(cipher.key ?? '', key, (value) => { cipher.key = value; changed(); },
                cipher.method === 'caesar' ? { type: 'number', min: 1, max: 26 } : {})) : null,
            h('small', {}, help));
    },

    table: (target, _field, context) => cells(target.rows, context, (row, c, label) =>
        textInput(row[c], label, (value) => { row[c] = value; context.changed(); })),

    grid: (target, _field, context) => cells(target.cells, context, (row, c, label) => {
        const blank = h('input', { type: 'checkbox', checked: isBlank(row[c]), 'aria-label': `${label}: la rellena el jugador`, title: 'La rellena el jugador' });
        const text = textInput(row[c].replace(/^\?/, ''), label, () => update());
        const update = () => {
            row[c] = (blank.checked ? '?' : '') + text.value.replace(/^\?+/, '');
            cell.toggleAttribute('data-blank', blank.checked);
            context.changed();
        };
        blank.addEventListener('change', update);
        const cell = h('div', { class: 'cell', 'data-blank': blank.checked }, text, blank);
        return cell;
    }),

    wheels: (target, _field, context) => {
        const lock = target as AnswerOf<'lock'>;
        const symbols = wheelSymbols(lock);
        const code = [...lock.code];
        const setCode = (next: string[]) => { lock.code = next.join(''); context.redraw(); };
        return h('div', { class: 'wheels' },
            h('label', {}, 'Las ruedas tienen', selectInput(lock.wheels, 'Qué tienen las ruedas',
                [{ value: 'digits', label: 'Números' }, { value: 'letters', label: 'Letras' }, { value: 'custom', label: 'Otros símbolos' }], (wheels) => {
                    lock.wheels = wheels as typeof lock.wheels;
                    if (wheels === 'custom') lock.symbols ||= '☀☽★♣♦';
                    else delete lock.symbols;
                    lock.code = '';
                    context.redraw();
                })),
            lock.wheels === 'custom' ? h('label', {}, 'Símbolos, todos seguidos', h('input', { type: 'text', value: lock.symbols ?? '', on: { change: (event) => {
                lock.symbols = (event.target as HTMLInputElement).value;
                const allowed = wheelSymbols(lock);
                setCode(code.filter((symbol) => allowed.includes(symbol)));
            } } })) : null,
            h('div', { class: 'wheels__code' },
                ...code.map((symbol, i) => selectInput(symbol, `Rueda ${i + 1}`, symbols.map((value) => ({ value, label: value })), (value) => { code[i] = value; setCode(code); })),
                small('trash', 'Quitar una rueda', () => setCode(code.slice(0, -1)), code.length < 1),
                small('plus', 'Añadir una rueda', () => setCode([...code, symbols[1] ?? symbols[0]]), code.length >= 8 || !symbols.length)));
    },

    image: (target, { key, label }, context) => {
        const { project, redraw } = context;
        const file = h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp', hidden: true, on: { change: async () => {
            const chosen = file.files?.[0];
            if (!chosen) return;
            try {
                const src = await uploadImage(toFileName(chosen.name), chosen);
                project.images = [...project.images, src].sort();
                target[key] = src;
                toast(`Imagen guardada en public/assets/${src}`);
                redraw();
            } catch (error) {
                toast((error as Error).message, true);
            }
        } } });
        return h('div', { class: 'image' },
            selectInput(target[key] ?? '', label, project.images.map((src) => ({ value: src, label: src })), (src) => { target[key] = src; redraw(); }),
            add('Subir otra…', () => file.click()), file,
            // La respuesta «señalar» ya la muestra con sus zonas.
            target[key] && !target.zones ? h('img', { src: `/assets/${target[key]}`, alt: '' }) : null);
    },

    zones: (target, _field, { changed }) => {
        if (!target.src) return h('p', { class: 'muted' }, 'Elige antes la imagen.');
        const zones: Zone[] = target.zones;
        const picture = h('div', { class: 'zones' }, h('img', { src: `/assets/${target.src}`, alt: '', draggable: 'false' }));
        const place = (box: HTMLElement, { x, y, w, h: height }: Zone) =>
            Object.assign(box.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${height * 100}%` });
        const paint = () => {
            picture.querySelectorAll('.zone').forEach((box) => box.remove());
            zones.forEach((zone, i) => {
                const box = h('div', { class: 'zone' }, small('close', `Quitar la zona ${i + 1}`, () => { zones.splice(i, 1); paint(); changed(); }));
                place(box, zone);
                picture.append(box);
            });
        };
        const round = (value: number) => Math.round(value * 1000) / 1000;
        const at = (event: PointerEvent) => {
            const box = picture.getBoundingClientRect();
            const inside = (value: number) => Math.max(0, Math.min(1, value));
            return { x: inside((event.clientX - box.left) / box.width), y: inside((event.clientY - box.top) / box.height) };
        };
        let from: { x: number; y: number } | null = null;
        let draft: HTMLElement;
        const zoneTo = (event: PointerEvent): Zone => {
            const to = at(event);
            const x = round(Math.min(from!.x, to.x)), y = round(Math.min(from!.y, to.y));
            return { x, y, w: Math.min(round(Math.abs(to.x - from!.x)), 1 - x), h: Math.min(round(Math.abs(to.y - from!.y)), 1 - y) };
        };
        picture.addEventListener('pointerdown', (event) => {
            if ((event.target as HTMLElement).closest('button')) return;
            from = at(event);
            draft = h('div', { class: 'zone' });
            picture.append(draft);
            place(draft, zoneTo(event));
            picture.setPointerCapture(event.pointerId);
        });
        picture.addEventListener('pointermove', (event) => { if (from) place(draft, zoneTo(event)); });
        picture.addEventListener('pointerup', (event) => {
            if (!from) return;
            const zone = zoneTo(event);
            from = null;
            // Un clic sin arrastrar no es una zona.
            if (zone.w > .01 && zone.h > .01) { zones.push(zone); changed(); }
            paint();
        });
        picture.addEventListener('pointercancel', () => { from = null; paint(); });
        paint();
        return picture;
    },
};

export function fieldRow(target: Target, field: Field, context: FormContext): HTMLElement {
    const control = CONTROLS[field.kind](target, field, context);
    if (field.kind === 'toggle') return field.help ? h('div', { class: 'row' }, control, h('small', {}, field.help)) : control;
    return h('div', { class: 'row' },
        h('span', { class: 'row__label' }, field.label, field.optional ? h('small', {}, ' (opcional)') : null), control,
        field.help ? h('small', {}, field.help) : null);
}
