/**
 * Makes the yards of the levels from the pictures of sand: node --import tsx tools/level/make.ts [level id] [--check]
 * The way out is built backwards: the truck that leaves last is parked first, so there is always an order that works.
 * --check: exit 1 when a level file is not what this makes.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createGame, type Gate, type Level, type RulesGame, type Truck } from '../../src/core/game';

interface Plan {
    id: string;
    name: string;
    picture: string;
    places: number;
    yard: { width: number; height: number };
    gates: Gate[];
    /** Grains for each cell of a truck's length, about. Bigger: fewer trucks. */
    grainsPerCell: number;
    /** How many of 100 players who send out any free truck should win without the extra place. */
    wanted: [number, number];
    /** Fewest trucks on the road at the busiest moment of the way the level is built for. */
    busiest: number;
}

const PLANS: Plan[] = [
    { id: '001', name: 'Goldfish', picture: 'goldfish', places: 5, yard: { width: 6, height: 6 }, grainsPerCell: 210, wanted: [75, 100], busiest: 2,
      gates: [{ side: 'top', from: 2, size: 2 }, { side: 'left', from: 3, size: 1 }, { side: 'right', from: 1, size: 2 }, { side: 'bottom', from: 1, size: 1 }] },
    { id: '002', name: 'Frog', picture: 'frog', places: 5, yard: { width: 7, height: 7 }, grainsPerCell: 128, wanted: [25, 50], busiest: 3,
      gates: [{ side: 'top', from: 1, size: 1 }, { side: 'top', from: 4, size: 2 }, { side: 'left', from: 4, size: 2 }, { side: 'right', from: 2, size: 1 }, { side: 'bottom', from: 5, size: 1 }] },
    { id: '003', name: 'Captain Octopus', picture: 'octopus', places: 5, yard: { width: 9, height: 8 }, grainsPerCell: 86, wanted: [3, 15], busiest: 4,
      gates: [{ side: 'top', from: 3, size: 1 }, { side: 'top', from: 6, size: 2 }, { side: 'left', from: 2, size: 1 }, { side: 'right', from: 1, size: 2 }, { side: 'right', from: 5, size: 1 }, { side: 'bottom', from: 2, size: 2 }] }
];
const SEED = 1;

function dice(seed: number): (count: number) => number {
    let state = seed >>> 0;
    return (count) => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), state | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x100000000) * count);
    };
}

type Load = Pick<Truck, 'colour' | 'size' | 'holds'>;

/** Splits each colour's grains among trucks of 2 and 3 cells; a longer truck holds more. */
function loads(sand: string[], grainsPerCell: number): Load[] {
    const grains: Record<string, number> = {};
    for (const grain of sand.join('')) grains[grain] = (grains[grain] ?? 0) + 1;
    return Object.keys(grains).sort().flatMap((colour) => {
        const cells = Math.max(2, Math.round(grains[colour] / grainsPerCell));
        const sizes: number[] = [];
        for (let rest = cells; rest > 0; ) {
            const size = rest === 2 || rest === 4 ? 2 : 3;
            sizes.push(size);
            rest -= size;
        }
        const long = sizes.reduce((sum, size) => sum + size, 0);
        let rest = grains[colour];
        return sizes.map((size, i) => {
            const holds = i === sizes.length - 1 ? rest : Math.round((grains[colour] * size) / long);
            rest -= holds;
            return { colour, size, holds };
        });
    });
}

const send = (game: RulesGame, truck: number) => game.input({ type: 'pick', truck })[0].type !== 'refused' && game.input({ type: 'drive' })[0].type !== 'refused';

