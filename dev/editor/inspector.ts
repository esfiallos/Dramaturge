// dev/editor/inspector.ts — ficha del elemento elegido: sus datos, con lo que hay en el proyecto.

import { COMMANDS, commandFor, type Field } from '../../src/core/lang/commands.ts';
import { valuesOf, type Values } from '../../src/core/lang/format.ts';
import { needsOnStage } from '../../src/core/lang/stage.ts';
import { storyCommands } from '../../src/core/storyCommands.ts';
import type { Statement } from '../../src/core/parser/Parser.ts';
import { SLOT_X } from '../../src/core/stagePosition.ts';
import { icon } from '../../src/ui/icons.ts';
import type { Project } from '../project.ts';
import { styleOf } from '../characters/rules.ts';
import { groupBackgrounds } from '../places/rules.ts';
import { pickedLabel, pickScene } from '../scenes/picker.ts';
import { toName } from '../shared/drop.ts';
import { escapeHtml } from '../shared/shell.ts';
import { duelAround } from '../../src/core/lang/startAt.ts';
import { duelPartsFor, optionsOf, type DuelPart } from './editing.ts';
import { commandIcon } from './toolbar.ts';
import { pickTransition } from './transitions.ts';

type Option = { value: string; label: string; group?: string };

interface Callbacks {
    onChange: (statement: Statement, values: Values) => void;
    onRemove: (statement: Statement) => void;
    /** Estado y botones de la voz de un diálogo. */
    voiceControls: (statement: Statement) => HTMLElement | null;
    /** Quién está en escena justo antes. */
    onStage: (statement: Statement) => ReadonlySet<string>;
    onEnter: (statement: Statement, actor: string) => void;
    onCast: () => void;
    /** Todas las instrucciones, para las fichas que enseñan lo que llevan dentro. */
    statements: () => Statement[];
    options: {
        add(statement: Statement): void;
        addCase(statement: Statement): void;
        addToDuel(statement: Statement, type: DuelPart): void;
        change(option: Statement, values: Values): void;
        move(choice: Statement, position: number, step: -1 | 1): void;
        remove(option: Statement): void;
        open(option: Statement): void;
    };
}

const CUSTOM = '*';
const DUEL_PARTS: Record<DuelPart, string> = {
    ROUND: 'Añadir ronda', DUEL_OPTION: 'Añadir respuesta', POSES: 'Poses de éxito y fracaso',
    HIT: 'Contar si acierta', MISS: 'Contar si falla', NARRATE: 'Contar al acabar la ronda',
};
const ITEM_COMMANDS = ['item-add', 'item-remove', 'if-item'];
const PLACES: Option[] = [
    { value: 'left', label: 'Izquierda' }, { value: 'center', label: 'Centro' }, { value: 'right', label: 'Derecha' },
];
const isFraction = (value: string | undefined) => Boolean(value) && !Number.isNaN(Number(value));

