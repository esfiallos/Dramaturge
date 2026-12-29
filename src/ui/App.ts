// src/ui/App.ts
//
// Flujo del juego: qué pantalla se abre y qué hace cada botón.
// Las pantallas no se conocen entre sí; avisan aquí con callbacks.

import { SLOT_CONFIG } from '../config/slots.js';
import type { GameContent } from '../core/content.ts';
import type { Dramaturge } from '../core/Engine.ts';
import type { ChoiceQuestion } from '../core/EngineHooks.ts';
import { FlagHistory } from '../core/FlagHistory.ts';
import { galleryItems, type CgData } from '../core/gallery.ts';
import { Character } from '../core/models/Character.ts';
import { currentFile, type MovedScenes } from '../core/moved.ts';
import { ReadProgress } from '../core/ReadProgress.ts';
import type { SaveManager } from '../core/SaveManager.ts';
import type { SceneManager } from '../core/SceneManager.js';
import type { AudioSettings, GameState, SaveSlotId } from '../core/State.ts';
import { loadSeen, saveSeen, tapestry, type StoryMoment } from '../core/story.ts';
import { pickTitle, type TitleProgress, type TitleVersion } from '../core/titles.ts';
import type { AudioManager } from '../modules/Audio.js';
import type { PuzzleSystem } from '../modules/PuzzleSystem.ts';
import type { Novel } from '../novel.ts';
import type { Loading } from './components/Loading.ts';
import type { Modal, ModalOptions } from './components/Modal.ts';
import type { Toast } from './components/Toast.ts';
import { PuzzleFlow } from './PuzzleFlow.ts';
import { playTimeLabel, sceneLabel } from './sceneLabel.ts';
import { ScreenManager } from './ScreenManager.ts';
import { BacklogScreen } from './screens/backlog/BacklogScreen.ts';
import { CastScreen } from './screens/cast/CastScreen.ts';
import { GalleryScreen } from './screens/gallery/GalleryScreen.ts';
import { GameScreen } from './screens/game/GameScreen.ts';
import { PauseScreen } from './screens/pause/PauseScreen.ts';
import { loadTextSpeed, saveTextSpeed } from './textSpeed.ts';
import { type AudioChannel, SettingsScreen } from './screens/settings/SettingsScreen.ts';
import { type SlotsMode, SlotsScreen, type SlotStates } from './screens/slots/SlotsScreen.ts';
import { StoryScreen } from './screens/story/StoryScreen.ts';
import { TitleScreen } from './screens/title/TitleScreen.ts';

/** Descarta dobles clics y rebotes de teclado. */
const INPUT_COOLDOWN_MS = 60;

const VOLUME_KEY: Record<AudioChannel, keyof AudioSettings> = {
    bgm: 'bgmVolume', se: 'sfxVolume', voice: 'voiceVolume',
};

export interface AppServices {
    content: GameContent;
    engine: Dramaturge;
    saveManager: SaveManager;
    sceneManager: SceneManager;
    /** Escenas que cambiaron de nombre. */
    moved: MovedScenes;
    puzzleSystem: PuzzleSystem;
    audio: AudioManager;
    /** Portadas de la novela, en orden. */
    titles: TitleVersion[];
    /** Ilustraciones que se pueden conseguir. */
    cgs: CgData[];
    /** Momentos del tapiz, en orden. */
    moments: StoryMoment[];
}

/** Atajos del taller; solo en desarrollo. */
export interface StartOptions {
    /** Empieza por esta escena en vez de por la portada. */
    scene?: string | null;
    /** Enseña esta portada, sin música, se cumpla o no su condición. */
    title?: string | null;
    /** Enseña el tapiz con todo tejido y este momento a la vista. Vacío: desde arriba. */
    story?: string | null;
}

export class App {
    readonly #novel: Novel;
    readonly #screens: ScreenManager;
    readonly #modal: Modal;
    readonly #toast: Toast;
    readonly #loading: Loading;
    readonly #read = new ReadProgress();
    readonly #flags = new FlagHistory();

    /** Pantallas de acertijo y resolución; se inyecta en PuzzleSystem. */
    readonly puzzles: PuzzleFlow;

    readonly #title: TitleScreen;
    readonly #game: GameScreen;
    readonly #pause: PauseScreen;
    readonly #slots: SlotsScreen;
    readonly #settings: SettingsScreen;
    readonly #backlog: BacklogScreen;
    readonly #gallery: GalleryScreen;
    readonly #cast: CastScreen;
    readonly #story: StoryScreen;

