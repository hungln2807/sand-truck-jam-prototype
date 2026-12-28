import { Heap } from './heap';
import { TUNING } from './tuning';

export const PORT = { version: 1, mode: 'realtime' as 'turn' | 'realtime', stepMs: 50 };

export type Side = 'top' | 'bottom' | 'left' | 'right';

/** An opening in the wall. from: its first cell along the wall, counted from the left or from the top. size: how many cells wide. */
export interface Gate {
    side: Side;
    from: number;
    size: number;
}

/** x, y: its cell furthest left and up. size: cells long; it is one cell wide. facing: where its cab is. holds: how many grains fill it. */
export interface Truck {
    colour: string;
    x: number;
    y: number;
    size: number;
    facing: 'up' | 'down' | 'left' | 'right';
    holds: number;
}

/** sand: the picture, rows from the top, one letter is one grain and its colour. yard: its cells. places: how many trucks the road takes. */
export interface Level {
    name: string;
    sand: string[];
    places: number;
    yard: { width: number; height: number };
    gates: Gate[];
    trucks: Truck[];
}

/** truck: its number in the level's list. That number never changes. x, y: where its cell furthest left and up comes to lie. */
export type Action =
    | { type: 'pick'; truck: number }
    | { type: 'drop' }
    | { type: 'slide'; x: number; y: number }
    | { type: 'drive' }
    | { type: 'addPlace' }
    | { type: 'giveUp' };

export interface Cell {
    x: number;
    y: number;
}

/**
 * path: the cells the truck passes, the one it stands on first. gate: its number in the level's list. joins: where on the road it will come in.
 * scooped: in one step the truck took a grain from the bottom of each of these columns (a column may be there twice). Then the sand slid (heap.ts).
 */
export type GameEvent =
    | { type: 'refused' }
    | { type: 'picked'; truck: number }
    | { type: 'dropped'; truck: number }
    | { type: 'slid'; truck: number; path: Cell[] }
    | { type: 'drove'; truck: number; path: Cell[]; gate: number; joins: number }
    | { type: 'arrived'; truck: number }
    | { type: 'scooped'; truck: number; columns: number[] }
    | { type: 'full'; truck: number }
    | { type: 'stuck' }
    | { type: 'placeAdded'; places: number }
    | { type: 'won' }
    | { type: 'lost' };

export interface TruckState {
    x: number;
    y: number;
    /** leaving: full, its place is free again, but it still drives to the exit and nobody gets past it. */
    where: 'yard' | 'road' | 'leaving' | 'gone';
    load: number;
    /** On the road: where its middle is on the loop, and how many steps it still needs to get there from the gate. */
    at: number;
    coming: number;
}

export interface Snapshot {
    status: 'playing' | 'won' | 'lost';
    /** Every column of the picture from the left, its grains from the bottom up. */
    sand: string[];
    /** Grains left, and at the start. */
    left: number;
    total: number;
    trucks: TruckState[];
    /** The trucks on the road, in the order they came. */
    road: number[];
    places: number;
    /** The truck the player holds, -1 for none. */
    picked: number;
    /** The road is full and no truck on it can scoop. */
    stuck: boolean;
    /** How often a place may still be added. */
    extra: number;
}

export interface RulesGame {
    readonly status: 'playing' | 'won' | 'lost';
    actions(): Action[];
    input(action: Action): GameEvent[];
    step?(): GameEvent[];
    snapshot(): Snapshot;
}

export function createGame(level: Level, _seed: number): RulesGame {
    return new SandGame(level);
}

/** Which way a truck lies. */
export const lies = (truck: Truck): 'across' | 'down' => (truck.facing === 'left' || truck.facing === 'right' ? 'across' : 'down');

interface Reached extends Cell {
    before: number;
}

class SandGame implements RulesGame {
    status: 'playing' | 'won' | 'lost' = 'playing';
    private readonly level: Level;
    private readonly sand: Heap<string>;
    private readonly total: number;
    private left: number;
    private readonly trucks: TruckState[];
    private road: number[] = [];
    private places: number;
    private picked = -1;
    private stuck = false;
    private extra: number = TUNING.extraPlaces;

