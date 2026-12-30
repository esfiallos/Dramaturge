// src/core/lang/content.ts — ¿existe lo que nombra el guion? (DRM-031)

import { closest } from '../parser/Diagnostics.ts';
import type { Diagnostic, Statement } from '../parser/Parser.ts';
import { storyCommands } from '../storyCommands.ts';
import { SLOT_X } from '../stagePosition.ts';
import { needsOnStage, stageBefore } from './stage.ts';

/** Lo que hay en el proyecto y el guion puede nombrar. */
export interface ProjectContent {
    actors: { id: string; name: string; poses: string[]; facts?: { id: string; label: string }[] }[];
    /** Lugares que se pueden presentar. */
    places?: { id: string; name: string }[];
    /** Objetos que se pueden llevar. */
    items?: { id: string; name: string }[];
    /** `required`: de historia, hay que resolverlo para seguir. */
    puzzles: { id: string; title: string; required?: boolean }[];
    /** Ilustraciones de la galería. */
    cgs?: { id: string; title: string }[];
    endings?: { id: string; name: string }[];
    /** Rutas sin extensión: `cap01/scene_01`. */
    scenes: string[];
    backgrounds: string[];
    music: string[];
    sounds: string[];
    /** Vídeos de `public/assets/video/`, sin extensión. */
    videos?: string[];
    /** Personajes que pueden seguir en pantalla desde la escena anterior. */
    carried?: string[];
}

const AUDIO_EXTENSION = /\.\w+$/;

/** Avisa de lo que no existe en el proyecto y de quien actúa sin estar en escena. */
export function checkContent(source: string, statements: Statement[], content: ProjectContent): Diagnostic[] {
    const problems: Diagnostic[] = [];
    const stage = stageBefore(statements, content.carried);

    for (const [index, statement] of statements.entries()) {
        const { instruction, from, fields, line } = statement;
        const lineStart = source.lastIndexOf('\n', from - 1) + 1;

        const check = (field: string, value: string | undefined, known: string[], what: string) => {
            if (value === undefined || known.includes(value)) return;
            const span = fields[field];
            const suggestion = closest(value, known);
            problems.push({
                line: line + 1,
                column: span ? span.from - lineStart + 1 : 1,
                ...(span && { endColumn: span.to - lineStart + 1 }),
                severity: 'warning',
                message: `${what} \`${value}\` no existe en el proyecto.`,
                suggestion: suggestion ? `¿Quisiste decir \`${suggestion}\`?`
                    : known.length ? `Disponibles: ${known.slice(0, 6).map((id) => `\`${id}\``).join(', ')}${known.length > 6 ? '…' : ''}`
                        : 'Todavía no hay ninguno.',
            });
        };
        const actorIds = content.actors.map(({ id }) => id);
        const checkActor = (field: string, id: string, pose?: string, poseField = 'pose') => {
            check(field, id, actorIds, 'El personaje');
            const actor = content.actors.find((candidate) => candidate.id === id);
            if (actor && pose) check(poseField, pose, actor.poses, `${actor.name} no tiene esa pose:`);
        };

        const checkItem = (id: string) => check('item', id, (content.items ?? []).map((item) => item.id), 'En «Objetos», el objeto');

        switch (instruction.type) {
            case 'DIALOGUE':
            case 'SPRITE_SHOW':
                checkActor('actor', instruction.actor, instruction.pose);
                break;
            case 'DUEL':
                for (const side of ['left', 'right'] as const) checkActor(side, instruction[side], instruction[`${side}Pose`], `${side}Pose`);
                break;
            case 'POSES':
                for (const field of ['ok', 'fail'] as const) checkActor('actor', instruction.actor, instruction[field], field);
                break;
            case 'ROUND':
                if (instruction.actor) checkActor('actor', instruction.actor, instruction.pose);
                break;
            case 'SPRITE_HIDE':
            case 'SPRITE_MOVE':
                checkActor('actor', instruction.actor);
                break;
            case 'PAWN_LOAD':
                for (const id of instruction.names) check('names', id, actorIds, 'El personaje');
                break;
            case 'CAMERA_ZOOM':
                if (instruction.target && !(instruction.target in SLOT_X) && Number.isNaN(Number(instruction.target))) {
                    check('target', instruction.target, actorIds, 'El personaje');
                }
                break;
            case 'CARD':
                checkActor('actor', instruction.actor);
                break;
            case 'CARD_PLACE':
                check('place', instruction.place, (content.places ?? []).map(({ id }) => id), 'El lugar');
                break;
            case 'REVEAL': {
                checkActor('actor', instruction.actor);
                const actor = content.actors.find(({ id }) => id === instruction.actor);
                if (actor) check('fact', instruction.fact, (actor.facts ?? []).map(({ id }) => id), `En la ficha de ${actor.name}, el dato`);
                break;
            }
            case 'INVENTORY_ADD':
            case 'INVENTORY_REMOVE':
            case 'IF_INVENTORY':
                checkItem(instruction.item);
                break;
            case 'OPTION':
                if (instruction.condition?.type === 'IF_INVENTORY') checkItem(instruction.condition.item);
                break;
            case 'BG_CHANGE':
                check('target', instruction.target, content.backgrounds, 'El fondo');
                break;
            case 'AUDIO':
                check('param', instruction.param.replace(AUDIO_EXTENSION, ''),
                    instruction.audioType === 'bgm' ? content.music : content.sounds,
                    instruction.audioType === 'bgm' ? 'La música' : 'El sonido');
                break;
            case 'AUDIO_STOP':
                if (instruction.param) check('param', instruction.param.replace(AUDIO_EXTENSION, ''), content.sounds, 'El sonido');
                break;
            case 'CUSTOM':
                check('name', instruction.name, storyCommands().map(({ name }) => name), 'El comando propio');
                break;
            case 'VIDEO':
                check('video', instruction.video, content.videos ?? [], 'El vídeo');
                break;
            case 'CG_SHOW':
            case 'UNLOCK':
                check('cgId', instruction.cgId, (content.cgs ?? []).map(({ id }) => id), 'En la galería, la ilustración');
                break;
            case 'PUZZLE':
                check('puzzleId', instruction.puzzleId, content.puzzles.map(({ id }) => id), 'El acertijo');
                break;
            case 'ENDING':
                check('id', instruction.id, (content.endings ?? []).map(({ id }) => id), 'En «Finales», el final');
                break;
            case 'GOTO':
                check('target', instruction.target, content.scenes, 'La escena');
                break;
        }

        const needed = needsOnStage(statement, actorIds);
        const absent = needed !== null && !stage[index].has(needed) && content.actors.find(({ id }) => id === needed);
        if (absent) {
            const what = {
                SPRITE_HIDE: `${absent.name} no puede salir: no está en escena.`,
                SPRITE_MOVE: `${absent.name} no puede moverse: no está en escena.`,
            }[instruction.type as string] ?? `La cámara enfoca a ${absent.name}, que no está en escena: mirará al centro.`;
            problems.push({
                line: line + 1, column: from - lineStart + 1, severity: 'warning', message: what,
                suggestion: 'Tiene que entrar antes.', absent: absent.id,
            });
        }
    }
    return problems;
}
