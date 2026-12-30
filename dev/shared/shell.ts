// dev/shared/shell.ts — cabecera común de las herramientas y utilidades compartidas.
// Cada página lo carga en <head> con blocking="render": la cabecera está desde el primer fotograma.

import logo from '../../src/ui/styles/art/logo.svg?raw';
import { icon, type IconName } from '../../src/ui/icons.ts';

const PAGES: { id: string; label: string; icon: IconName; href: string }[] = [
    { id: 'editor',     label: 'Guion',      icon: 'pen',    href: '/dev/editor.html' },
    { id: 'branches',   label: 'Ramas',      icon: 'branch', href: '/dev/branches.html' },
    { id: 'puzzles',    label: 'Acertijos',  icon: 'puzzle', href: '/dev/puzzles.html' },
    { id: 'characters', label: 'Personajes', icon: 'people', href: '/dev/characters.html' },
    { id: 'places',     label: 'Lugares',    icon: 'image',  href: '/dev/places.html' },
    { id: 'items',      label: 'Objetos',    icon: 'bag',    href: '/dev/items.html' },
    { id: 'gallery',    label: 'Galería',    icon: 'frame',  href: '/dev/gallery.html' },
    { id: 'title',      label: 'Título',     icon: 'title',  href: '/dev/title.html' },
    { id: 'story',      label: 'Historia',   icon: 'tapestry', href: '/dev/story.html' },
    { id: 'endings',    label: 'Finales',    icon: 'flag',   href: '/dev/endings.html' },
    { id: 'interface',  label: 'Interfaz',   icon: 'palette', href: '/dev/interface.html' },
    { id: 'languages',  label: 'Idiomas',    icon: 'globe',  href: '/dev/languages.html' },
    { id: 'debug',      label: 'Depurar',    icon: 'bug',    href: '/dev/debug.html' },
];

/** @param current La página, en `<body data-page>`. */
function mountShell(current: string): void {
    const header = document.createElement('header');
    header.className = 'shell';
    header.innerHTML = `
        <a class="shell__brand" href="/dev/editor.html"><span class="shell__logo">${logo}</span>Dramaturge <small>taller</small></a>
        <nav>${PAGES.map((page) => `
            <a href="${page.href}" title="${page.label}" ${page.id === current ? 'aria-current="page"' : ''}>${icon(page.icon)}${page.label}</a>`).join('')}
        </nav>
        <a class="shell__play" href="/">${icon('play')}Jugar</a>`;
    document.body.prepend(header);
    paintIcons(document);
}

/** Antepone el icono a cada elemento con `data-icon="nombre"`. */
export function paintIcons(root: ParentNode): void {
    root.querySelectorAll<HTMLElement>('[data-icon]').forEach((element) => {
        element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon as IconName));
        element.removeAttribute('data-icon');
    });
}

export function escapeHtml(value: unknown): string {
    return String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function download(filename: string, content: BlobPart, type = 'text/plain'): void {
    const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    link.click();
    URL.revokeObjectURL(url);
}

if (document.body.dataset.page) mountShell(document.body.dataset.page);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(message: string, isError = false): void {
    let element = document.querySelector<HTMLElement>('.dev-toast');
    if (!element) {
        element = Object.assign(document.createElement('div'), { className: 'dev-toast', popover: 'manual' });
        element.setAttribute('role', 'status');
        document.body.append(element);
    }
    element.textContent = message;
    element.classList.toggle('dev-toast--error', isError);
    // Se vuelve a poner encima: un diálogo abierto después lo taparía.
    if (element.matches(':popover-open')) element.hidePopover();
    element.showPopover();
    element.classList.add('dev-toast--visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('dev-toast--visible'), 2800);
}