    constructor(level: Level) {
        this.level = level;
        this.sand = new Heap([...level.sand[0]].map((_, column) => level.sand.map((row) => row[column]).reverse()));
        this.total = this.left = level.sand.reduce((sum, row) => sum + row.length, 0);
        this.trucks = level.trucks.map(({ x, y }) => ({ x, y, where: 'yard', load: 0, at: 0, coming: 0 }));
        this.places = level.places;
        this.mustFit();
    }

    /** One tick of the road: trucks drive on, scoop what they find, and the sand slides. */
    step(): GameEvent[] {
        const events: GameEvent[] = [];
        if (this.status !== 'playing' || this.stuck) return events;
        for (const truck of this.onLoop()) {
            const state = this.trucks[truck];
            if (state.where === 'leaving') {
                this.driveOn(truck);
                if (state.at >= TUNING.exit && state.at < TUNING.loop / 2) state.where = 'gone';
                continue;
            }
            if (state.coming > 0) this.come(truck, events);
            else {
                this.driveOn(truck);
                this.scoop(truck, events);
            }
        }
        if (this.left === 0) return this.end('won', events);
        const goesOn = this.road.length < this.places || this.road.some((truck) => this.finds(truck)) || this.trucks.some(({ where }) => where === 'leaving');
        if (goesOn) return events;
        if (this.extra <= 0) return this.end('lost', events);
        this.stuck = true;
        events.push({ type: 'stuck' });
        return events;
    }

    actions(): Action[] {
        if (this.status !== 'playing') return [];
        if (this.stuck) return this.extra > 0 ? [{ type: 'addPlace' }, { type: 'giveUp' }] : [];
        const out: Action[] = [];
        for (let truck = 0; truck < this.trucks.length; truck++) {
            if (truck !== this.picked && this.canMove(truck)) out.push({ type: 'pick', truck });
        }
        if (this.picked < 0) return out;
        out.push({ type: 'drop' });
        const reach = this.reach(this.picked);
        if (this.road.length < this.places && this.wayOut(this.picked, reach)) out.push({ type: 'drive' });
        for (const { x, y } of reach.slice(1).sort((a, b) => a.y - b.y || a.x - b.x)) out.push({ type: 'slide', x, y });
        return out;
    }

    input(action: Action): GameEvent[] {
        const events = this.status === 'playing' && action ? (this.stuck ? this.whenStuck(action) : this.inYard(action)) : null;
        return events ?? [{ type: 'refused' }];
    }

    snapshot(): Snapshot {
        return {
            status: this.status,
            sand: this.sand.columns.map((column) => column.join('')),
            left: this.left,
            total: this.total,
            trucks: this.trucks.map((truck) => ({ ...truck })),
            road: [...this.road],
            places: this.places,
            picked: this.picked,
            stuck: this.stuck,
            extra: this.extra
        };
    }

    private whenStuck(action: Action): GameEvent[] | null {
        if (this.extra <= 0) return null;
        if (action.type === 'giveUp') return this.end('lost', []);
        if (action.type !== 'addPlace') return null;
        this.extra--;
        this.places++;
        this.stuck = false;
        return [{ type: 'placeAdded', places: this.places }];
    }

    private inYard(action: Action): GameEvent[] | null {
        if (action.type === 'pick') {
            const known = this.trucks[action.truck]?.where === 'yard' && action.truck !== this.picked;
            if (!known || !this.canMove(action.truck)) return null;
            this.picked = action.truck;
            return [{ type: 'picked', truck: this.picked }];
        }
        const truck = this.picked;
        if (truck < 0) return null;
        if (action.type === 'drop') {
            this.picked = -1;
            return [{ type: 'dropped', truck }];
        }
        const reach = this.reach(truck);
        if (action.type === 'slide') {
            const at = reach.findIndex((one) => one.x === action.x && one.y === action.y);
            if (at <= 0) return null;
            this.trucks[truck].x = action.x;
            this.trucks[truck].y = action.y;
            this.picked = -1;
            return [{ type: 'slid', truck, path: pathTo(reach, at) }];
        }
        const out = action.type === 'drive' && this.road.length < this.places ? this.wayOut(truck, reach) : null;
        return out && this.drive(truck, pathTo(reach, out.at), out.gate);
    }