    #services!: AppServices;
    #busy = false;
    #lastInput = 0;
    /** El jugador tocó el volumen en esta sesión: manda sobre el de la partida cargada. */
    #volumeChanged = false;
    /** Portada fijada por el taller. */
    #titlePreview: string | null = null;

    /** Monta las pantallas. Renderer se crea después: busca su DOM aquí. */
    constructor(host: HTMLElement, novel: Novel, shared: { modal: Modal; toast: Toast; loading: Loading }) {
        this.#novel   = novel;
        this.#modal   = shared.modal;
        this.#toast   = shared.toast;
        this.#loading = shared.loading;
        this.#screens = new ScreenManager(host);
        const onBack = () => this.#back();

        this.#title = new TitleScreen(novel, `v${__APP_VERSION__}`, {
            onContinue: () => this.#continueLatest(),
            onNewGame:  () => this.#newGame(),
            onLoad:     () => this.#openSlots('load'),
            onStory:    () => this.#openStory(),
            onGallery:  () => this.#openGallery(),
            onSettings: () => this.#openSettings(),
        });
        this.#game = new GameScreen({
            onAdvance: () => this.#advance(),
            onBacklog: () => this.#openBacklog(),
            onAuto:    () => this.#toggleAuto(),
            onSkip:    () => this.#toggleSkip(),
            onSave:    () => this.#openSlots('save'),
            onPause:   () => this.#openPause(),
        });
        this.#pause = new PauseScreen({
            onResume:   onBack,
            onSave:     () => this.#openSlots('save'),
            onLoad:     () => this.#openSlots('load'),
            onCast:     () => this.#openCast(),
            onStory:    () => this.#openStory(),
            onBacklog:  () => this.#openBacklog(),
            onSettings: () => this.#openSettings(),
            onExit:     () => this.#exitToTitle(),
        });
        this.#slots = new SlotsScreen({
            onSave:   (id) => this.#saveTo(id),
            onLoad:   (id) => this.#confirmLoad(id),
            onDelete: (id) => this.#deleteSlot(id),
            onBack,
        });
        this.#settings = new SettingsScreen({
            onVolume: (channel, volume) => this.#setVolume(channel, volume),
            onTextSpeed: (speed) => {
                saveTextSpeed(speed);
                this.#services.engine.renderer.setTextSpeed(speed);
            },
            onBack,
        });
        this.#backlog = new BacklogScreen({ onBack });
        this.#gallery = new GalleryScreen({ onBack });
        this.#cast = new CastScreen({ onBack });
        this.#story = new StoryScreen({ onBack });

        this.#screens.register(this.#title, this.#game, this.#pause, this.#slots,
            this.#settings, this.#backlog, this.#gallery, this.#cast, this.#story);
        this.puzzles = new PuzzleFlow(this.#screens, {
            onPause: () => this.#openPause(),
            confirmGiveUp: () => this.#modal.ask({
                title: '¿Dejar el acertijo?',
                message: 'Contará como no resuelto y la historia seguirá por ese camino.',
                confirmLabel: 'Dejarlo',
                cancelLabel: 'Seguir pensando',
            }),
        });
        host.append(this.#loading.root, this.#toast.root);
        document.body.append(this.#modal.root);
    }

    async start(services: AppServices, { scene = null, title = null, story = null }: StartOptions = {}): Promise<void> {
        this.#services = services;
        this.#titlePreview = title;
        this.#read.follow(services.moved);
        this.#title.setHasStory(services.moments.length > 0);
        this.#pause.setHasStory(services.moments.length > 0);
        services.engine.renderer.setTextSpeed(loadTextSpeed());
        services.engine.onLineRead = (file, count) => {
            this.#read.set(file, count);
            this.#flags.record(services.engine.state.flags);
        };
        services.engine.onScriptEnd = () => {
            const { ending } = services.engine.state;
            void this.#exitToTitle({
                title: ending ? `Fin: ${ending}` : 'Fin de la historia, por ahora',
                message: ending ? 'Has llegado a un final. Gracias por jugar.' : 'Has llegado al final de lo que hay escrito. Gracias por jugar.',
                confirmLabel: 'Volver al inicio',
                cancelLabel: 'Quedarme aquí',
            });
        };
        document.addEventListener('keydown', (event) => this.#onKey(event));
        setInterval(() => this.#updateSceneLabel(), 1000);
        await this.#showTitle();
        if (story !== null) this.#openStory(story);
        if (scene) await this.#newGame(scene);
    }

    /** Una elección del guion; se inyecta en el motor. */
    choose(question: ChoiceQuestion): Promise<number> {
        return this.#game.choices.ask(question);
    }

    // ── Entrada del jugador ────────────────────────────────────────────────

    #advance(): void {
        if (this.#screens.current !== 'game' || this.#busy || this.#modal.isOpen || this.#game.choices.active) return;
        const now = Date.now();
        if (now - this.#lastInput < INPUT_COOLDOWN_MS) return;
        this.#lastInput = now;
        void this.#services.engine.next();
    }

    #onKey(event: KeyboardEvent): void {
        if (this.#modal.isOpen || this.#busy) return;
        const target = event.target as HTMLElement;
        const typing = target.matches?.('input, textarea');
        const { current } = this.#screens;

        if (current === 'game' && this.#game.choices.onKey(event)) return;
        if (event.key === 'Escape') {
            if (current === 'gallery' && this.#gallery.closeViewer()) return;
            if (current === 'story' && this.#story.closeViewer()) return;
            if (current === 'game' || current === 'puzzle' || current === 'verdict') this.#openPause();
            else this.#back();
        } else if ((current === 'gallery' || current === 'story') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            (current === 'gallery' ? this.#gallery : this.#story).step(event.key === 'ArrowLeft' ? -1 : 1);
        } else if (event.key.toLowerCase() === 'l' && !typing) {
            if (current === 'backlog') this.#back();
            else if (current === 'game') this.#openBacklog();
        } else if ((event.code === 'Space' || event.code === 'Enter') && current === 'game'
            && !typing && !target.closest?.('button, a')) {
            event.preventDefault();
            this.#advance();
        }
    }

    // ── Navegación ─────────────────────────────────────────────────────────

    #back(): void {
        if (!this.#screens.back()) return;
        if (this.#screens.current === 'game') this.#services.audio.pauseUnduck();
    }

    #enterGame(): void {
        this.#game.setReadingMode(null);
        this.#updateSceneLabel();
        this.#screens.replace('game');
        this.#services.audio.pauseUnduck();
    }

    async #showTitle(): Promise<void> {
        await this.#dressTitle();
        this.#screens.replace('title');
        this.#title.setHasSaves(Object.values(await this.#loadSlots()).some(Boolean));
    }

    /** Lo vivido entre todas las partidas. */
    readonly #lived: TitleProgress = {
        reached: (scene) => this.#read.get(`${scene}.dan`) > 0,
        had: (flag, value) => this.#flags.had(flag, value),
    };

    /** La portada cambia con la historia: se elige cada vez que se vuelve a ella. */
    async #dressTitle(): Promise<void> {
        const { titles, content, audio } = this.#services;
        const preview = this.#titlePreview;
        const version = preview !== null
            ? titles.find(({ id }) => id === preview) ?? null
            : pickTitle(titles, this.#lived);

        let sprite: string | null = null;
        if (version?.sprite) {
            const data = await content.characters.get(version.sprite.character);
            try {
                if (data) sprite = new Character(data).getSprite(version.sprite.pose);
            } catch (error) {
                console.warn('[Portada]', error);
            }
        }
        this.#title.setVersion(version, sprite);
        if (version?.music && preview === null) void audio.playBGM(version.music);
    }

    #openPause(): void {
        this.#stopReading();
        this.#services.audio.pauseDuck();
        const { state, sessionElapsedMs } = this.#services.engine;
        this.#pause.update([state.act, sceneLabel(state.currentFile)].filter(Boolean).join(' · '), playTimeLabel(state.playTime + sessionElapsedMs / 1000));
        this.#screens.open('pause');
    }

    async #openSlots(mode: SlotsMode): Promise<void> {
        this.#stopReading();
        this.#slots.render(mode, await this.#loadSlots());
        this.#screens.open('slots');
    }

    #openSettings(): void {
        this.#settings.render(this.#services.engine.state.audioSettings, loadTextSpeed());
        this.#screens.open('settings');
    }

    #openBacklog(): void {
        this.#stopReading();
        this.#backlog.render(this.#services.engine.backlog);
        this.#screens.open('backlog');
        this.#backlog.scrollToEnd();
    }

    async #openCast(): Promise<void> {
        const { content, engine } = this.#services;
        const known = await Promise.all(engine.state.met.map((id) => content.characters.get(id)));
        this.#cast.render(known.filter((character) => character !== undefined), engine.state.revealed);
        this.#screens.open('cast');
    }

    async #openGallery(): Promise<void> {
        const { cgs, saveManager } = this.#services;
        this.#gallery.render(galleryItems(cgs, await saveManager.listUnlockedCGs()));
        this.#screens.open('gallery');
    }

    /** `preview`: desde el taller, con todo tejido y ese momento a la vista. */
    #openStory(preview?: string): void {
        const { moments } = this.#services;
        if (preview !== undefined) {
            this.#story.render(tapestry(moments, { reached: () => true, had: () => true }, new Set(moments.map(({ id }) => id))), preview);
        } else {
            const seen = loadSeen();
            const pieces = tapestry(moments, this.#lived, seen);
            this.#story.render(pieces);
            saveSeen(new Set([...seen, ...pieces.filter(({ fresh }) => fresh).map(({ id }) => id)]));
        }
        this.#screens.open('story');
    }

    #updateSceneLabel(): void {
        this.#game.setScene(sceneLabel(this.#services.engine.state.currentFile));
    }

    // ── Partida ────────────────────────────────────────────────────────────

    /** Evita que dos acciones largas se solapen y nunca deja la interfaz bloqueada. */
    async #exclusive(message: string, action: () => Promise<void>): Promise<void> {
        if (this.#busy) return;
        this.#busy = true;
        this.#loading.show(message);
        try {
            await action();
        } catch (error) {
            console.error('[App]', error);
            this.#toast.show('Algo salió mal. Inténtalo de nuevo.');
            await this.#showTitle();
        } finally {
            this.#loading.hide();
            this.#busy = false;
        }
    }

    async #newGame(scene = this.#novel.startScene): Promise<void> {
        const { engine, audio, saveManager } = this.#services;
        if (await saveManager.load('autosave') && !await this.#modal.ask({
            title: '¿Empezar de nuevo?',
            message: 'La partida nueva reemplazará tu autoguardado. Las ranuras no cambian.',
            confirmLabel: 'Empezar',
        })) return;

        await this.#exclusive('Preparando la historia…', async () => {
            audio.unlock();
            this.#clearGame();
            audio.stopBGM(400);
            await this.#loadScene(scene);
            this.#enterGame();
            void engine.next();
        });
    }

    async #continueLatest(): Promise<void> {
        const saves = Object.entries(await this.#loadSlots())
            .filter(([, save]) => save)
            .sort(([, a], [, b]) => (b!.savedAt ?? 0) - (a!.savedAt ?? 0));
        if (saves[0]) await this.#loadFrom(saves[0][0] as SaveSlotId);
    }

    async #confirmLoad(slotId: SaveSlotId): Promise<void> {
        if (this.#screens.base === 'game' && !await this.#modal.ask({
            title: '¿Cargar esta partida?',
            message: 'Dejarás la partida actual. Lo que no hayas guardado se perderá.',
            confirmLabel: 'Cargar',
        })) return;
        await this.#loadFrom(slotId);
    }

    async #loadFrom(slotId: SaveSlotId): Promise<void> {
        await this.#exclusive('Abriendo tu partida…', async () => {
            const { engine, audio } = this.#services;
            // Siempre de la DB: el motor modifica el objeto que recibe.
            const saved = await this.#open(slotId);
            if (!saved) throw new Error(`Ranura "${slotId}" vacía`);
            if (this.#volumeChanged) saved.audioSettings = { ...engine.state.audioSettings };

            audio.unlock();
            this.#clearGame();
            if (!saved.visualState?.bgm) audio.stopBGM(200);
            const file = saved.currentFile;
            await this.#loadScene(file.replace(/\.dan$/, ''));
            if (!await engine.resumeFromState(saved)) this.#toast.show('Esta escena ha cambiado: sigues por el punto más cercano.');
            engine.highWaterMark = Math.max(engine.highWaterMark, this.#read.get(file));
            this.#enterGame();
            void engine.next();
        });
    }

    /** Una partida, con el nombre que su escena tiene ahora. */
    async #open(slotId: SaveSlotId): Promise<GameState | null> {
        const { saveManager, moved } = this.#services;
        const saved = await saveManager.load(slotId);
        if (saved) saved.currentFile = currentFile(moved, saved.currentFile);
        return saved;
    }

    async #loadScene(target: string): Promise<void> {
        const { engine, sceneManager } = this.#services;
        if (!await sceneManager.loadOnly(target)) throw new Error(`No se pudo cargar la escena "${target}"`);
        engine.highWaterMark = this.#read.get(`${target}.dan`);
    }

    /** Descarta la partida en curso, incluidos un puzzle o una elección a medias. */
    #clearGame(): void {
        this.#services.puzzleSystem.cancel();
        this.#game.choices.cancel();
        this.#services.engine.reset();
    }

    async #exitToTitle(question: ModalOptions = {
        title: '¿Volver al inicio?',
        message: 'Tu avance queda en el autoguardado. Podrás seguir con «Continuar».',
        confirmLabel: 'Volver al inicio',
    }): Promise<void> {
        const { engine, audio } = this.#services;
        // Una marca puesta tras la última frase aún no se había apuntado.
        this.#flags.record(engine.state.flags);
        if (this.#modal.isOpen || !await this.#modal.ask(question)) return;
        await this.#exclusive('Guardando…', async () => {
            this.#stopReading();
            await engine.saveToSlot('autosave');
            audio.stopBGM(250);
            this.#clearGame();
            await this.#showTitle();
        });
    }

    // ── Ranuras ────────────────────────────────────────────────────────────

    async #loadSlots(): Promise<SlotStates> {
        return Object.fromEntries(await Promise.all(
            SLOT_CONFIG.IDS.map(async (id) => [id, await this.#open(id)] as const)));
    }

    async #saveTo(slotId: SaveSlotId): Promise<void> {
        const { engine, saveManager } = this.#services;
        const name = SLOT_CONFIG.DISPLAY_NAMES[slotId];
        if (await saveManager.load(slotId) && !await this.#modal.ask({
            title: `¿Reemplazar ${name}?`,
            message: 'La partida que había en esta ranura se perderá.',
            confirmLabel: 'Reemplazar',
        })) return;
        try {
            await engine.saveToSlot(slotId);
            this.#back();
            this.#toast.show(`Partida guardada en ${name}`);
        } catch (error) {
            console.error('[App]', error);
            this.#toast.show('No se pudo guardar. Inténtalo de nuevo.');
        }
    }

    async #deleteSlot(slotId: SaveSlotId): Promise<void> {
        const name = SLOT_CONFIG.DISPLAY_NAMES[slotId];
        if (!await this.#modal.ask({
            title: `¿Eliminar ${name}?`,
            message: 'Esta partida se borrará y no podrás recuperarla.',
            confirmLabel: 'Eliminar',
        })) return;
        await this.#services.saveManager.deleteSlot(slotId);
        const saves = await this.#loadSlots();
        this.#slots.render(this.#slots.mode, saves);
        this.#title.setHasSaves(Object.values(saves).some(Boolean));
        this.#toast.show(`${name} eliminada`);
    }

    // ── Lectura y sonido ───────────────────────────────────────────────────

    /** Fuera de la pantalla de juego la historia no avanza sola. */
    #stopReading(): void {
        if (this.#screens.current !== 'game' && this.#screens.current !== 'pause') return;
        this.#services.engine.stopAllReadingModes();
        this.#game.setReadingMode(null);
    }

    #toggleAuto(): void {
        const { engine } = this.#services;
        const active = engine.toggleAutoMode();
        this.#game.setReadingMode(active ? 'auto' : null);
        // Si la línea ya terminó nada dispararía el avance: se arranca aquí.
        if (active && !engine.isBlocked) void engine.next();
    }

    #toggleSkip(): void {
        const { engine } = this.#services;
        if (!engine.skipMode && engine.currentIndex >= engine.highWaterMark) {
            this.#toast.show('Desde aquí todo es nuevo: no hay texto leído que saltar');
            return;
        }
        const active = engine.triggerSkipMode(() => this.#game.setReadingMode(null));
        this.#game.setReadingMode(active ? 'skip' : null);
        // Completa la línea que se está escribiendo para que el salto empiece ya.
        if (active && engine.isBlocked) void engine.next();
    }

    #setVolume(channel: AudioChannel, volume: number): void {
        this.#volumeChanged = true;
        this.#services.audio.setVolume(channel, volume);
        this.#services.engine.state.audioSettings[VOLUME_KEY[channel]] = volume;
    }
}