export function createInspector(container: HTMLElement, { onChange, onRemove, voiceControls, onStage, onEnter, onCast, statements, options: optionActions }: Callbacks) {
    let project: Project;
    let current: Statement | null = null;
    let shape = '';
    let stage: ReadonlySet<string> = new Set();

    /** Primero a quien toca: entra quien no está; los demás actúan si están. */
    function actorOptions(): Option[] {
        const { type } = current!.instruction;
        const named = (list: Project['actors'], group?: string) => list.map(({ id, name }) => ({ value: id, label: name, group }));
        const present = project.actors.filter(({ id }) => stage.has(id));
        const away = project.actors.filter(({ id }) => !stage.has(id));
        if (type === 'SPRITE_HIDE' || type === 'SPRITE_MOVE' || type === 'CAMERA_ZOOM') return named(present);
        const groups = [named(present, 'En escena'), named(away, 'Fuera de escena')];
        return (type === 'SPRITE_SHOW' ? groups.reverse() : groups).flat();
    }

    function optionsFor(field: Field, values: Values): Option[] {
        const plain = (ids: string[]) => ids.map((id) => ({ value: id, label: id }));
        const actors = actorOptions();
        switch (field.kind) {
            case 'actor':      return actors;
            case 'pose': {
                // Por estilos, si el personaje tiene alguno.
                const files = new Map(project.characters.find(({ id }) => id === values[field.of ?? 'actor'])?.poses.map((pose) => [pose?.alias, pose?.file ?? '']));
                const options = plain(project.actors.find(({ id }) => id === values[field.of ?? 'actor'])?.poses ?? []).map((option) => ({ ...option, group: styleOf(files.get(option.value) ?? '') }));
                return options.some(({ group }) => group) ? options.map((option) => ({ ...option, group: option.group || 'Base' })) : plain(options.map(({ value }) => value));
            }
            // Por lugares, si alguno tiene fondos.
            case 'background': return groupBackgrounds(project.places, project.backgrounds).flatMap(({ place, backgrounds }, _i, groups) =>
                plain(backgrounds.filter(({ missing }) => !missing).map(({ name }) => name))
                    .map((option) => ({ ...option, group: groups.some((other) => other.place && other.backgrounds.length) ? place?.name ?? 'Sin lugar' : undefined })));
            case 'music':      return plain(project.music);
            case 'sound':      return plain(project.sounds);
            case 'command':    return storyCommands().map(({ name, label, usage }) => ({ value: name, label: usage ? `${label}: ${usage}` : label }));
            case 'video':      return plain(project.videos ?? []);
            case 'puzzle':     return project.puzzles.map(({ id, title, required }) => ({ value: id, label: `${id}: ${title}${required ? ' (de historia)' : ''}` }));
            case 'place':      return (project.places ?? []).map(({ id, name }) => ({ value: id, label: name }));
            case 'item':       return project.items.map(({ id, name }) => ({ value: id, label: name }));
            case 'cg':         return (project.cgs ?? []).map(({ id, title }) => ({ value: id, label: title }));
            case 'ending':     return (project.endings ?? []).map(({ id, name }) => ({ value: id, label: name }));
            case 'fact':       return (project.actors.find(({ id }) => id === values.actor)?.facts ?? []).map(({ id, label }) => ({ value: id, label: label || id }));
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
            case 'color':
                return `<input type="color" value="${escapeHtml(value.length === 4 ? value.replace(/[^#]/g, '$&$&') : value)}" ${attributes}>`;
            case 'text':
                return `<textarea rows="2" ${attributes}>${escapeHtml(value)}</textarea>`;
            case 'scene':
                return `<button type="button" class="picker" value="${escapeHtml(value)}" aria-haspopup="dialog" data-scene-pick ${attributes}>${escapeHtml(pickedLabel(project.sceneList, value, 'Elige una escena'))}</button>`;
            case 'transition': {
                const name = !value ? field.placeholder! : field.options!.find((option) => option.value === value)?.label.split(': ')[0] ?? `${value} (no existe)`;
                return `<button type="button" class="picker" value="${escapeHtml(value)}" aria-haspopup="dialog" data-transition-pick ${attributes}>${escapeHtml(name)}</button>`;
            }
            case 'cast':
                return `<button type="button" class="btn" id="${id}" data-cast>${icon('people')}Elegir personajes</button>
                    <small>${escapeHtml(value.split(',').map((name) => project.actors.find((actor) => actor.id === name.trim())?.name ?? name.trim()).join(', '))}</small>`;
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
            const away = (field.kind === 'actor' || field.kind === 'target') && project.actors.find(({ id }) => id === selected);
            options.unshift({ value: selected, label: away ? `${away.name} (no está en escena)` : `${selected} (no existe)` });
        }
        const empty = field.optional ? `<option value="">${escapeHtml(field.placeholder ?? '—')}</option>` : '';
        const item = (option: Option) => `
            <option value="${escapeHtml(option.value)}" ${option.value === selected ? 'selected' : ''}>${escapeHtml(option.label)}</option>`;
        const groups = [...new Set(options.map(({ group }) => group))];
        const select = `<select ${attributes}>${empty}${groups.map((group) => {
            const items = options.filter((option) => option.group === group).map(item).join('');
            return group ? `<optgroup label="${escapeHtml(group)}">${items}</optgroup>` : items;
        }).join('')}</select>`;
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

    /** Lo que dice una tarjeta o un dato se escribe en Personajes o en Lugares. */
    function dossierLink(command: string, { actor = '', if: kind }: Values): string {
        const link = (page: string, query: string, label: string) => `<div class="links"><a class="btn" target="dan-${page}" href="/dev/${page}.html${query}">${icon('pen')}${label}</a></div>`;
        if (command === 'place') return link('places', '', 'Editar los lugares');
        if (ITEM_COMMANDS.includes(command) || (command === 'option' && kind === 'item')) return link('items', '', 'Crear o editar objetos');
        if (command === 'cg' || command === 'picture') return link('gallery', '', 'Editar la galería');
        if (command === 'background') return link('places', '', 'Clasificar los fondos');
        return command === 'card' || command === 'reveal' ? link('characters', `?id=${encodeURIComponent(actor)}`, 'Editar su ficha') : '';
    }

    /** Quien actúa y no está a la vista: por qué, y cómo hacerlo entrar. */
    function absence(statement: Statement): { actor: string; html: string } | null {
        const { instruction } = statement;
        const actor = instruction.type === 'DIALOGUE' ? instruction.actor : needsOnStage(statement, project.actors.map(({ id }) => id));
        const name = project.actors.find(({ id }) => id === actor)?.name;
        // En un duelo están los dos, hayan entrado o no.
        if (!actor || !name || stage.has(actor) || duelAround(statements(), statements().indexOf(statement)) !== -1) return null;
        const text = instruction.type === 'DIALOGUE' ? `${name} habla sin estar a la vista. Si es lo que quieres, déjalo así.`
            : instruction.type === 'CAMERA_ZOOM' ? `${name} no está en escena: la cámara mirará al centro.`
                : `${name} no está en escena: esto no hará nada.`;
        return { actor, html: `<div class="absence ${instruction.type === 'DIALOGUE' ? '' : 'absence--problem'}"><p>${escapeHtml(text)}</p>
            <button type="button" class="btn" data-enter>${icon('plus')}Que entre antes</button></div>` };
    }

    /** La elección entera de un vistazo: el texto de cada opción, su condición y su orden. */
    function choiceMenu(choice: Statement): string {
        const list = optionsOf(statements(), choice);
        const summary = COMMANDS.find(({ id }) => id === 'option')!.summary;
        const button = (action: string, index: number, name: Parameters<typeof icon>[0], label: string, disabled = false) =>
            `<button type="button" class="btn btn--icon" data-option-${action}="${index}" ${disabled ? 'disabled' : ''} title="${label}" aria-label="${label}: opción ${index + 1}">${icon(name)}</button>`;
        return `<ol class="options">${list.map(({ instruction }, index) => {
            const values = valuesOf(instruction);
            const condition = summary({ ...values, text: '' }, {} as never);
            return `<li><input type="text" value="${escapeHtml(values.text)}" data-option="${index}" aria-label="Texto de la opción ${index + 1}" spellcheck="true" autocomplete="off">
                <span class="options__tools"><small>${escapeHtml(condition ? condition[0].toUpperCase() + condition.slice(1) : 'Se ofrece siempre')}</small>
                ${button('open', index, 'pen', 'Condición y contenido')}
                ${button('up', index, 'up', 'Subir', index === 0)}
                ${button('down', index, 'down', 'Bajar', index === list.length - 1)}
                ${button('remove', index, 'trash', 'Quitar con lo que lleva dentro')}</span></li>`;
        }).join('')}</ol>
        ${list.length ? '' : '<p class="absence absence--problem">Todavía no tiene opciones.</p>'}
        <div class="links"><button type="button" class="btn" data-option-add>${icon('plus')}Añadir opción</button></div>`;
    }

    function wireChoice(choice: Statement): void {
        const each = (action: string, run: (position: number) => void) => container.querySelectorAll<HTMLElement>(`[data-option-${action}]`)
            .forEach((button) => button.addEventListener('click', () => run(Number(button.getAttribute(`data-option-${action}`)))));
        const now = (position: number) => optionsOf(statements(), current!)[position];
        const redraw = () => { shape = ''; if (current) show(current, true); };
        container.querySelectorAll<HTMLInputElement>('[data-option]').forEach((input) => input.addEventListener('input', () => {
            const text = input.value.trim();
            input.setAttribute('aria-invalid', String(!text));
            const option = now(Number(input.dataset.option));
            if (text && option) optionActions.change(option, { ...valuesOf(option.instruction), text });
        }));
        each('open', (position) => optionActions.open(now(position)));
        each('up', (position) => { optionActions.move(current!, position, -1); redraw(); });
        each('down', (position) => { optionActions.move(current!, position, 1); redraw(); });
        each('remove', (position) => { optionActions.remove(now(position)); redraw(); });
        container.querySelector('[data-option-add]')?.addEventListener('click', () => optionActions.add(current ?? choice));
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
        stage = onStage(statement!);
        const values = valuesOf(statement!.instruction);
        const fields = visibleFields(statement!, values);
        const custom = fields.map((field) => isFraction(values[field.key]));
        const inside = command.id === 'choice' ? optionsOf(statements(), statement!).length : 0;
        const duelParts = duelPartsFor(statements(), statement!);
        const nextShape = [command.id, ...duelParts, statement!.line, inside, values.if, values.actor, values.left, values.right, values.puzzleId, values.names, ...fields.map(({ key }) => key), ...custom, ...stage].join('/');
        const { key: focused, option: focusedOption } = container.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : {} as DOMStringMap;
        if (nextShape === shape && (focused || focusedOption) && !force) return;
        shape = nextShape;
        const away = absence(statement!);
        const hasCases = command.type.startsWith('IF_') || command.type === 'ELIF';

        container.innerHTML = `
            <h2><span class="tag" data-group="${command.group}">${icon(commandIcon(command))}${command.label}</span>
                <button type="button" class="btn btn--icon btn--danger" data-remove aria-label="Quitar" title="Quitar del guion">${icon('trash')}</button></h2>
            <div class="card">
                <p class="muted">${escapeHtml(command.help)}</p>
                ${away?.html ?? ''}
                ${fields.map((field) => `
                    <div class="row row--${field.kind}">
                        <label for="campo-${field.key}">${escapeHtml(field.label)}</label>
                        <div>${control(field, values)}
                        ${field.help ? `<small id="campo-${field.key}-ayuda">${escapeHtml(field.help)}</small>` : ''}</div>
                    </div>`).join('')}
                ${command.id === 'choice' ? choiceMenu(statement!) : ''}
                ${command.id === 'option' ? `<div class="links"><button type="button" class="btn" data-option-add>${icon('plus')}Añadir otra opción</button></div>` : ''}
                ${duelParts.length ? `<div class="links">${duelParts.map((part) => `<button type="button" class="btn" data-duel-add="${part}">${icon('plus')}${DUEL_PARTS[part]}</button>`).join('')}</div>` : ''}
                ${hasCases ? `<div class="links"><button type="button" class="btn" data-case-add>${icon('plus')}Añadir otro caso</button></div>` : ''}
                ${dossierLink(command.id, values)}
                ${command.id === 'puzzle' ? puzzleLinks(values.puzzleId) : ''}
            </div>`;
        showVoice();
        if (command.id === 'choice' || command.id === 'option') wireChoice(statement!);
        for (const button of container.querySelectorAll<HTMLElement>('[data-duel-add]')) {
            button.addEventListener('click', () => current && optionActions.addToDuel(current, button.dataset.duelAdd as DuelPart));
        }
        container.querySelector('[data-case-add]')?.addEventListener('click', () => current && optionActions.addCase(current));
        container.querySelector('[data-cast]')?.addEventListener('click', onCast);
        /** Botón que abre una galería o un buscador y se comporta como un campo. */
        const picks = (name: string, pick: (value: string) => Promise<string | null>) => {
            const picker = container.querySelector<HTMLButtonElement>(`[data-${name}-pick]`);
            picker?.addEventListener('click', async () => {
                const value = await pick(picker.value);
                if (value === null || !picker.isConnected) return;
                picker.value = value;
                for (const event of ['input', 'change']) picker.dispatchEvent(new Event(event, { bubbles: true }));
            });
        };
        picks('scene', async (value) => await pickScene(project.sceneList, { current: value }) || null);
        picks('transition', (value) => {
            const { options, placeholder } = fields.find(({ kind }) => kind === 'transition')!;
            return pickTransition(options!, { current: value, empty: placeholder!, stays: command.id === 'goto' });
        });
        container.querySelector('[data-enter]')?.addEventListener('click', () => current && onEnter(current, away!.actor));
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

    const apply = (event: Event) => {
        const element = event.target as HTMLInputElement;
        const field = current && commandFor(current.instruction)!.fields.find(({ key }) => key === element.dataset.key);
        if (!current || !field || Boolean(field.late) !== (event.type === 'change')) return;
        const value = read(element, field);
        element.setAttribute('aria-invalid', String(value === undefined));
        if (value === undefined) return;
        if (element.dataset.percent !== undefined) element.nextElementSibling!.textContent = `${element.value} %`;

        // Otra condición pide otros datos: los anteriores no valen.
        const values: Values = current.instruction.type === 'OPTION' && field.key === 'if'
            ? { text: current.instruction.text, if: value, ...(value === 'item' && project.items.length && { item: project.items[0].id }) } : { ...valuesOf(current.instruction), [field.key]: value };
        if (field.key === 'actor') {
            const poses = project.actors.find(({ id }) => id === value)?.poses ?? [];
            if ('pose' in values && !poses.includes(values.pose!)) values.pose = poses[0] ?? values.pose;
            const facts = (project.actors.find(({ id }) => id === value)?.facts ?? []).map(({ id }) => id);
            if ('fact' in values && !facts.includes(values.fact!)) values.fact = facts[0] ?? values.fact;
        }
        // La pose de otro personaje no vale.
        for (const { key, of } of commandFor(current.instruction)!.fields) {
            if (of !== field.key || !values[key]) continue;
            if (!project.actors.find(({ id }) => id === value)?.poses.includes(values[key]!)) values[key] = '';
        }
        onChange(current, values);
        if (field.kind === 'voice') showVoice();
    };
    container.addEventListener('input', apply);
    container.addEventListener('change', apply);
    // Al salir del campo se muestra lo que quedó escrito en el guion.
    container.addEventListener('change', (event) => { if (!(event.target as HTMLElement).dataset.option) show(current, true); });

    return {
        show,
        showVoice,
        setProject(next: Project) { project = next; show(current, true); },
    };
}