    private drive(truck: number, path: Cell[], gate: number): GameEvent[] {
        this.picked = -1;
        const { x, y } = path[path.length - 1];
        const { side } = this.level.gates[gate];
        const { straight, loop, wayFrom, joinLeft, joinRight, stepsPerCell } = TUNING;
        // The lower straight runs from right to left, half a loop after the upper one.
        const middle = (x + this.span(truck)[0] / 2) / this.level.yard.width;
        const toLeft = side === 'left' || (side === 'bottom' && middle < 1 / 2);
        const share = side === 'top' ? middle : toLeft ? joinLeft : joinRight;
        const joins = Math.round(loop / 2 + straight * (1 - share));
        Object.assign(this.trucks[truck], { x, y, where: 'road', at: joins, coming: wayFrom[side] + (path.length - 1) * stepsPerCell });
        this.road.push(truck);
        return [{ type: 'drove', truck, path, gate, joins }];
    }

    /** From the gate to the road. Just before it the truck waits until there is room between the others, and behind one that waits there already. */
    private come(truck: number, events: GameEvent[]): void {
        const state = this.trucks[truck];
        const { holdAt, holdBehind } = TUNING;
        const before = this.road.slice(0, this.road.indexOf(truck)).filter((other) => this.trucks[other].coming >= holdAt && this.trucks[other].at === state.at).length;
        if (before > 0 && state.coming === holdAt + holdBehind) return;
        const room = this.onLoop().every((other) => other === truck || !this.onRoad(other) || Math.min(this.ahead(truck, other), this.ahead(other, truck)) >= this.gap(truck, other));
        if (state.coming === holdAt && !room) return;
        state.coming--;
        if (state.coming === 0) events.push({ type: 'arrived', truck });
    }

    /** The trucks on the road and the full ones on their way to the exit. */
    private onLoop(): number[] {
        return this.trucks.flatMap(({ where }, truck) => (where === 'road' || where === 'leaving' ? [truck] : []));
    }

    /** On the loop, or so near that the others keep its place free. */
    private onRoad(truck: number): boolean {
        return this.trucks[truck].coming < TUNING.holdAt;
    }

    private driveOn(truck: number): void {
        const state = this.trucks[truck];
        let far: number = state.at < TUNING.straight ? TUNING.slow : TUNING.fast;
        for (const other of this.onLoop()) {
            if (other === truck || !this.onRoad(other)) continue;
            far = Math.min(far, Math.max(0, this.ahead(truck, other) - this.gap(truck, other)));
        }
        state.at = (state.at + far) % TUNING.loop;
    }

    /** How far the other truck is in front of this one, once round at most. */
    private ahead(truck: number, other: number): number {
        return (this.trucks[other].at - this.trucks[truck].at + TUNING.loop) % TUNING.loop;
    }

    private gap(one: number, other: number): number {
        return ((this.level.trucks[one].size + this.level.trucks[other].size) * TUNING.cell) / 2 + TUNING.space;
    }

    /** Whether grains of this truck's colour lie at the bottom anywhere. */
    private finds(truck: number): boolean {
        return this.sand.columns.some((column) => column[0] === this.level.trucks[truck].colour);
    }

    /** From the columns over its box the truck takes the grains of its colour that lie at the very bottom. */
    private scoop(truck: number, events: GameEvent[]): void {
        const { colour, holds } = this.level.trucks[truck];
        const state = this.trucks[truck];
        const wide = this.sand.columns.length;
        const across = TUNING.straight / wide;
        // Just before the start of the loop the box already lies under the first columns.
        const at = state.at > TUNING.loop - TUNING.reach * across ? state.at - TUNING.loop : state.at;
        const middle = Math.floor(at / across);
        const columns: number[] = [];
        for (let column = Math.max(0, middle - TUNING.reach); column <= Math.min(wide - 1, middle + TUNING.reach); column++) {
            for (let i = 0; i < TUNING.grainsPerStep && this.sand.columns[column][0] === colour && state.load < holds; i++) {
                this.sand.take(column);
                state.load++;
                this.left--;
                columns.push(column);
            }
        }
        if (columns.length === 0) return;
        this.sand.settle(columns);
        events.push({ type: 'scooped', truck, columns });
        if (state.load < holds) return;
        state.where = state.at >= TUNING.exit && state.at < TUNING.loop / 2 ? 'gone' : 'leaving';
        this.road = this.road.filter((one) => one !== truck);
        events.push({ type: 'full', truck });
    }

