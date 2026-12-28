// Writes plays down move by move, for Unity's rules to repeat.
// npm run port:trace [-- --root DIR] [--levels DIR] [--out DIR] [--runs N] [--seed S] [--solve] [--seconds N]
// --levels: a folder of <name>.json instead of the prototype's own levels. --solve: only the winning play of each level, with its `moves`.
//
// One file per level: [{level, name, mech, hit, start, steps: [{op, res, ev, st}], won}]. op: ["new", seed], ["input", action] or ["step"].
// A state is {d, f}: d the facts that must be equal, "path=value", and "path#" for each number, whose value is in f.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVEL_SEED, apply, dice, findWin, loadGame, make, refusable, wander, type Event, type GameModule, type Move } from './play';
import { flag, isObject, option, readLevels, type Json } from './project';

const root = option('root', '.');
const out = option('out', 'trace');
const runs = Number(option('runs', '4'));
const seed = option('seed', '1');
const REFUSED_ONE_IN = 12;
const WIDER = 4;

type State = { d: string[]; f: number[] };
type Op = ['new', number] | Move;

function flatten(value: Json, path: string, to: State): State {
    if (typeof value === 'number') {
        to.d.push(`${path}#`);
        to.f.push(value);
    } else if (Array.isArray(value)) {
        to.d.push(`${path}=[${value.length}]`);
        value.forEach((part, i) => flatten(part, `${path}.${i}`, to));
    } else if (isObject(value)) {
        for (const key of Object.keys(value).sort()) flatten(value[key], path ? `${path}.${key}` : key, to);
    } else to.d.push(`${path}=${JSON.stringify(value)}`);
    return to;
}

/** Fractions are cut: the two languages may differ in the last digits. */
function eventText(value: Json): string {
    if (typeof value === 'number') return String(Number.isInteger(value) ? value : +value.toFixed(5));
    if (Array.isArray(value)) return `[${value.map(eventText).join(',')}]`;
    if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${eventText(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
}

function record(game: GameModule, name: string, level: Json, play: string, gameSeed: number, choose: { moves: Move[] } | { roll: (count: number) => number }) {
    let rules = make(game, level, LEVEL_SEED);
    const state = () => flatten(rules.snapshot(), '', { d: [], f: [] });
    const start = state();
    const steps: unknown[] = [];
    const hit = new Set<string>();
    const write = (op: Op, events: Event[]) => {
        events.forEach((event) => hit.add(event.type));
        steps.push({ op, res: events.some((event) => event.type === 'refused') ? 'refused' : 'ok', ev: events.map(eventText), st: state() });
    };
    if (gameSeed !== LEVEL_SEED) {
        rules = make(game, level, gameSeed);
        write(['new', gameSeed], []);
    }
    const watched = { ...plain(), get status() { return rules.status; } };
    function plain() {
        return {
            actions: () => rules.actions(),
            snapshot: () => rules.snapshot(),
            input: (action: Json) => { const events = rules.input(action); write(['input', action], events); return events; },
            step: () => { const events = rules.step!(); write(['step'], events); return events; }
        };
    }
    if ('moves' in choose) for (const move of choose.moves) apply(watched, move);
    else {
        const known: Json[] = [];
        wander(game, watched, choose.roll, () => {
            const offered = rules.actions();
            const odd = refusable(offered, known.slice(-20));
            if (odd.length && choose.roll(REFUSED_ONE_IN) === 0) watched.input(odd[choose.roll(odd.length)]);
            known.push(...offered.slice(0, 5));
        });
    }
    return { level: name, name: play, hit: [...hit].sort(), start, steps, won: rules.status === 'won' };
}

const number = (text: string) => createHash('sha256').update(text).digest().readUInt32LE();

const game = await loadGame(root);
const folder = option('levels');
const levels = folder
    ? readdirSync(folder).filter((file) => file.endsWith('.json')).sort().map((file) => ({ id: file.slice(0, -5), level: JSON.parse(readFileSync(join(folder, file), 'utf8')) as Json }))
    : readLevels(root).levels;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const { id, level } of levels) {
    const win = await findWin(root, game, id, level, Number(option('seconds', '10')));
    const traces: any[] = win ? [record(game, id, level, 'solution', LEVEL_SEED, { moves: win.moves })] : [];
    if (flag('solve')) {
        if (traces.length) traces[0].moves = win!.moves;
    } else {
        for (let i = 0; i < runs * WIDER; i++) traces.push(record(game, id, level, `rnd${i}`, 1 + i, { roll: dice(number(`${seed}/${id}/${i}`)) }));
    }
    // What the level can do at all is taken from more plays than are handed over.
    const mech = [...new Set(traces.flatMap((trace) => trace.hit))].sort();
    writeFileSync(join(out, `${id}.json`), JSON.stringify(traces.slice(0, 1 + runs).map((trace) => ({ ...trace, mech }))));
    if (!folder) console.log(`Level ${id}: ${flag('solve') ? (win ? 'the winning play' : 'no win found') : `${Math.min(traces.length, 1 + runs)} plays`}`);
}
