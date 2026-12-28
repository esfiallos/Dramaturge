// dev/editor/inspector.ts — ficha del elemento elegido: sus datos, con lo que hay en el proyecto.

import { commandFor, type Field } from '../../src/core/lang/commands.ts';
import { valuesOf, type Values } from '../../src/core/lang/format.ts';
import type { Statement } from '../../src/core/parser/Parser.ts';
import { SLOT_X } from '../../src/core/stagePosition.ts';
import { icon } from '../../src/ui/icons.ts';
import { sceneLabel } from '../../src/ui/sceneLabel.ts';
import type { Project } from '../project.ts';
import { toName } from '../shared/drop.ts';
import { escapeHtml } from '../shared/shell.js';
import { groupIcon } from './toolbar.ts';

type Option = { value: string; label: string };

interface Callbacks {
    onChange: (statement: Statement, values: Values) => void;
    onRemove: (statement: Statement) => void;
    /** Estado y botones de la voz de un diálogo. */
    voiceControls: (statement: Statement) => HTMLElement | null;
}

const CUSTOM = '*';
const PLACES: Option[] = [
    { value: 'left', label: 'Izquierda' }, { value: 'center', label: 'Centro' }, { value: 'right', label: 'Derecha' },
];
const isFraction = (value: string | undefined) => Boolean(value) && !Number.isNaN(Number(value));

