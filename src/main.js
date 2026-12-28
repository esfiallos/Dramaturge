// src/main.js — arranque de producción: crea la interfaz, el motor y los conecta.

import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';

import { db }               from './core/database/db.ts';
import { createContent }    from './core/content.ts';
import { Dramaturge }       from './core/Engine.ts';
import { KParser }          from './core/parser/Parser.ts';
import { SaveManager }      from './core/SaveManager.ts';
import { SceneManager }     from './core/SceneManager.js';
import { GameState }        from './core/State.ts';
import { AudioManager }     from './modules/Audio.js';
import { PuzzleSystem }     from './modules/PuzzleSystem.ts';
import { Renderer }         from './modules/Renderer.ts';
import { NOVEL }            from './novel.ts';
import { App }              from './ui/App.ts';
import { Loading }          from './ui/components/Loading.ts';
import { Modal }            from './ui/components/Modal.ts';
import { Toast }            from './ui/components/Toast.ts';

async function start() {
    document.title = NOVEL.title;
    // La interfaz va primero: Renderer busca su DOM al construirse.
    const app = new App(document.getElementById('stage'), NOVEL, { modal: new Modal(), toast: new Toast(), loading: new Loading() });

    const renderer     = new Renderer();
    const audio        = new AudioManager();
    const saveManager  = new SaveManager(db);
    const content      = createContent();
    const engine       = new Dramaturge(content, renderer, audio, new GameState(), saveManager);
    const sceneManager = new SceneManager(engine, new KParser());
    const puzzleSystem = new PuzzleSystem(content, app.puzzles, NOVEL.puzzleHost, () => engine.state);

    engine.sceneLoader    = (target, fadeColor) => sceneManager.goto(target, fadeColor);
    engine.puzzleResolver = (puzzleId) => puzzleSystem.open(puzzleId);

    await renderer.init();
    // «Jugar escena» del editor abre /?escena=cap01/scene_02.
    const scene = import.meta.env.DEV ? new URLSearchParams(location.search).get('escena') : null;
    await app.start({ content, engine, saveManager, sceneManager, puzzleSystem, audio }, scene);
}

start();

// En desarrollo el Service Worker interferiría con el HMR de Vite.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
            .catch((error) => console.warn('[SW] Error al registrar:', error));
    });
}
