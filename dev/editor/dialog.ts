// dev/editor/dialog.ts — preguntas al guionista.

import { escapeHtml } from '../shared/shell.ts';

interface Question {
    title: string;
    message: string;
    /** Detalle, una línea por elemento. */
    list?: string[];
    /** Botones, del menos al más recomendado. */
    actions: { value: string; label: string; danger?: boolean }[];
    /** Pide un texto. Devuelve un aviso si no es válido. */
    input?: { label: string; value: string; validate: (value: string, folder: string) => string | null };
    /** Pide además una carpeta, con las que ya hay como sugerencia. */
    folder?: { label: string; value: string; options: string[] };
}

/** Resuelve con la acción y el texto; null si se cancela. */
export function ask({ title, message, list, actions, input, folder }: Question): Promise<{ action: string; text: string; folder: string } | null> {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = `
        <form method="dialog">
            <h2>${escapeHtml(title)}</h2>
            <div class="dialog__body">
                <p>${escapeHtml(message)}</p>
                ${list ? `<ul class="dialog__list">${list.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
                ${input ? `<label class="field">${escapeHtml(input.label)}<input name="text" value="${escapeHtml(input.value)}" spellcheck="false" autocomplete="off"></label>
                ${folder ? `<label class="field">${escapeHtml(folder.label)}<input name="folder" list="dialog-folders" value="${escapeHtml(folder.value)}" spellcheck="false" autocomplete="off"></label>
                <datalist id="dialog-folders">${folder.options.map((option) => `<option value="${escapeHtml(option)}"></option>`).join('')}</datalist>` : ''}
                <p class="field__error" role="alert"></p>` : ''}
            </div>
            <div class="dialog__actions">
                <button type="button" class="btn" data-cancel>${actions.length ? 'Cancelar' : 'Entendido'}</button>
                ${actions.map(({ value, label, danger }, index) => `
                    <button value="${value}" class="btn ${danger ? 'btn--danger' : index === actions.length - 1 ? 'btn--primary' : ''}">${escapeHtml(label)}</button>`).join('')}
            </div>
        </form>`;
    document.body.append(dialog);
    const field = dialog.querySelector('input');
    const folderText = () => dialog.querySelector<HTMLInputElement>('[name="folder"]')?.value.trim() ?? '';
    dialog.querySelector('[data-cancel]')!.addEventListener('click', () => dialog.close());
    dialog.querySelector('form')!.addEventListener('submit', (event) => {
        const problem = input?.validate(field!.value.trim(), folderText());
        if (!problem) return;
        event.preventDefault();
        dialog.querySelector('.field__error')!.textContent = problem;
        field!.focus();
    });
    dialog.showModal();
    field?.select();
    return new Promise((resolve) => dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue ? { action: dialog.returnValue, text: field?.value.trim() ?? '', folder: folderText() } : null);
    }));
}
