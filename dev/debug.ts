// dev/debug.ts — muestra en vivo lo que hace la vista previa (BroadcastChannel 'dan-debug').

import { type Condition, type Instruction, KParser } from '../src/core/parser/Parser.ts';
import type { FlagValue } from '../src/core/State.ts';
import { escapeHtml } from './shared/shell.ts';

const MAX_LOG_ENTRIES = 300;
const byId = (id: string) => document.getElementById(id)!;

/** Lo que cuenta la vista previa en cada paso. */
interface Step {
    index: number; total: number; isBlocked: boolean; score: number; coins: number;
    flags: Record<string, FlagValue>; inventory: string[]; instruction: Instruction | null;
}

const instList = byId('inst-list'), stateView = byId('state-view'), eventLog = byId('event-log');

const TYPE_LABELS: Record<Instruction['type'], string> = {
    DIALOGUE: 'Diálogo', NARRATE: 'Narración', PAWN_LOAD: 'Cargar personaje', SPRITE_SHOW: 'Mostrar', SPRITE_HIDE: 'Ocultar', SPRITE_MOVE: 'Mover',
    CAMERA_ZOOM: 'Acercar cámara', CAMERA_PAN: 'Desplazar cámara', CAMERA_ROLL: 'Inclinar cámara', CAMERA_SHAKE: 'Temblor', CAMERA_RESET: 'Restaurar cámara', PARALLEL: 'A la vez',
    BG_CHANGE: 'Fondo', BG_MOTION: 'Fondo vivo', CG_SHOW: 'Ilustración', CG_HIDE: 'Quitar ilustración', FILTER: 'Filtro', VIDEO: 'Vídeo', CUSTOM: 'Comando propio', AUDIO: 'Audio', AUDIO_STOP: 'Parar audio', COND_JUMP: 'Condición', JUMP: 'Salto', PUZZLE: 'Puzzle', CHOICE: 'Elección', DUEL: 'Duelo', GOTO: 'Ir a escena', ACT: 'Acto', ENDING: 'Final',
    SET_FLAG: 'Flag', ADD_VALUE: 'Sumar', INPUT: 'Pregunta', INVENTORY_ADD: 'Añadir objeto', INVENTORY_REMOVE: 'Quitar objeto', COINS: 'Dar monedas', WAIT: 'Pausa', UNLOCK: 'Desbloquear ilustración',
    FX_SHAKE: 'Temblor', FX_FLASH: 'Destello', FX_VIGNETTE: 'Viñeta', FX_SPLAT: 'Mancha', MOOD: 'Emoción', WEATHER: 'Clima', TEXT_MODE: 'Modo de texto', NVL_CLEAR: 'Página en blanco', FRAME: 'Marco', CARD: 'Presentar personaje', CARD_PLACE: 'Presentar lugar', REVEAL: 'Descubrir dato', UNKNOWN: 'No reconocida',
};

const condition = (c?: Condition) => !c ? '?' : c.type === 'IF_TEST' ? c.when : c.type === 'IF_SCORE' ? `score ${c.op} ${c.value}` : c.type === 'IF_INVENTORY' ? `tiene ${c.item}` : `flag.${c.key} ${c.op} ${c.value}`;

function describe(inst: Instruction): string {
    switch (inst.type) {
        case 'DIALOGUE':         return `${inst.actor}:${inst.pose} “${inst.text}”`;
        case 'NARRATE':          return `“${inst.text}”`;
        case 'PAWN_LOAD':        return inst.names?.join(', ');
        case 'SPRITE_SHOW':      return `${inst.actor}:${inst.pose} en ${inst.slot}`;
        case 'SPRITE_HIDE':      return inst.actor;
        case 'SPRITE_MOVE':      return [inst.actor, inst.slot && `a ${inst.slot}`, inst.scale && `tamaño ${inst.scale}`, inst.flip && 'gira', inst.order].filter(Boolean).join(' ');
        case 'CAMERA_ZOOM':      return [inst.zoom, inst.target && `en ${inst.target}`].filter(Boolean).join(' ');
        case 'CAMERA_PAN':       return `${inst.x}, ${inst.y}`;
        case 'CAMERA_ROLL':      return `${inst.degrees}°`;
        case 'CAMERA_SHAKE':     return inst.time;
        case 'PARALLEL':         return inst.children.map((child) => `${typeLabel(child)} ${describe(child)}`).join(' + ');
        case 'BG_CHANGE':
        case 'GOTO':             return inst.target;
        case 'ACT':              return inst.title;
        case 'ENDING':           return inst.id ?? 'el que toque';
        case 'CHOICE':           return inst.options.map(({ text, targetIndex }) => `“${text}” → ${targetIndex}`).join(' | ');
        case 'DUEL':             return `${inst.left} contra ${inst.right}, ${inst.rounds.length} rondas`;
        case 'AUDIO_STOP':
        case 'AUDIO':            return `${inst.audioType} ${inst.param ?? ''}`;
        case 'COND_JUMP':        return `${condition(inst.condition)}; si no → ${inst.targetIndex}`;
        case 'JUMP':             return `→ ${inst.targetIndex}`;
        case 'PUZZLE':           return inst.puzzleId;
        case 'SET_FLAG':         return `${inst.key} = ${inst.value}`;
        case 'ADD_VALUE':        return `${inst.key ?? inst.counter} ${inst.op} ${inst.amount}`;
        case 'INPUT':            return `${inst.key} ← “${inst.text}”`;
        case 'INVENTORY_ADD':
        case 'INVENTORY_REMOVE': return inst.item;
        case 'COINS':            return `+${inst.amount}`;
        case 'WAIT':
        case 'FX_SHAKE':         return inst.duration;
        case 'FX_FLASH':         return `${inst.color} ${inst.duration ?? ''}`;
        case 'FRAME':            return inst.style;
        case 'MOOD':             return inst.mood;
        case 'TEXT_MODE':        return inst.mode;
        case 'WEATHER':
        case 'FX_SPLAT':         return inst.kind;
        case 'CARD':             return inst.actor;
        case 'CARD_PLACE':       return inst.place;
        case 'REVEAL':           return `${inst.actor}.${inst.fact}`;
        case 'FILTER':           return [inst.kind, inst.color, inst.layer].filter(Boolean).join(' ');
        case 'CUSTOM':           return [inst.name, inst.args].filter(Boolean).join(' ');
        case 'VIDEO':            return inst.video;
        case 'CG_SHOW':
        case 'UNLOCK':           return inst.cgId;
        default:                 return '';
    }
}

