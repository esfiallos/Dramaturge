// src/main.ts — arranque de producción: crea la interfaz, el motor y los conecta.

import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/rich.css';

import { db }               from './core/database/db.ts';
import { createContent }    from './core/content.ts';
import { Dramaturge }       from './core/Engine.ts';
import { KParser }          from './core/parser/Parser.ts';
import { SaveManager }      from './core/SaveManager.ts';
import { SceneManager }     from './core/SceneManager.ts';
import { GameState }        from './core/State.ts';
import { t }                from './core/i18n.ts';
import { loadInterface }    from './core/interface.ts';
import { mapCg, mapInterface, mapMoment, mapTitle } from './core/texts.ts';
import { loadGallery }      from './core/gallery.ts';
import { loadMoved }        from './core/moved.ts';
import { loadStory }        from './core/story.ts';
import { loadTitles }       from './core/titles.ts';
import { AudioManager }     from './modules/Audio.ts';
import { PuzzleSystem }     from './modules/PuzzleSystem.ts';
import { Renderer }         from './modules/Renderer.ts';
import './extensions/index.ts';
import { NOVEL }            from './novel.ts';
import { App }              from './ui/App.ts';
import { loadLanguage }     from './ui/language.ts';
import { applyInterface }   from './ui/theme.ts';
import { Loading }          from './ui/components/Loading.ts';
import { Modal }            from './ui/components/Modal.ts';
import { Toast }            from './ui/components/Toast.ts';

async function start() {
    // Antes que nada: las pantallas toman sus textos al crearse.
    const [languages, written] = await Promise.all([loadLanguage(), loadInterface()]);
    applyInterface(written);
    const ui = mapInterface(written, t);
    document.title = t(NOVEL.title);
    document.querySelector('#rotate-hint p')!.textContent = t('Gira tu dispositivo para jugar');
    // La interfaz va primero: Renderer busca su DOM al construirse.
    const app = new App(document.getElementById('stage')!, NOVEL, { modal: new Modal(), toast: new Toast(), loading: new Loading(), languages, ui });

    const renderer     = new Renderer();
    const audio        = new AudioManager();
    const saveManager  = new SaveManager(db);
    const content      = createContent();
    const engine       = new Dramaturge(content, renderer, audio, new GameState(), saveManager);
    const sceneManager = new SceneManager(engine, new KParser());
    const puzzleSystem = new PuzzleSystem(content, app.puzzles, NOVEL.puzzleHost, () => engine.state, undefined, (name, volume) => audio.playSE(name, volume));

    engine.sceneLoader    = (target, transition) => sceneManager.goto(target, transition);
    engine.puzzleResolver = (puzzleId) => puzzleSystem.open(puzzleId);
    engine.choiceResolver = (question) => app.choose(question);
    engine.duelResolver   = (duel) => app.fight(duel);
    engine.textResolver   = (question) => app.write(question);
    engine.coinNames      = ui.coins;

    const [titles, cgs, moments, moved] = await Promise.all([loadTitles(), loadGallery(), loadStory(), loadMoved(), renderer.init()]);
    // «Jugar escena» del editor abre /?escena=cap01/scene_02.
    // La página «Título» enseña una portada con /?portada=capitulo_1.
    // La página «Historia» enseña el tapiz con /?historia=bosque.
    // La página «Interfaz» enseña una parte con /?interfaz=pause.
    const query = new URLSearchParams(import.meta.env.DEV ? location.search : '');
    await app.start({ content, engine, saveManager, sceneManager, puzzleSystem, audio,
        titles: titles.map((title) => mapTitle(title, t)), cgs: cgs.map((cg) => mapCg(cg, t)), moments: moments.map((moment) => mapMoment(moment, t)), moved },
        { scene: query.get('escena'), title: query.get('portada'), story: query.get('historia'), interface: query.get('interfaz') });
}

start();

// En desarrollo el Service Worker interferiría con el HMR de Vite. En escritorio sobra: los archivos ya están en el equipo.
if ('serviceWorker' in navigator && import.meta.env.PROD && !('__TAURI_INTERNALS__' in window)) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
            .catch((error) => console.warn('[SW] Error al registrar:', error));
    });
}
