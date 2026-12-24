// dev/shared/shell.js — cabecera común de las herramientas y utilidades compartidas.

import '../../src/ui/styles/tokens.css';
import './dev.css';
import logo from '../../src/ui/styles/art/logo.svg?raw';
import { icon } from '../../src/ui/icons.ts';

const PAGES = [
    { id: 'editor',     label: 'Guion',      icon: 'pen',    href: '/dev/editor.html' },
    { id: 'puzzles',    label: 'Acertijos',  icon: 'puzzle', href: '/dev/puzzles.html' },
    { id: 'characters', label: 'Personajes', icon: 'people', href: '/dev/characters.html' },
    { id: 'debug',      label: 'Depurar',    icon: 'bug',    href: '/dev/debug.html' },
];

/** @param {'editor'|'puzzles'|'characters'|'debug'} current */
export function mountShell(current) {
    const header = document.createElement('header');
    header.className = 'shell';
    header.innerHTML = `
        <a class="shell__brand" href="/dev/editor.html"><span class="shell__logo">${logo}</span>Dramaturge <small>taller</small></a>
        <nav>${PAGES.map((page) => `
            <a href="${page.href}" ${page.id === current ? 'aria-current="page"' : ''}>${icon(/** @type {any} */ (page.icon))}${page.label}</a>`).join('')}
        </nav>
        <a class="shell__play" href="/">${icon('play')}Jugar</a>`;
    document.body.prepend(header);
    paintIcons(document);
}

/** Antepone el icono a cada elemento con `data-icon="nombre"`. */
export function paintIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((element) => {
        element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon));
        element.removeAttribute('data-icon');
    });
}

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function download(filename, content, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    link.click();
    URL.revokeObjectURL(url);
}

let toastTimer;
export function toast(message, isError = false) {
    let element = document.querySelector('.dev-toast');
    if (!element) {
        element = Object.assign(document.createElement('div'), { className: 'dev-toast' });
        element.setAttribute('role', 'status');
        document.body.append(element);
    }
    element.textContent = message;
    element.classList.toggle('dev-toast--error', isError);
    element.classList.add('dev-toast--visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('dev-toast--visible'), 2800);
}