/** An order that wins on the road when nobody blocks anybody, with a busy road on the way. */
function order(plan: Plan, sand: string[], all: Load[], roll: (count: number) => number): number[] | null {
    const open: Level = { name: '', sand, places: plan.places, yard: { width: 3, height: all.length }, gates: [{ side: 'left', from: 0, size: all.length }],
                          trucks: all.map((load, y) => ({ ...load, x: 0, y, facing: 'left' })) };
    for (let tries = 0; tries < 400; tries++) {
        const game = createGame(open, SEED);
        const out: number[] = [];
        let most = 0;
        while (game.status === 'playing' && !game.snapshot().stuck) {
            const yard = game.snapshot().trucks.flatMap((truck, i) => (truck.where === 'yard' ? [i] : []));
            const truck = yard[roll(yard.length)];
            send(game, truck);
            out.push(truck);
            most = Math.max(most, game.snapshot().road.length);
        }
        if (game.status === 'won' && most >= plan.busiest) return out;
    }
    return null;
}

/** Parks the trucks, the last one to leave first. Each has a way out past the ones that leave after it. */
function park(plan: Plan, all: Load[], leaving: number[], roll: (count: number) => number): Truck[] | null {
    const { width, height } = plan.yard;
    const taken: boolean[] = [];
    const out: Truck[] = [];
    const cells = (x: number, y: number, across: number, down: number) => Array.from({ length: across * down }, (_, i) => (y + Math.floor(i / across)) * width + x + (i % across));
    for (const truck of [...leaving].reverse()) {
        const { size } = all[truck];
        const spots: { x: number; y: number; turned: boolean; way: number }[] = [];
        for (const turned of [false, true]) {
            const [across, down] = turned ? [1, size] : [size, 1];
            const free = (x: number, y: number) => x >= 0 && y >= 0 && x + across <= width && y + down <= height && cells(x, y, across, down).every((cell) => !taken[cell]);
            const atGate = (x: number, y: number) => plan.gates.some(({ side, from, size: wide }) => {
                const touches = side === 'left' ? x === 0 : side === 'right' ? x + across === width : side === 'top' ? y === 0 : y + down === height;
                const [start, long] = side === 'left' || side === 'right' ? [y, down] : [x, across];
                return touches && start >= from && start + long <= from + wide;
            });
            // From the gates inwards: how far every place is from a way out.
            const way = new Map<number, number>();
            const next: [number, number][] = [];
            for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (free(x, y) && atGate(x, y)) { way.set(y * width + x, 0); next.push([x, y]); }
            for (let i = 0; i < next.length; i++) {
                const [x, y] = next[i];
                for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
                    if (!free(x + dx, y + dy) || way.has((y + dy) * width + x + dx)) continue;
                    way.set((y + dy) * width + x + dx, way.get(y * width + x)! + 1);
                    next.push([x + dx, y + dy]);
                }
            }
            for (const [cell, far] of way) spots.push({ x: cell % width, y: Math.floor(cell / width), turned, way: far });
        }
        if (spots.length === 0) return null;
        // Far from the gates and tight against others or the wall, so that the late ones do not shut themselves out.
        const tight = (spot: (typeof spots)[number]) => {
            const [across, down] = spot.turned ? [1, size] : [size, 1];
            let touching = 0;
            for (let i = -1; i <= across; i++) for (let j = -1; j <= down; j++) {
                const [x, y] = [spot.x + i, spot.y + j];
                if ((i === -1 || i === across) === (j === -1 || j === down)) continue;
                if (x < 0 || y < 0 || x >= width || y >= height || taken[y * width + x]) touching++;
            }
            return touching / (across + down) + spot.way * 0.35 + roll(100) / 60;
        };
        const spot = spots.map((one) => ({ one, worth: tight(one) })).sort((a, b) => b.worth - a.worth)[0].one;
        const [across, down] = spot.turned ? [1, size] : [size, 1];
        for (const cell of cells(spot.x, spot.y, across, down)) taken[cell] = true;
        out[truck] = { ...all[truck], x: spot.x, y: spot.y, facing: spot.turned ? (roll(2) ? 'up' : 'down') : roll(2) ? 'left' : 'right' };
    }
    return out;
}

