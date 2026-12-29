// dev/editor/files.ts — qué escena está abierta, su borrador y guardarla en public/scripts/.

import { openScene, ProjectError, saveScene } from '../project.ts';
import { idFrom } from '../characters/rules.ts';
import { folderOf } from '../scenes/rules.ts';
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
    /** Hay una escena nueva en el proyecto, con el título que se le dio. */
    onCreated: (path: string, title: string) => void;
    /** Se abrió otra escena, o la misma tras crearla. */
    onOpened: (path: string) => void;
    scenes: () => string[];
}

const FOLDER = /^[\w-]+(\/[\w-]+)*$/;

export function createFiles({ getText, setText, onStatus, onCreated, onOpened, scenes }: Options) {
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
        onOpened(path);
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

    /** Pide título y capítulo: de ahí sale el nombre del archivo. */
    async function askPath(title: string, message: string, action: string, folder = folderOf(path), name = ''): Promise<{ path: string; title: string } | null> {
        const taken = scenes();
        const pathFor = (text: string, inside: string) => {
            const prefix = inside ? `${inside}/` : '';
            const id = idFrom(text, taken.filter((other) => folderOf(other) === inside).map((other) => other.slice(prefix.length)));
            return id && `${prefix}${id}`;
        };
        const answer = await ask({
            title, message,
            input: {
                label: 'Título', value: name,
                validate: (text, inside) => (!pathFor(text, inside) ? 'Escribe un título, con alguna letra o número.'
                    : inside && !FOLDER.test(inside) ? 'La carpeta solo admite letras sin tilde, números, guiones y /. Ejemplo: cap02' : null),
            },
            folder: { label: 'Capítulo (carpeta)', value: folder || (taken.length ? '' : 'cap01'), options: [...new Set(taken.map(folderOf))].filter(Boolean) },
            actions: [{ value: 'ok', label: action }],
        });
        return answer && { path: pathFor(answer.text, answer.folder), title: answer.text };
    }

    async function add(text: string, target: { path: string; title: string }): Promise<void> {
        const { version: created } = await saveScene(target.path, text, null);
        onCreated(target.path, target.title);
        show(text, target.path, created);
    }

    /** Sin `folder`, en el capítulo de la escena abierta. */
    async function create(folder?: string): Promise<void> {
        if (!await canLeave()) return;
        const next = await askPath('Nueva escena', 'Se crea vacía en el proyecto.', 'Crear', folder);
        if (!next) return;
        await add('', next).catch((error: Error) => toast(error.message, true));
    }

    /** Copia lo guardado de una escena y abre la copia. */
    async function duplicate(source: string, name: string): Promise<void> {
        if (!await canLeave()) return;
        const next = await askPath('Duplicar escena', 'La copia empieza con el mismo guion y usa las mismas voces.', 'Duplicar', folderOf(source), `${name} (copia)`);
        if (!next) return;
        try {
            await add((await openScene(source)).text, next);
        } catch (error) {
            toast((error as Error).message, true);
        }
    }

    /** True si quedó guardado. */
    async function save(): Promise<boolean> {
        if (saving) return false;
        const isNew = !path;
        const asked = isNew ? await askPath('Guardar en el proyecto', 'Este guion aún no tiene archivo.', 'Guardar') : null;
        const target = asked?.path ?? path;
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
            if (asked) {
                onCreated(target, asked.title);
                onOpened(target);
            }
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
        open, create, duplicate, save, saveDraft, isDirty,
        path: () => path,
        /** Nombre para archivos descargados. */
        name: () => path.split('/').at(-1) || 'escena',

        /** Borraron el archivo abierto: lo escrito sigue como borrador. */
        detach() {
            path = '';
            version = null;
            remember('');
        },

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
