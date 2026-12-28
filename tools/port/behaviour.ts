import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVEL_SEED, apply, dice, findWin, loadGame, make, refusable, replay, wander, type Event, type GameModule, type Move, type Rules } from './play';
import { notPlain, stable, type Finding, type Json, type LevelFile } from './project';

const PLAYS = 6;
const SEEDS = [LEVEL_SEED, 2, 3];
const REFUSALS_PER_PLAY = 12;
const TWINS_PER_LEVEL = 40;

export interface Proof { id: string; moves: number; how: string }

/** Plays the rules and looks whether they keep the agreement (tools/port/README.md). One finding per rule and level. */
export async function checkBehaviour(root: string, levels: LevelFile[], seconds: number): Promise<{ findings: Finding[]; proofs: Proof[] }> {
    const findings: Finding[] = [];
    const proofs: Proof[] = [];
    const wrong = (rule: string, say: string, where?: string) => {
        if (!findings.some((one) => one.rule === rule && one.where === where)) findings.push({ kind: 'error', rule, say, where });
    };
    let game: GameModule;
    try {
        game = await loadGame(root);
    } catch (error) {
        wrong('shape', 'The rules do not start at all.', String(error));
        return { findings, proofs };
    }
    const shape = shapeProblem(game);
    if (shape) {
        wrong('shape', 'The game is not in the agreed shape.', `src/core/game.ts: ${shape}`);
        return { findings, proofs };
    }
    const seen = new Set<string>();
    const offeredTypes = new Set<string>();
    for (const { id, level } of levels) {
        const before = findings.length;
        try {
            checkLevel(game, level, dice(11), seen, offeredTypes, (rule, say, where) => wrong(rule, `Level ${id}: ${say}`, `level ${id}${where ? `: ${where}` : ''}`));
        } catch (error) {
            wrong('crash', `Level ${id}: the rules break down while playing.`, `level ${id}: ${(error as Error).stack?.split('\n').slice(0, 3).join(' ')}`);
        }
        if (findings.length > before) continue;
        const win = await findWin(root, game, id, level, seconds);
        if (win) proofs.push({ id, moves: win.moves.filter((move) => move[0] === 'input').length, how: win.how });
        else wrong('winnable', `Level ${id}: no way to win it was found.`, `level ${id}: searched ${seconds} s; a win played by hand goes into src/levels/wins/${id}.json`);
    }
    const unknown = (game.PORT.paid ?? []).filter((type) => !offeredTypes.has(type));
    if (unknown.length && !findings.length) wrong('paid', `Said to cost coins, but no such move exists in any level: ${unknown.join(', ')}.`, 'src/core/game.ts, PORT.paid');
    const never = declaredEvents(root).filter((type) => !seen.has(type));
    if (never.length && !findings.length) findings.push({ kind: 'warning', rule: 'unused', say: `Written in the rules, but it never happened in any level: ${never.join(', ')}.`, where: 'src/core/game.ts, type GameEvent' });
    return { findings, proofs };
}

function shapeProblem(game: GameModule): string | null {
    const port = game.PORT;
    if (!port || port.version !== 1 || !['turn', 'realtime'].includes(port.mode)) return "PORT must be { version: 1, mode: 'turn' or 'realtime', stepMs }";
    if (port.mode === 'realtime' && !(port.stepMs > 0)) return 'a real-time game needs PORT.stepMs above 0';
    if (port.paid !== undefined && !(Array.isArray(port.paid) && port.paid.every((type) => typeof type === 'string'))) return "PORT.paid must be a list of action types, like ['hint']";
    return typeof game.createGame === 'function' ? null : 'createGame(level, seed) is missing';
}

type Wrong = (rule: string, say: string, where?: string) => void;

