// src/ui/App.ts
//
// Flujo del juego: qué pantalla se abre y qué hace cada botón.
// Las pantallas no se conocen entre sí; avisan aquí con callbacks.

import { t } from '../core/i18n.ts';
import { MANUAL_SLOT_IDS, SLOT_IDS, slotName } from '../config/slots.ts';
import type { GameContent } from '../core/content.ts';
import type { Dramaturge } from '../core/Engine.ts';
import type { TextQuestion, ChoiceQuestion } from '../core/EngineHooks.ts';
import type { InterfaceData } from '../core/interface.ts';
import { FlagHistory } from '../core/FlagHistory.ts';
import { endingItems, loadReached, saveReached } from '../core/endings.ts';
import { lookUp } from '../core/items.ts';
import { galleryItems, type CgData } from '../core/gallery.ts';
import { mapEnding } from '../core/texts.ts';
import { Character } from '../core/models/Character.ts';
import { currentFile, type MovedScenes } from '../core/moved.ts';
import { openReadProgress } from '../core/ReadProgress.ts';
import type { SaveManager } from '../core/SaveManager.ts';
import type { SceneManager } from '../core/SceneManager.ts';
import type { AudioSettings, GameState, SaveSlotId } from '../core/State.ts';
import { loadSeen, saveSeen, tapestry, type StoryMoment } from '../core/story.ts';
import { conditionMet, pickTitle, type TitleCondition, type TitleProgress, type TitleVersion } from '../core/titles.ts';
import type { AudioManager } from '../modules/Audio.ts';
import type { PuzzleSystem } from '../modules/PuzzleSystem.ts';
import type { Novel } from '../novel.ts';
import type { Loading } from './components/Loading.ts';
import type { Modal, ModalOptions } from './components/Modal.ts';
import type { Toast } from './components/Toast.ts';
import { type Language, restart, saveLanguage, takeResume } from './language.ts';
import { PuzzleFlow } from './PuzzleFlow.ts';
import { playTimeLabel, sceneLabel } from './sceneLabel.ts';
import { ScreenManager } from './ScreenManager.ts';
import { BacklogScreen } from './screens/backlog/BacklogScreen.ts';
import { CastScreen } from './screens/cast/CastScreen.ts';
import { GalleryScreen } from './screens/gallery/GalleryScreen.ts';
import { GameScreen } from './screens/game/GameScreen.ts';
import { InventoryScreen } from './screens/inventory/InventoryScreen.ts';
import { PanelScreen } from './screens/panel/PanelScreen.ts';
import { PauseScreen } from './screens/pause/PauseScreen.ts';
import type { DuelQuestion } from '../modules/Duel.ts';
import { TEXT_SIZES, loadDuelTime, loadTextSize, loadTextSpeed, saveDuelTime, saveTextSize, saveTextSpeed } from './preferences.ts';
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
    /** Enseña una parte de la interfaz con todo a la vista: `pause`, `game`, `settings` o `panel:<id>`. */
    interface?: string | null;
}

export class App {
    readonly #novel: Novel;
    readonly #screens: ScreenManager;
    readonly #modal: Modal;
    readonly #toast: Toast;
    readonly #loading: Loading;
    readonly #read = openReadProgress();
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
    readonly #inventory: InventoryScreen;
    readonly #cast: CastScreen;
    readonly #story: StoryScreen;
    readonly #panel: PanelScreen;
    readonly #ui: InterfaceData;

    #services!: AppServices;
    #busy = false;
    #lastInput = 0;
    /** El jugador tocó el volumen en esta sesión: manda sobre el de la partida cargada. */
    #volumeChanged = false;
    /** Portada fijada por el taller. */
    #titlePreview: string | null = null;
    /** El taller enseña los paneles como si ya se hubiera vivido todo. */
    #revealAll = false;