export function createInspector(container: HTMLElement, { onChange, onRemove, voiceControls }: Callbacks) {
    let project: Project;
    let current: Statement | null = null;
    let shape = '';

    function optionsFor(field: Field, values: Values): Option[] {
        const plain = (ids: string[]) => ids.map((id) => ({ value: id, label: id }));
        const actors = project.actors.map(({ id, name }) => ({ value: id, label: name }));
        switch (field.kind) {
            case 'actor':      return actors;
            case 'pose':       return plain(project.actors.find(({ id }) => id === values.actor)?.poses ?? []);
            case 'background': return plain(project.backgrounds);
            case 'music':      return plain(project.music);
            case 'sound':      return plain(project.sounds);
            case 'puzzle':     return project.puzzles.map(({ id, title }) => ({ value: id, label: `${id}: ${title}` }));
            case 'scene':      return project.scenes.map((path) => ({ value: path, label: sceneLabel(path) }));
            case 'position':   return [...PLACES, { value: CUSTOM, label: 'Otro sitio…' }];
            case 'target':     return [...actors, ...PLACES, { value: CUSTOM, label: 'Otro sitio…' }];
            default:           return field.options ?? [];
        }
    }

    /** El fundido es lo normal: escrito o no, se muestra igual. */
    const shown = (field: Field, values: Values) => {
        const value = values[field.key] ?? '';
        return field.key === 'effect' && (value === 'fade' || value === 'dissolve') ? '' : value;
    };

    function control(field: Field, values: Values): string {
        const value = shown(field, values);
        const id = `campo-${field.key}`;
        const attributes = `id="${id}" data-key="${field.key}" ${field.help ? `aria-describedby="${id}-ayuda"` : ''}`;
        const placeholder = `placeholder="${escapeHtml(field.placeholder ?? '')}"`;

        switch (field.kind) {
            case 'toggle':
                return `<input type="checkbox" ${attributes} ${value ? 'checked' : ''}>`;
            case 'duration': {
                const seconds = value ? parseFloat(value) / (value.endsWith('ms') ? 1000 : 1) : '';
                return `<span class="unit"><input type="number" min="0" step="0.1" value="${seconds}" ${placeholder} ${attributes}> segundos</span>`;
            }
            case 'number':
                return `<input type="number" value="${escapeHtml(value)}" min="${field.min ?? ''}" max="${field.max ?? ''}" step="${field.step ?? 'any'}" ${placeholder} ${attributes}>`;
            case 'text':
                return `<textarea rows="2" ${attributes}>${escapeHtml(value)}</textarea>`;
            case 'voice':
                return `<input type="text" value="${escapeHtml(value)}" ${placeholder} spellcheck="false" autocomplete="off" ${attributes}><div class="voice" data-voice></div>`;
            case 'name':
            case 'line':
                return `<input type="text" value="${escapeHtml(value)}" ${placeholder} spellcheck="${field.kind === 'line'}" autocomplete="off" ${attributes}>`;
        }

        const custom = (field.kind === 'position' || field.kind === 'target') && isFraction(value);
        const selected = custom ? CUSTOM : value;
        const options = optionsFor(field, values);
        if (selected && !options.some((option) => option.value === selected)) {
            options.unshift({ value: selected, label: `${selected} (no existe)` });
        }
        const empty = field.optional ? `<option value="">${escapeHtml(field.placeholder ?? '—')}</option>` : '';
        const select = `<select ${attributes}>${empty}${options.map((option) => `
            <option value="${escapeHtml(option.value)}" ${option.value === selected ? 'selected' : ''}>${escapeHtml(option.label)}</option>`).join('')}</select>`;
        return custom
            ? `${select}<span class="unit"><input type="range" min="0" max="100" value="${Math.round(Number(value) * 100)}" data-key="${field.key}" data-percent aria-label="${field.label}: distancia desde la izquierda"> <output>${Math.round(Number(value) * 100)} %</output></span>`
            : select;
    }

    /** Se abren en otra pestaña; al volver, la lista de acertijos se pone al día. */
    function puzzleLinks(id: string | undefined): string {
        const exists = project.puzzles.some((puzzle) => puzzle.id === id);
        return `<div class="links">
            ${exists ? `<a class="btn" target="dan-puzzles" href="/dev/puzzles.html?id=${encodeURIComponent(id!)}">${icon('pen')}Editar ${escapeHtml(id)}</a>` : ''}
            <a class="btn" target="dan-puzzles" href="/dev/puzzles.html?new">${icon('plus')}Crear acertijo</a></div>`;
    }

    function visibleFields(statement: Statement, values: Values): Field[] {
        return commandFor(statement.instruction)!.fields.filter(({ when }) => !when || when(values));
    }

    /** Muestra la ficha de `statement`, sin quitar el foco de lo que se está rellenando. */
    function show(statement: Statement | null, force = false): void {
        const command = statement && commandFor(statement.instruction);
        current = command ? statement : null;
        if (!command) {
            shape = '';
            container.innerHTML = `<h2>Ficha</h2><p class="blank">Elige un elemento del guion para ver y cambiar sus datos.<br>
                En una línea vacía, <kbd>/</kbd> abre la lista de acciones.</p>`;
            return;
        }
        const values = valuesOf(statement!.instruction);
        const fields = visibleFields(statement!, values);
        const custom = fields.map((field) => isFraction(values[field.key]));
        const nextShape = [command.id, statement!.line, values.actor, values.puzzleId, ...fields.map(({ key }) => key), ...custom].join('/');
        const focused = container.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
        if (nextShape === shape && focused && !force) return;
        shape = nextShape;

        container.innerHTML = `
            <h2><span class="tag" data-group="${command.group}">${icon(groupIcon(command.group))}${command.label}</span>
                <button type="button" class="btn btn--icon btn--danger" data-remove aria-label="Quitar" title="Quitar del guion">${icon('trash')}</button></h2>
            <div class="card">
                <p class="muted">${escapeHtml(command.help)}</p>
                ${fields.map((field) => `
                    <div class="row row--${field.kind}">
                        <label for="campo-${field.key}">${escapeHtml(field.label)}</label>
                        <div>${control(field, values)}
                        ${field.help ? `<small id="campo-${field.key}-ayuda">${escapeHtml(field.help)}</small>` : ''}</div>
                    </div>`).join('')}
                ${command.id === 'puzzle' ? puzzleLinks(values.puzzleId) : ''}
            </div>`;
        showVoice();
        container.querySelector('[data-remove]')!.addEventListener('click', () => current && onRemove(current));
        if (focused) container.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
    }

    /** Solo la parte de la voz: no toca los campos que se están rellenando. */
    function showVoice(): void {
        const voice = current && voiceControls(current);
        container.querySelector('[data-voice]')?.replaceChildren(...(voice ? [voice] : []));
    }

    /** Lee un control. Undefined: aún no es un valor válido y no se aplica. */
    function read(element: HTMLInputElement, field: Field): string | undefined {
        const value = element.value.trim();
        if (field.kind === 'toggle') return element.checked ? 'true' : '';
        if (element.dataset.percent !== undefined) return String(Number(value) / 100);
        if (value === CUSTOM) return String(SLOT_X[valuesOf(current!.instruction)[field.key]!] ?? SLOT_X.center);
        if (value === '') return field.optional || field.kind === 'text' ? '' : undefined;
        if (field.kind === 'duration' || field.kind === 'number') {
            const number = Number(value);
            const inRange = Number.isFinite(number) && number >= (field.min ?? (field.kind === 'duration' ? 0 : -Infinity)) && number <= (field.max ?? Infinity);
            return inRange ? `${number}${field.kind === 'duration' ? 's' : ''}` : undefined;
        }
        if (field.kind === 'name' || field.kind === 'voice') return toName(value, field.key === 'value' ? /[^\w.-]/g : undefined) || undefined;
        return element.value.replace(/\s*\n\s*/g, ' ');
    }

    container.addEventListener('input', (event) => {
        const element = event.target as HTMLInputElement;
        const field = current && commandFor(current.instruction)!.fields.find(({ key }) => key === element.dataset.key);
        if (!current || !field) return;
        const value = read(element, field);
        element.setAttribute('aria-invalid', String(value === undefined));
        if (value === undefined) return;
        if (element.dataset.percent !== undefined) element.nextElementSibling!.textContent = `${element.value} %`;

        const values = { ...valuesOf(current.instruction), [field.key]: value };
        if (field.key === 'actor') {
            const poses = project.actors.find(({ id }) => id === value)?.poses ?? [];
            if ('pose' in values && !poses.includes(values.pose!)) values.pose = poses[0] ?? values.pose;
        }
        onChange(current, values);
        if (field.kind === 'voice') showVoice();
    });
    // Al salir del campo se muestra lo que quedó escrito en el guion.
    container.addEventListener('change', () => show(current, true));

    return {
        show,
        showVoice,
        setProject(next: Project) { project = next; show(current, true); },
    };
}
