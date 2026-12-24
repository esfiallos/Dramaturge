// dev/editor/files.ts — qué escena está abierta, su borrador y guardarla en public/scripts/.

import { openScene, ProjectError, saveScene } from '../project.ts';
import { toast } from '../shared/shell.js';
import { ask } from './dialog.ts';

/** El borrador sobrevive a recargar la página; la vista previa lee `dan_script`. */
const KEYS = { text: 'dan_script', path: 'dan_filename', saved: 'dan_opened', version: 'dan_version' };

interface Options {
    getText: () => string;
    /** Muestra un guion recién abierto. */
    setText: (text: string) => void;
    /** Cambió la escena abierta o si está guardada. */
    onStatus: () => void;
    /** Hay una escena nueva en el proyecto. */
    onCreated: (path: string) => void;
    scenes: () => string[];
}

const validatePath = (path: string) =>
    /^[\w-]+(\/[\w-]+)*$/.test(path) ? null : 'Usa letras sin tilde, números, guiones y / para las carpetas. Ejemplo: cap01/scene_02';

export function createFiles({ getText, setText, onStatus, onCreated, scenes }: Options) {
    /** Escena del proyecto abierta; vacío si el guion no pertenece a ninguna. */
    let path = localStorage.getItem(KEYS.version) ? localStorage.getItem(KEYS.path) ?? '' : '';
    let version: string | null = path ? localStorage.getItem(KEYS.version) : null;
    let saved = localStorage.getItem(KEYS.saved) ?? '';
    let saving = false;

    function remember(text: string) {
        localStorage.setItem(KEYS.saved, saved = text);
        localStorage.setItem(KEYS.path, path);
        localStorage.setItem(KEYS.version, version ?? '');
        saveDraft();
    }
    function saveDraft() {
        localStorage.setItem(KEYS.text, getText());
        onStatus();
    }
    const isDirty = () => getText() !== saved;

    /** Permiso para reemplazar lo que hay en pantalla. */
    async function canLeave(): Promise<boolean> {
        if (!isDirty() || !getText().trim()) return true;
        const answer = await ask({
            title: 'Hay cambios sin guardar', message: `¿Qué hago con los cambios de ${path || 'este guion'}?`,
            actions: [{ value: 'discard', label: 'Descartarlos', danger: true }, { value: 'save', label: 'Guardar y seguir' }],
        });
        return answer?.action === 'discard' || (answer?.action === 'save' && await save());
    }

    function show(text: string, nextPath: string, nextVersion: string | null) {
        path = nextPath;
        version = nextVersion;
        saved = text;
        setText(text);
        remember(text);
    }

    async function open(nextPath: string): Promise<void> {
        if (!await canLeave()) return;
        try {
            const file = await openScene(nextPath);
            show(file.text, nextPath, file.version);
        } catch (error) {
            toast((error as Error).message, true);
        }
    }

    async function askPath(title: string, message: string): Promise<string | null> {
        const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : 'cap01/';
        const answer = await ask({
            title, message,
            input: {
                label: 'Nombre, dentro de public/scripts', value: folder,
                validate: (value) => validatePath(value) ?? (scenes().includes(value) ? 'Ya existe una escena con ese nombre.' : null),
            },
            actions: [{ value: 'ok', label: 'Crear' }],
        });
        return answer?.text ?? null;
    }

    async function create(): Promise<void> {
        if (!await canLeave()) return;
        const next = await askPath('Nueva escena', 'Se crea vacía en el proyecto.');
        if (!next) return;
        try {
            const { version: created } = await saveScene(next, '', null);
            show('', next, created);
            onCreated(next);
        } catch (error) {
            toast((error as Error).message, true);
        }
    }

    /** True si quedó guardado. */
    async function save(): Promise<boolean> {
        if (saving) return false;
        const isNew = !path;
        const target = path || await askPath('Guardar en el proyecto', 'Este guion aún no tiene archivo.');
        if (!target) return false;
        const text = getText();
        saving = true;
        try {
            let result: { version: string };
            try {
                result = await saveScene(target, text, isNew ? null : version);
            } catch (error) {
                if (!(error instanceof ProjectError) || error.status !== 409) throw error;
                const answer = await ask({
                    title: 'El archivo cambió fuera del editor',
                    message: `${target}.dan no es el que abriste. Si lo sobrescribes, se pierde lo que tenga ahora.`,
                    actions: [{ value: 'overwrite', label: 'Sobrescribir', danger: true }, { value: 'reload', label: 'Abrir el del disco' }],
                });
                if (answer?.action === 'reload') {
                    const file = await openScene(target);
                    show(file.text, target, file.version);
                    return false;
                }
                if (answer?.action !== 'overwrite') return false;
                result = await saveScene(target, text, error.data.version ?? null);
            }
            path = target;
            version = result.version;
            remember(text);
            if (isNew) onCreated(target);
            toast(`Guardado en public/scripts/${target}.dan`);
            return true;
        } catch (error) {
            toast((error as Error).message, true);
            return false;
        } finally {
            saving = false;
        }
    }

    return {
        open, create, save, saveDraft, isDirty,
        path: () => path,
        /** Nombre para archivos descargados. */
        name: () => path.split('/').at(-1) || 'escena',

        /** Un archivo del ordenador: no pertenece al proyecto hasta guardarlo. */
        async importText(text: string) {
            if (!await canLeave()) return;
            show('', '', null);
            setText(text.replace(/\r\n/g, '\n'));
            saveDraft();
        },

        /** Al arrancar: si no hay cambios propios, trae lo último del disco. */
        async refresh() {
            if (!path || isDirty()) return;
            const file = await openScene(path).catch(() => null);
            if (file && file.version !== version && !isDirty()) show(file.text, path, file.version);
        },
    };
}