    /** Monta las pantallas. Renderer se crea después: busca su DOM aquí. */
    constructor(host: HTMLElement, novel: Novel, shared: { modal: Modal; toast: Toast; loading: Loading; languages: Language[]; ui: InterfaceData }) {
        this.#novel   = novel;
        this.#ui      = shared.ui;
        this.#modal   = shared.modal;
        this.#toast   = shared.toast;
        this.#loading = shared.loading;
        this.#screens = new ScreenManager(host);
        const onBack = () => this.#back();
        const onPanel = (id: string) => this.#openPanel(id);

        this.#title = new TitleScreen(novel, `v${__APP_VERSION__}`, shared.ui, {
            onContinue: () => this.#continueLatest(),
            onNewGame:  () => this.#newGame(),
            onLoad:     () => this.#openSlots('load'),
            onStory:    () => this.#openStory(),
            onGallery:  () => this.#openGallery(),
            onSettings: () => this.#openSettings(),
            onPanel,
        });
        this.#game = new GameScreen(shared.ui, {
            onAdvance: () => this.#advance(),
            onLookBack: () => this.#lookBack(),
            onLookForward: () => { if (this.#services.engine.isLookingBack) this.#advance(); },
            onBacklog: () => this.#openBacklog(),
            onInventory: () => this.#openInventory(),
            onAuto:    () => this.#toggleAuto(),
            onSkip:    () => this.#toggleSkip(),
            onSave:    () => this.#openSlots('save'),
            onPause:   () => this.#openPause(),
            onPanel,
        });
        this.#pause = new PauseScreen(shared.ui, {
            onResume:   onBack,
            onSave:     () => this.#openSlots('save'),
            onLoad:     () => this.#openSlots('load'),
            onInventory: () => this.#openInventory(),
            onCast:     () => this.#openCast(),
            onStory:    () => this.#openStory(),
            onBacklog:  () => this.#openBacklog(),
            onSettings: () => this.#openSettings(),
            onExit:     () => this.#exitToTitle(),
            onPanel,
        });
        this.#slots = new SlotsScreen({
            onSave:   (id) => this.#saveTo(id),
            onLoad:   (id) => this.#confirmLoad(id),
            onDelete: (id) => this.#deleteSlot(id),
            onExport: (id) => this.#exportSlot(id),
            onImport: () => this.#importSave(),
            onBack,
        });
        this.#settings = new SettingsScreen({
            onVolume: (channel, volume) => this.#setVolume(channel, volume),
            onTextSpeed: (speed) => {
                saveTextSpeed(speed);
                this.#services.engine.renderer.setTextSpeed(speed);
            },
            onTextSize: (size) => {
                saveTextSize(size);
                this.#services.engine.renderer.setTextScale(TEXT_SIZES[size]);
            },
            onDuelTime: saveDuelTime,
            onLanguage: (id) => this.#changeLanguage(id),
            onBack,
        }, shared.languages);
        this.#backlog = new BacklogScreen({ onBack });
        this.#gallery = new GalleryScreen({ onBack });
        this.#inventory = new InventoryScreen({ onBack });
        this.#cast = new CastScreen({ onBack });
        this.#story = new StoryScreen({ onBack });
        this.#panel = new PanelScreen(shared.ui.panels ?? [], { onBack });

        this.#screens.register(this.#title, this.#game, this.#pause, this.#slots,
            this.#settings, this.#backlog, this.#gallery, this.#inventory, this.#cast, this.#story, this.#panel);
        this.puzzles = new PuzzleFlow(this.#screens, {
            points: shared.ui.points,
            coins: shared.ui.coins,
            onPause: () => this.#openPause(),
            confirmGiveUp: () => this.#modal.ask({
                title: t('¿Dejar el acertijo?'),
                message: t('Contará como no resuelto y la historia seguirá por ese camino.'),
                confirmLabel: t('Dejarlo'),
                cancelLabel: t('Seguir pensando'),
            }),
        });
        host.append(this.#loading.root, this.#toast.root);
        document.body.append(this.#modal.root);
    }

    async start(services: AppServices, { scene = null, title = null, story = null, interface: shown = null }: StartOptions = {}): Promise<void> {
        this.#services = services;
        this.#titlePreview = title;
        this.#revealAll = shown !== null;
        this.#read.follow(services.moved);
        services.engine.readLines = this.#read;
        this.#title.setHasStory(services.moments.length > 0);
        this.#pause.setHasStory(services.moments.length > 0);
        services.engine.renderer.setTextSpeed(loadTextSpeed());
        services.engine.renderer.setTextScale(TEXT_SIZES[loadTextSize()]);
        services.engine.onEnding = (id) => saveReached(loadReached().add(id));
        services.engine.onLineRead = () => this.#flags.record(services.engine.state.flags);
        services.engine.onScriptEnd = () => {
            const { ending } = services.engine.state;
            void this.#exitToTitle({
                title: ending ? t('Fin: {final}', { final: t(ending) }) : t('Fin de la historia, por ahora'),
                message: ending ? t('Has llegado a un final. Gracias por jugar.') : t('Has llegado al final de lo que hay escrito. Gracias por jugar.'),
                confirmLabel: t('Volver al inicio'),
                cancelLabel: t('Quedarme aquí'),
            });
        };
        services.sceneManager.onLoadError = () => {
            this.#stopReading();
            return this.#modal.ask({
                title: t('No se pudo cargar la escena'),
                message: t('Revisa tu conexión. Tu avance está guardado: puedes reintentarlo ahora o al seguir leyendo.'),
                confirmLabel: t('Reintentar'),
                cancelLabel: t('Quedarme aquí'),
            });
        };
        document.addEventListener('keydown', (event) => this.#onKey(event));
        setInterval(() => this.#updateSceneLabel(), 1000);
        await this.#showTitle();
        if (story !== null) this.#openStory(story);
        if (shown) this.#showPart(shown);
        if (scene) await this.#newGame(scene);
        else if (takeResume()) await this.#loadFrom('autosave');
    }

    /** Una elección del guion; se inyecta en el motor. */
    choose(question: ChoiceQuestion): Promise<number> {
        return this.#game.choices.ask(question);
    }

    /** Un duelo del guion: se resuelve al ganarlo. */
    fight(duel: DuelQuestion): Promise<void> {
        return this.#game.duel.play(duel);
    }

    /** Un texto que pide el guion. */
    write(question: TextQuestion): Promise<string> {
        return this.#game.choices.askText(question);
    }

    // ── Entrada del jugador ────────────────────────────────────────────────

    #advance(): void {
        if (this.#takesInput()) void this.#services.engine.next();
    }

    /** Vuelve a la línea anterior, sin mover la historia. */
    #lookBack(): void {
        if (!this.#takesInput()) return;
        const { engine } = this.#services;
        if (!engine.isLookingBack) this.#stopReading();
        engine.lookBack();
    }

    /** El juego está a la vista, sin nada encima, y ha pasado un momento desde lo último. */
    #takesInput(): boolean {
        if (this.#screens.current !== 'game' || this.#busy || this.#modal.isOpen || this.#game.choices.active || this.#game.duel.active) return false;
        const now = Date.now();
        if (now - this.#lastInput < INPUT_COOLDOWN_MS) return false;
        this.#lastInput = now;
        return true;
    }

    #onKey(event: KeyboardEvent): void {
        if (this.#modal.isOpen || this.#busy) return;
        const target = event.target as HTMLElement;
        const typing = target.matches?.('input, textarea');
        const { current } = this.#screens;

        if (current === 'game' && (this.#game.choices.onKey(event) || this.#game.duel.onKey(event))) return;
        if (event.key === 'Escape') {
            if (current === 'gallery' && this.#gallery.closeViewer()) return;
            if (current === 'story' && this.#story.closeViewer()) return;
            if (current === 'game' || current === 'puzzle' || current === 'verdict') this.#openPause();
            else this.#back();
        } else if ((current === 'gallery' || current === 'story') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            (current === 'gallery' ? this.#gallery : this.#story).step(event.key === 'ArrowLeft' ? -1 : 1);
        } else if (current === 'game' && !typing && (event.key === 'ArrowLeft' || event.key === 'PageUp')) {
            this.#lookBack();
        } else if (current === 'game' && !typing && (event.key === 'ArrowRight' || event.key === 'PageDown')) {
            if (this.#services.engine.isLookingBack) this.#advance();
        } else if (event.key.toLowerCase() === 'l' && !typing) {
            if (current === 'backlog') this.#back();
            else if (current === 'game') this.#openBacklog();
        } else if (event.key.toLowerCase() === 'i' && !typing) {
            if (current === 'inventory') this.#back();
            else if (current === 'game') void this.#openInventory();
        } else if ((event.code === 'Space' || event.code === 'Enter') && current === 'game'
            && !typing && !target.closest?.('button, a')) {
            event.preventDefault();
            this.#advance();
        }
    }

    // ── Navegación ─────────────────────────────────────────────────────────

    #back(): void {
        if (this.#screens.current === 'panel' && this.#panel.back()) return;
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
        this.#updatePanels();
        this.#screens.replace('title');
        this.#title.setHasSaves(Object.values(await this.#loadSlots()).some(Boolean));
    }

    /** Lo vivido entre todas las partidas. */
    readonly #lived: TitleProgress = {
        reached: (scene) => this.#read.hasScene(`${scene}.dan`),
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
        this.#updatePanels();
        this.#pause.update([state.act && t(state.act), sceneLabel(state.currentFile)].filter(Boolean).join(' · '), playTimeLabel(state.playTime + sessionElapsedMs / 1000));
        this.#screens.open('pause');
    }

    /** ¿Ha vivido ya el jugador lo que pide? Cuenta cualquier partida. */
    readonly #isMet = (when?: TitleCondition): boolean => this.#revealAll || conditionMet(when, this.#lived);

    #openPanel(id: string): void {
        this.#stopReading();
        this.#panel.open(id, this.#isMet);
        this.#screens.open('panel');
    }

    /** Los paneles aparecen en los menús cuando les toca. */
    #updatePanels(): void {
        const isOpen = (id: string) => this.#isMet(this.#ui.panels?.find((panel) => panel.id === id)?.when);
        for (const { menu } of [this.#title, this.#game, this.#pause]) menu.showPanels(isOpen);
    }

    /** Para el taller: una parte de la interfaz sin empezar ninguna partida. */
    #showPart(part: string): void {
        if (part === 'pause') this.#openPause();
        else if (part === 'settings') this.#openSettings();
        else if (part.startsWith('panel:')) this.#openPanel(part.slice('panel:'.length));
        else if (part === 'game') {
            this.#screens.replace('game');
            this.#game.setHasItems(true);
            this.#game.setScene('Capítulo 1');
            this.#services.engine.renderer.showLine({ speaker: 'Nombre', text: 'Así se lee un diálogo, con {rojo}rojo{/rojo}, {azul}azul{/azul} y {dorado}dorado{/dorado}.' }, false);
        }
    }

    async #openSlots(mode: SlotsMode): Promise<void> {
        this.#stopReading();
        this.#slots.render(mode, await this.#loadSlots());
        this.#screens.open('slots');
    }

    #openSettings(): void {
        this.#settings.render(this.#services.engine.state.audioSettings, loadTextSpeed(), loadTextSize(), loadDuelTime());
        this.#screens.open('settings');
    }

    #openBacklog(): void {
        this.#stopReading();
        this.#backlog.render(this.#services.engine.backlog);
        this.#screens.open('backlog');
        this.#backlog.scrollToEnd();
    }

    async #openInventory(): Promise<void> {
        this.#stopReading();
        const { content, engine } = this.#services;
        this.#inventory.render(await lookUp(engine.state.inventory, content.items));
        this.#screens.open('inventory');
    }

    async #openCast(): Promise<void> {
        const { content, engine } = this.#services;
        const known = await Promise.all(engine.state.met.map((id) => content.characters.get(id)));
        this.#cast.render(known.filter((character) => character !== undefined), engine.state.revealed);
        this.#screens.open('cast');
    }

    async #openGallery(): Promise<void> {
        const { cgs, content, saveManager } = this.#services;
        const [unlocked, endings] = await Promise.all([saveManager.listUnlockedCGs(), content.endings.all()]);
        this.#gallery.render(galleryItems(cgs, unlocked), endingItems(endings.map((ending) => mapEnding(ending, t)), loadReached()));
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
        if (this.#revealAll) return;
        this.#updatePanels();
        this.#game.setHasItems(this.#services.engine.state.inventory.length > 0);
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
            this.#toast.show(t('Algo salió mal. Inténtalo de nuevo.'));
            await this.#showTitle();
        } finally {
            this.#loading.hide();
            this.#busy = false;
        }
    }

    async #newGame(scene = this.#novel.startScene): Promise<void> {
        const { engine, audio, saveManager } = this.#services;
        if (await saveManager.load('autosave') && !await this.#modal.ask({
            title: t('¿Empezar de nuevo?'),
            message: t('La partida nueva reemplazará tu autoguardado. Las ranuras no cambian.'),
            confirmLabel: t('Empezar'),
        })) return;

        await this.#exclusive(t('Preparando la historia…'), async () => {
            audio.unlock();
            this.#clearGame();
            audio.stopAll(400);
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
            title: t('¿Cargar esta partida?'),
            message: t('Dejarás la partida actual. Lo que no hayas guardado se perderá.'),
            confirmLabel: t('Cargar'),
        })) return;
        await this.#loadFrom(slotId);
    }

    async #loadFrom(slotId: SaveSlotId): Promise<void> {
        await this.#exclusive(t('Abriendo tu partida…'), async () => {
            const { engine, audio } = this.#services;
            // Siempre de la DB: el motor modifica el objeto que recibe.
            const saved = await this.#open(slotId);
            if (!saved) throw new Error(`Ranura "${slotId}" vacía`);
            if (this.#volumeChanged) saved.audioSettings = { ...engine.state.audioSettings };

            audio.unlock();
            this.#clearGame();
            audio.pauseUnduck();
            audio.stopSE(undefined, 200);
            if (!saved.visualState?.bgm) audio.stopBGM(200);
            const file = saved.currentFile;
            await this.#loadScene(file.replace(/\.dan$/, ''));
            if (!await engine.resumeFromState(saved)) this.#toast.show(t('Esta escena ha cambiado: sigues por el punto más cercano.'));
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
        if (!await this.#services.sceneManager.loadOnly(target)) throw new Error(`No se pudo cargar la escena "${target}"`);
    }

    /** Descarta la partida en curso, incluidos un puzzle o una elección a medias. */
    #clearGame(): void {
        this.#services.puzzleSystem.cancel();
        this.#game.choices.cancel();
        this.#game.duel.cancel();
        this.#services.engine.reset();
    }

    async #exitToTitle(question: ModalOptions = {
        title: t('¿Volver al inicio?'),
        message: t('Tu avance queda en el autoguardado. Podrás seguir con «Continuar».'),
        confirmLabel: t('Volver al inicio'),
    }): Promise<void> {
        const { engine, audio } = this.#services;
        // Una marca puesta tras la última frase aún no se había apuntado.
        this.#flags.record(engine.state.flags);
        if (this.#modal.isOpen || !await this.#modal.ask(question)) return;
        await this.#exclusive(t('Guardando…'), async () => {
            this.#stopReading();
            await engine.saveToSlot('autosave');
            audio.stopAll(250);
            this.#clearGame();
            await this.#showTitle();
        });
    }

    // ── Ranuras ────────────────────────────────────────────────────────────

    async #loadSlots(): Promise<SlotStates> {
        return Object.fromEntries(await Promise.all(
            SLOT_IDS.map(async (id) => [id, await this.#open(id)] as const)));
    }

    async #saveTo(slotId: SaveSlotId): Promise<void> {
        const { engine, saveManager } = this.#services;
        const name = slotName(slotId);
        if (await saveManager.load(slotId) && !await this.#modal.ask({
            title: t('¿Reemplazar {name}?', { name }),
            message: t('La partida que había en esta ranura se perderá.'),
            confirmLabel: t('Reemplazar'),
        })) return;
        try {
            await engine.saveToSlot(slotId);
            this.#back();
            this.#toast.show(t('Partida guardada en {name}', { name }));
        } catch (error) {
            console.error('[App]', error);
            this.#toast.show(t('No se pudo guardar. Inténtalo de nuevo.'));
        }
    }

    async #deleteSlot(slotId: SaveSlotId): Promise<void> {
        const name = slotName(slotId);
        if (!await this.#modal.ask({
            title: t('¿Eliminar {name}?', { name }),
            message: t('Esta partida se borrará y no podrás recuperarla.'),
            confirmLabel: t('Eliminar'),
        })) return;
        await this.#services.saveManager.deleteSlot(slotId);
        await this.#refreshSlots();
        this.#toast.show(t('{name}: partida eliminada', { name }));
    }

    async #refreshSlots(): Promise<void> {
        const saves = await this.#loadSlots();
        this.#slots.render(this.#slots.mode, saves);
        this.#title.setHasSaves(Object.values(saves).some(Boolean));
    }

    async #exportSlot(slotId: SaveSlotId): Promise<void> {
        const saved = await this.#open(slotId);
        if (saved) this.#services.saveManager.exportToFile(saved, `${this.#novel.title} ${sceneLabel(saved.currentFile)}`);
    }

    /** Un archivo de partida va a la primera ranura libre: nunca pisa otra. */
    async #importSave(): Promise<void> {
        const { saveManager } = this.#services;
        try {
            const imported = await saveManager.importFromFile();
            if (!imported) return;
            const saves = await this.#loadSlots();
            const free = MANUAL_SLOT_IDS.find((id) => !saves[id]);
            if (!free) return this.#toast.show(t('No quedan ranuras libres: elimina una partida e inténtalo de nuevo.'));
            await saveManager.save(imported, free, imported.savedAt ?? undefined);
            await this.#refreshSlots();
            this.#toast.show(t('Partida importada en {name}', { name: slotName(free) }));
        } catch (error) {
            console.error('[App]', error);
            this.#toast.show(t('Ese archivo no es una partida de este juego, o es de una versión más nueva.'));
        }
    }

    // ── Lectura y sonido ───────────────────────────────────────────────────

    /** Fuera de la pantalla de juego la historia no avanza sola. */
    #stopReading(): void {
        if (this.#screens.current !== 'game' && this.#screens.current !== 'pause') return;
        this.#services.engine.stopAllReadingModes();
        this.#game.setReadingMode(null);
    }

    /** Todos los textos cambian a la vez: se guarda, se recarga y se vuelve a donde se estaba. */
    async #changeLanguage(id: string): Promise<void> {
        const playing = this.#screens.base === 'game';
        if (playing) await this.#services.engine.saveToSlot('autosave');
        saveLanguage(id);
        restart(playing);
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
        if (!engine.skipMode && !engine.canSkip) {
            this.#toast.show(t('Desde aquí todo es nuevo: no hay texto leído que saltar'));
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
