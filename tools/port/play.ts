import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isObject, stable, type Json } from './project';

/** One entry of a play: a move of the player, or one tick of a real-time game. */
export type Move = ['input', Json] | ['step'];
export type Event = { type: string; [key: string]: Json };

export interface Rules {
    readonly status: 'playing' | 'won' | 'lost';
    actions(): Json[];
    input(action: Json): Event[];
    step?(): Event[];
    snapshot(): Json;
}

export interface GameModule {
    PORT: { version: number; mode: 'turn' | 'realtime'; stepMs: number; paid?: string[] };
    createGame(level: Json, seed: number): Rules;
}

export const LEVEL_SEED = 1;
/** A real-time play without an end stops here. */
const LONGEST_MS = 5 * 60_000;
const LONGEST_TURNS = 500;
const HOLD_MS = 250;

export const loadGame = async (root: string): Promise<GameModule> => import(pathToFileURL(resolve(root, 'src/core/game.ts')).href);

/** Chance of the tools, apart from the game's own. */
export function dice(seed: number): (count: number) => number {
    let state = seed >>> 0;
    return (count) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor((state / 0x100000000) * count);
    };
}

export const make = (game: GameModule, level: Json, seed: number): Rules => game.createGame(structuredClone(level), seed);
export const apply = (rules: Rules, move: Move): Event[] => (move[0] === 'step' ? rules.step!() : rules.input(structuredClone(move[1])));

export function replay(game: GameModule, level: Json, seed: number, moves: Move[]): Rules {
    const rules = make(game, level, seed);
    for (const move of moves) apply(rules, move);
    return rules;
}

const longest = (game: GameModule) => (game.PORT.mode === 'turn' ? LONGEST_TURNS : Math.ceil(LONGEST_MS / game.PORT.stepMs));

/** Plays on by chance to the end of the level; `before` is called ahead of each move. haste: how likely a tick of a real-time game gets a move. */
export function wander(game: GameModule, rules: Rules, roll: (count: number) => number, before?: (move: Move) => void): Move[] {
    const played: Move[] = [];
    const patience = [3, 10, 40][roll(3)];
    for (let i = 0; i < longest(game) && rules.status === 'playing'; i++) {
        const actions = rules.actions();
        const acts = actions.length > 0 && (game.PORT.mode === 'turn' || roll(patience) === 0);
        if (!acts && game.PORT.mode === 'turn') break;
        const move: Move = acts ? ['input', actions[roll(actions.length)]] : ['step'];
        before?.(move);
        apply(rules, move);
        played.push(move);
    }
    return played;
}

/** src/levels/wins/<id>.json: a win somebody played, for a level the search is too weak for. */
function recordedWin(root: string, id: string): Move[] | null {
    const file = join(root, 'src/levels/wins', `${id}.json`);
    return existsSync(file) ? asMoves(JSON.parse(readFileSync(file, 'utf8')).play) : null;
}

const asMoves = (play: Json[]): Move[] => play.map((one) => (Array.isArray(one) ? (one as Move) : (['input', one] as Move)));

/** src/core/solve.ts, when a game brings its own: solve(level, seed) gives the moves of a win. */
async function ownSolver(root: string): Promise<((level: Json, seed: number) => Json[] | null) | null> {
    const file = join(root, 'src/core/solve.ts');
    return existsSync(file) ? (await import(pathToFileURL(resolve(file)).href)).solve : null;
}

export interface Win { moves: Move[]; how: 'recorded' | 'own solver' | 'search' }

/** A play that wins the level with LEVEL_SEED, checked by playing it. null: none found within the time. */
export async function findWin(root: string, game: GameModule, id: string, level: Json, seconds: number): Promise<Win | null> {
    const wins = (moves: Move[] | null | undefined) => !!moves && replay(game, level, LEVEL_SEED, moves).status === 'won';
    const recorded = recordedWin(root, id);
    if (wins(recorded)) return { moves: recorded!, how: 'recorded' };
    const solve = await ownSolver(root);
    const own = solve?.(structuredClone(level), LEVEL_SEED);
    if (own && wins(asMoves(own))) return { moves: asMoves(own), how: 'own solver' };
    const found = search(game, level, seconds);
    return found && { moves: found, how: 'search' };
}

/** Playing by chance finds the easy wins fast, trying everything in order finds the rare ones; they take turns until one wins. */
function search(game: GameModule, level: Json, seconds: number): Move[] | null {
    const end = performance.now() + seconds * 1000;
    const roll = dice(7);
    const spread = everything(game, level);
    let slice = 100;
    let best: Move[] | null = null;
    while (performance.now() < end) {
        const until = Math.min(end, performance.now() + slice);
        for (let tries = 0; performance.now() < until && (!best || tries < 50); tries++) {
            const start = spread.somewhere(roll);
            const rules = replay(game, level, LEVEL_SEED, start);
            const moves = [...start, ...wander(game, rules, roll)];
            if (rules.status === 'won' && (!best || moves.length < best.length)) best = moves;
        }
        if (best) return best;
        const won = spread.goOn(Math.min(end, performance.now() + slice));
        if (won) return won;
        slice *= 2;
    }
    return null;
}

/** Every position, nearest first. The contract has no copy of a game, so a position is reached by playing its moves again. */
function everything(game: GameModule, level: Json) {
    const waiting: Move[][] = [[]];
    const seen = new Set([stable(make(game, level, LEVEL_SEED).snapshot())]);
    const hold = game.PORT.mode === 'realtime' ? Math.max(1, Math.round(HOLD_MS / game.PORT.stepMs)) : 0;
    let at = 0;
    return {
        somewhere: (roll: (count: number) => number): Move[] => (at < waiting.length && roll(2) ? waiting[at + roll(waiting.length - at)] : []),
        goOn(until: number): Move[] | null {
            for (; at < waiting.length && performance.now() < until; at++) {
                const path = waiting[at];
                const next: Move[][] = replay(game, level, LEVEL_SEED, path).actions().map((action) => [['input', action]]);
                if (hold) next.push(Array.from({ length: hold }, (): Move => ['step']));
                for (const more of next) {
                    const rules = replay(game, level, LEVEL_SEED, path);
                    const done: Move[] = [];
                    for (const move of more) {
                        if (rules.status !== 'playing') break;
                        apply(rules, move);
                        done.push(move);
                    }
                    if (rules.status === 'won') return [...path, ...done];
                    const key = stable(rules.snapshot());
                    if (rules.status === 'playing' && !seen.has(key)) {
                        seen.add(key);
                        waiting.push([...path, ...done]);
                    }
                }
            }
            return null;
        }
    };
}

/** Moves the game does not offer now: ones it offered elsewhere, and ones that make no sense. */
export function refusable(offered: Json[], elsewhere: Json[]): Json[] {
    const now = new Set(offered.map(stable));
    const odd = (action: Json, change: (value: Json) => Json): Json => (isObject(action)
        ? Object.fromEntries(Object.entries(action).map(([key, value]) => [key, key === 'type' ? value : change(value)])) : action);
    const some = elsewhere.slice(0, 1).concat(offered.slice(0, 1));
    const all = [...elsewhere, ...some.flatMap((action) => [
        odd(action, (value) => (typeof value === 'number' ? value + 1000 : value)),
        odd(action, (value) => (typeof value === 'number' ? -1 - value : value)),
        isObject(action) ? { ...action, type: 'no such move' } : 'no such move'
    ])];
    return all.filter((action) => !now.has(stable(action)));
}