    private canMove(truck: number): boolean {
        if (this.trucks[truck].where !== 'yard') return false;
        const reach = this.reach(truck);
        return reach.length > 1 || this.wayOut(truck, reach) !== null;
    }

    /** Every place the truck can slide to without turning, nearest first, where it stands is the first. */
    private reach(truck: number): Reached[] {
        const { width, height } = this.level.yard;
        const taken = this.taken(truck);
        const [across, down] = this.span(truck);
        const free = (x: number, y: number) => {
            if (x < 0 || y < 0 || x + across > width || y + down > height) return false;
            for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) if (taken[(y + j) * width + x + i]) return false;
            return true;
        };
        const { x, y } = this.trucks[truck];
        const found: Reached[] = [{ x, y, before: -1 }];
        const seen: boolean[] = [];
        seen[y * width + x] = true;
        for (let at = 0; at < found.length; at++) {
            const here = found[at];
            for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
                const next = { x: here.x + dx, y: here.y + dy, before: at };
                if (!free(next.x, next.y) || seen[next.y * width + next.x]) continue;
                seen[next.y * width + next.x] = true;
                found.push(next);
            }
        }
        return found;
    }

    /** The nearest place at a gate that is wide enough for the truck the way it lies. */
    private wayOut(truck: number, reach: Reached[]): { at: number; gate: number } | null {
        const { width, height } = this.level.yard;
        const [across, down] = this.span(truck);
        for (let at = 0; at < reach.length; at++) {
            const { x, y } = reach[at];
            const gate = this.level.gates.findIndex(({ side, from, size }) => {
                const touches = side === 'left' ? x === 0 : side === 'right' ? x + across === width : side === 'top' ? y === 0 : y + down === height;
                const [start, long] = side === 'left' || side === 'right' ? [y, down] : [x, across];
                return touches && start >= from && start + long <= from + size;
            });
            if (gate >= 0) return { at, gate };
        }
        return null;
    }

    private span(truck: number): [number, number] {
        const one = this.level.trucks[truck];
        return lies(one) === 'across' ? [one.size, 1] : [1, one.size];
    }

    /** Which cells of the yard are taken by other trucks than this one. */
    private taken(but: number): boolean[] {
        const out: boolean[] = [];
        this.trucks.forEach(({ x, y, where }, truck) => {
            if (truck === but || where !== 'yard') return;
            const [across, down] = this.span(truck);
            for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) out[(y + j) * this.level.yard.width + x + i] = true;
        });
        return out;
    }

    private end(status: 'won' | 'lost', events: GameEvent[]): GameEvent[] {
        this.status = status;
        this.stuck = false;
        for (const truck of this.trucks) if (truck.where === 'leaving') truck.where = 'gone';
        events.push({ type: status });
        return events;
    }

    /** The trucks of a colour hold exactly its grains, and every truck stands in the yard, on cells of its own. */
    private mustFit(): void {
        const { sand, trucks, yard } = this.level;
        if (sand.some((row) => row.length !== sand[0].length)) throw new Error('the rows of the picture are not all equally long');
        const off: Record<string, number> = {};
        for (const grain of sand.join('')) off[grain] = (off[grain] ?? 0) + 1;
        for (const { colour, holds } of trucks) off[colour] = (off[colour] ?? 0) - holds;
        const wrong = Object.keys(off).filter((colour) => off[colour] !== 0);
        if (wrong.length > 0) throw new Error(`the trucks do not hold exactly the sand of the picture: ${wrong.map((colour) => `${colour} ${off[colour]}`).join(', ')}`);
        trucks.forEach(({ x, y }, truck) => {
            const [across, down] = this.span(truck);
            if (x + across > yard.width || y + down > yard.height) throw new Error(`truck ${truck} stands outside the yard`);
            const taken = this.taken(truck);
            for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) if (taken[(y + j) * yard.width + x + i]) throw new Error(`truck ${truck} stands on another one`);
        });
    }
}

function pathTo(reach: Reached[], at: number): Cell[] {
    const path: Cell[] = [];
    for (let i = at; i >= 0; i = reach[i].before) path.unshift({ x: reach[i].x, y: reach[i].y });
    return path;
}