const typeLabel = (inst: Instruction) => TYPE_LABELS[inst.type] ?? inst.type;

function renderInstructions(instructions: Instruction[]): void {
    byId('inst-count').textContent = String(instructions.length);
    instList.innerHTML = instructions.map((inst, index) => `
        <div class="inst">
            <span class="inst__index">${index}</span>
            <span class="inst__type">${escapeHtml(typeLabel(inst))}</span>
            <span class="inst__data" title="${escapeHtml(describe(inst))}">${escapeHtml(describe(inst))}</span>
        </div>`).join('') || '<p class="blank">El guion está vacío.</p>';
}

function highlight(index: number): void {
    instList.querySelector('.inst--active')?.classList.remove('inst--active');
    const row = instList.children[index];
    row?.classList.add('inst--active');
    row?.scrollIntoView({ block: 'nearest' });
}

function renderState({ index, total, isBlocked, score, coins, flags, inventory }: Step): void {
    const list = (entries: [string, unknown][], empty: string) => entries.length === 0 ? `<p class="blank">${empty}</p>`
        : `<dl>${entries.map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>`;
    stateView.innerHTML = `
        <h3>Progreso</h3>${list([['Instrucción', `${index} de ${total}`], ['Espera', isBlocked ? 'ocupado' : 'clic del jugador'], ['Puntaje', score], ['Monedas', coins]], '')}
        <h3>Flags</h3>${list(Object.entries(flags), 'Aún no hay flags.')}
        <h3>Inventario</h3>${list(inventory.map((item): [string, string] => [item, '✓']), 'El inventario está vacío.')}`;
}

function log(message: string, ts: number, isError = false): void {
    eventLog.querySelector('.blank')?.remove();
    const entry = document.createElement('p');
    entry.className = `log${isError ? ' log--error' : ''}`;
    const time = document.createElement('time');
    time.textContent = new Date(ts).toLocaleTimeString('es', { hour12: false });
    entry.append(time, message);
    eventLog.append(entry);
    while (eventLog.children.length > MAX_LOG_ENTRIES) eventLog.firstChild!.remove();
    eventLog.scrollTop = eventLog.scrollHeight;
}

function clearLog() {
    eventLog.innerHTML = '<p class="blank">Los eventos aparecerán aquí al avanzar la escena.</p>';
}

byId('clear-log').addEventListener('click', clearLog);
clearLog();
stateView.innerHTML = '<p class="blank">Abre la vista previa para ver flags e inventario.</p>';
renderInstructions(new KParser().parse(localStorage.getItem('dan_script') ?? ''));

const channel = new BroadcastChannel('dan-debug');
channel.addEventListener('message', ({ data: { type, payload, ts } }) => {
    if (type === 'hello') return;
    byId('connection').textContent = 'Conectado a la vista previa';
    byId('connection').classList.add('connection--live');
    if (type === 'parsed') {
        renderInstructions(payload.instructions);
        log(`Escena cargada: ${payload.instructions.length} instrucciones`, ts);
    } else if (type === 'step') {
        highlight(payload.index - 1);
        renderState(payload);
        if (payload.instruction) log(`${payload.index - 1} · ${typeLabel(payload.instruction)} ${describe(payload.instruction)}`, ts);
    } else if (type === 'error') {
        log(payload.message, ts, true);
    }
});
channel.postMessage({ type: 'hello' });