function checkLevel(game: GameModule, level: Json, roll: (count: number) => number, seen: Set<string>, offeredTypes: Set<string>, wrong: Wrong): void {
    const given = stable(level);
    game.createGame(level, LEVEL_SEED);
    if (stable(level) !== given) return wrong('shared', 'playing it changes the level itself.', 'createGame must copy what it changes');

    const twins = new Twins(wrong);
    const pool = new Map<string, Json>();
    for (const seed of SEEDS) {
        const rules = make(game, level, seed);
        const missing = ['actions', 'input', 'snapshot', ...(game.PORT.mode === 'realtime' ? ['step'] : [])].find((name) => typeof (rules as any)[name] !== 'function');
        if (missing) return wrong('shape', 'the game is not in the agreed shape.', `RulesGame.${missing}() is missing`);
        const plain = notPlain(rules.snapshot(), 'snapshot') ?? notPlain(rules.actions(), 'actions');
        if (plain) return wrong('plain', 'the state of the game cannot be written down.', plain);
        if (rules.status !== 'playing') return wrong('opening', `it is ${rules.status} before the player did anything.`);
        if (rules.actions().length === 0 && game.PORT.mode === 'turn') return wrong('opening', 'the player cannot do anything at the start.');
        twins.meet(rules, () => make(game, level, seed), game);
    }

    for (let play = 0; play < PLAYS; play++) {
        const seed = SEEDS[play % SEEDS.length];
        const rules = make(game, level, seed);
        const other = make(game, level, seed + 100);
        const log: string[] = [];
        const events: string[] = [];
        let refusals = 0;
        const input = rules.input.bind(rules);
        const step = rules.step?.bind(rules);
        const note = (happened: Event[], move: Move) => {
            const plain = notPlain(happened, 'events') ?? (Array.isArray(happened) && happened.every((one) => typeof one?.type === 'string') ? null : 'an event without a type');
            if (plain) wrong('plain', 'what happens in the game cannot be written down.', plain);
            else {
                happened.forEach((one) => seen.add(one.type));
                if (move[0] === 'input' && happened.some((one) => one.type === 'refused')) wrong('refused', 'the game offers a move and then refuses it.', stable(move[1]));
            }
            events.push(stable(happened));
            log.push(stable(rules.snapshot()));
            return happened;
        };
        rules.input = (action) => note(input(action), ['input', action]);
        if (step) rules.step = () => note(step(), ['step']);

        const refuse = () => {
            const was = stable(rules.snapshot());
            const odd = refusable(rules.actions(), [...pool.values()]);
            for (let i = 0; i < 3 && odd.length; i++) {
                const action = odd[roll(odd.length)];
                const answer = input(structuredClone(action));
                if (stable(rules.snapshot()) !== was) wrong('refused', 'a move that is not allowed still changes the game.', stable(action));
                else if (!Array.isArray(answer) || answer.length !== 1 || answer[0]?.type !== 'refused') wrong('refused', 'a move that is not allowed is not answered with "refused".', stable(action));
                seen.add('refused');
            }
        };
        const moves = wander(game, rules, roll, () => {
            const offered = rules.actions();
            const was = stable(rules.snapshot());
            if (stable(rules.actions()) !== stable(offered) || stable(rules.snapshot()) !== was) wrong('repeat', 'only looking at the game already changes it.', 'actions() or snapshot() has a side effect');
            scribble(rules.snapshot());
            if (stable(rules.snapshot()) !== was) wrong('plain', 'the written-down state is still tied to the running game.', 'snapshot() must return copies');
            if (refusals++ < REFUSALS_PER_PLAY) refuse();
            for (const action of offered) offeredTypes.add(String((action as { type?: string })?.type));
            for (const action of offered) if (pool.size < 200) pool.set(stable(action), action);
            // A second game played at the same time shows what two games share.
            const others = other.actions();
            if (other.status === 'playing' && others.length) other.input(others[roll(others.length)]);
        });
        if (rules.status !== 'playing') {
            refuse();
            if (rules.actions().length) wrong('ending', 'the player can still move after the end.', 'actions() must be empty once won or lost');
        } else if (game.PORT.mode === 'turn' && rules.actions().length === 0) wrong('ending', 'the player gets stuck: no move is left, but it is neither won nor lost.', `after ${moves.length} moves`);

        const again = make(game, level, seed);
        for (let i = 0; i < moves.length; i++) {
            const same = stable(apply(again, moves[i])) === events[i] && stable(again.snapshot()) === log[i];
            if (!same) {
                wrong('repeat', 'the same moves do not lead to the same game.', `seed ${seed}, move ${i + 1}: ${stable(moves[i])}`);
                break;
            }
        }
        for (let i = 0; i < moves.length; i += Math.ceil(moves.length / 8)) twins.meet(replay(game, level, seed, moves.slice(0, i)), () => replay(game, level, seed, moves.slice(0, i)), game);
    }
}

/** Two games whose snapshots are the same must go on the same. When they do not, the rules know something the snapshot leaves out. */
class Twins {
    private readonly met = new Map<string, string>();
    private compared = 0;

    constructor(private readonly wrong: Wrong) {}

    meet(rules: Rules, make: () => Rules, game: GameModule): void {
        if (rules.status !== 'playing' || this.compared >= TWINS_PER_LEVEL) return;
        const key = stable(rules.snapshot());
        const future = this.future(rules, make, game);
        const known = this.met.get(key);
        if (known === undefined) this.met.set(key, future);
        else if (known !== future) this.wrong('snapshot', 'the written-down state leaves something out that decides what happens next.', 'snapshot() must hold everything the rules know, the state of the dice too');
        if (known !== undefined) this.compared++;
    }

    /** What the first few moves do from here, each on a game of its own. */
    private future(rules: Rules, make: () => Rules, game: GameModule): string {
        const moves: Move[] = rules.actions().slice(0, 4).map((action) => ['input', action]);
        if (game.PORT.mode === 'realtime') moves.push(['step']);
        return moves.map((move) => {
            const copy = make();
            const events = stable(apply(copy, move));
            const then = copy.actions()[0];
            return events + (then === undefined ? '' : stable(copy.input(then))) + stable(copy.snapshot());
        }).join();
    }
}

/** Overwrites everything inside a value that is meant to be a copy. */
function scribble(value: any): void {
    if (typeof value !== 'object' || value === null) return;
    for (const key of Object.keys(value)) {
        scribble(value[key]);
        try {
            value[key] = 'scribbled';
        } catch {
            return; // frozen: nobody can change it through here
        }
    }
}

export function declaredEvents(root: string): string[] {
    const type = /type GameEvent\s*=([\s\S]*?);\s*\n\s*\n/.exec(readFileSync(join(root, 'src/core/game.ts'), 'utf8'))?.[1] ?? '';
    return [...type.matchAll(/\btype: '([^']+)'/g)].map((match) => match[1]);
}