/** How many of 100 players win who send out any truck with a free way, without the extra place. */
function careless(level: Level, plays = 100): number {
    const roll = dice(77);
    let won = 0;
    for (let play = 0; play < plays; play++) {
        const game = createGame(level, SEED);
        while (game.status === 'playing' && !game.snapshot().stuck) {
            const yard = game.snapshot().trucks.flatMap((truck, i) => (truck.where === 'yard' ? [i] : []));
            let sent = false;
            while (!sent && yard.length) sent = send(game, yard.splice(roll(yard.length), 1)[0]);
            if (!sent) break;
        }
        if (game.status === 'won') won++;
    }
    return Math.round((100 * won) / plays);
}

const freeNow = (level: Level) => level.trucks.filter((_, truck) => send(createGame(level, SEED), truck)).length;

function make(plan: Plan): { level: Level; win: number[]; careless: number } {
    const sand = readFileSync(`tools/level/pictures/${plan.picture}.txt`, 'utf8').trim().split('\n');
    const all = loads(sand, plan.grainsPerCell);
    const cells = all.reduce((sum, load) => sum + load.size, 0);
    if (process.argv.includes('--tell')) console.log(`${plan.id}: ${all.length} trucks, ${cells} of ${plan.yard.width * plan.yard.height} cells`);
    const seen: number[] = [];
    for (let seed = 1; seed <= 3000; seed++) {
        const roll = dice(seed * 7919);
        const leaving = order(plan, sand, all, roll);
        const trucks = leaving && park(plan, all, leaving, roll);
        if (!trucks) continue;
        const level: Level = { name: plan.name, sand, places: plan.places, yard: plan.yard, gates: plan.gates, trucks };
        if (freeNow(level) > Math.ceil(all.length / 2)) continue;
        const share = careless(level, 40);
        seen.push(share);
        if (share < plan.wanted[0] || share > plan.wanted[1]) continue;
        const exact = careless(level, 300);
        if (exact < plan.wanted[0] || exact > plan.wanted[1]) continue;
        const game = createGame(level, SEED);
        if (!leaving.every((truck) => send(game, truck)) || game.status !== 'won') throw new Error(`${plan.id}: the way it was built for does not win`);
        return { level, win: leaving, careless: exact };
    }
    throw new Error(`${plan.id}: nothing fits the plan; careless players won ${seen.slice(0, 30).join(', ')} of 100`);
}

const text = (level: Level) => {
    const line = (value: unknown) => JSON.stringify(value).replace(/,"/g, ', "').replace(/":/g, '": ').replace(/^\{/, '{ ').replace(/\}$/, ' }');
    const list = (values: unknown[]) => `[\n${values.map((value) => `    ${typeof value === 'string' ? JSON.stringify(value) : line(value)}`).join(',\n')}\n  ]`;
    return `{\n  "name": ${JSON.stringify(level.name)},\n  "places": ${level.places},\n  "yard": ${line(level.yard)},\n  "gates": ${list(level.gates)},\n  "trucks": ${list(level.trucks)},\n  "sand": ${list(level.sand)}\n}\n`;
};

let stale = 0;
for (const plan of PLANS.filter((one) => !process.argv[2] || process.argv[2].startsWith('--') || process.argv[2] === one.id)) {
    const file = `src/levels/${plan.id}.json`;
    const made = make(plan);
    if (process.argv.includes('--check')) {
        if (!existsSync(file) || readFileSync(file, 'utf8') !== text(made.level)) {
            stale++;
            console.log(`${file} is not what tools/level/make.ts makes`);
        }
        continue;
    }
    writeFileSync(file, text(made.level));
    console.log(`${plan.id} ${plan.name}: ${made.level.trucks.length} trucks, ${freeNow(made.level)} free at the start, ${made.careless} of 100 careless players win`);
}
process.exit(stale ? 1 : 0);
