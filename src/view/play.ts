import * as Phaser from 'phaser';
import type { Action, Cell, GameEvent, Level, RulesGame, Truck } from '../core/game';
import { lies } from '../core/game';
import { box, label } from './button';
import { DEPTH, GROUNDS, HEIGHT, INK, INK_TEXT, MOTION, PALETTE, ROAD, SAND, WIDTH, YARD } from './look';
import { RoadView } from './road';
import { SandView } from './sand';
import { SOUND } from './sound';
import { CELL, truckPicture } from './truck';

type Point = { x: number; y: number };

/** A finger that moved further than this is dragging, not tapping. */
const DRAG = 12;
/** So many cells past the wall and the finger pulls the truck out of the gate. */
const PULL = 0.3;

interface Parked {
    look: Truck;
    picture: Phaser.GameObjects.Image;
    /** Where it is shown, in cells, and where it still has to go. */
    x: number;
    y: number;
    route: Cell[];
    speed: number;
    gate?: number;
    shaking: number;
}

interface Drag {
    truck: number;
    /** From the finger to the truck's upper left cell, in cells. */
    offX: number;
    offY: number;
    downX: number;
    downY: number;
    moved: boolean;
    /** It was in the player's hand before this touch. */
    again: boolean;
    at: Cell;
}

/** Shows the picture, the road and the yard, plays what the rules say happened, and turns fingers into moves. It never decides what a move does. */
export class PlayView {
    readonly sand: SandView;
    readonly road: RoadView;
    private readonly cell: number;
    private readonly left: number;
    private readonly top: number;
    private readonly parked = new Map<number, Parked>();
    private drag?: Drag;
    private readonly glow: Phaser.GameObjects.Graphics;
    private readonly go: Phaser.GameObjects.Container;
    private readonly count: Phaser.GameObjects.Text;
    private readonly percent: Phaser.GameObjects.Text;
    private readonly pill: Phaser.GameObjects.Container;
    private places: number;
    private guideHand?: Phaser.GameObjects.Container;
    private tip?: Phaser.GameObjects.Container;
    /** Set by the scene while a panel lies over the game: its buttons are the moves on offer then. */
    panel: { action: Action; x: number; y: number; width: number; height: number }[] | null = null;

    constructor(private readonly scene: Phaser.Scene, private readonly level: Level, index: number, private readonly rules: RulesGame,
                private readonly act: (action: Action) => GameEvent[], onPause: () => void) {
        const start = rules.snapshot();
        const { width, height } = level.yard;
        this.cell = Math.floor(Math.min(YARD.maxCell, YARD.maxWidth / width, YARD.maxHeight / height));
        this.left = Math.round(YARD.middleX - (width * this.cell) / 2);
        this.top = YARD.top;
        this.places = start.places;

        this.ground(index);
        this.sand = new SandView(scene, start.sand);
        this.frame();
        this.roadPicture();
        this.yard();
        this.road = new RoadView(scene, this.sand);
        level.trucks.forEach((look, truck) => {
            const picture = scene.add.image(0, 0, truckPicture(scene, look.colour, look.size, look.facing)).setFlipX(look.facing === 'left').setScale(this.cell / CELL);
            this.parked.set(truck, { look, picture, x: look.x, y: look.y, route: [], speed: MOTION.driveCells, shaking: 0 });
        });
        this.glow = scene.add.graphics().setDepth(DEPTH.held - 1);
        this.go = scene.add.container(0, 0, [box(scene.add.graphics(), 0, 0, 74, 44, 22, PALETTE.green, INK, 4), label(scene, 0, 0, 'GO!', 28, PALETTE.white, { stroke: INK_TEXT, strokeThickness: 5 })]).setDepth(DEPTH.held + 1).setVisible(false);

        // The head of the screen.
        box(scene.add.graphics().setDepth(DEPTH.head), 128, 106, 184, 84, 24, PALETTE.cream, INK, 5);
        label(scene, 128, 106, `Level ${index + 1}`, 38).setDepth(DEPTH.head);
        box(scene.add.graphics().setDepth(DEPTH.head), WIDTH / 2, 106, 226, 92, 24, PALETTE.cream, INK, 5).fillStyle(PALETTE.gold).fillTriangle(306, 126, 366, 126, 336, 88).lineStyle(4, INK).strokeTriangle(306, 126, 366, 126, 336, 88);
        this.percent = label(scene, WIDTH / 2 + 36, 106, '0%', 48).setDepth(DEPTH.head);
        const pause = scene.add.graphics().setDepth(DEPTH.head);
        pause.fillStyle(PALETTE.blue).fillCircle(706, 106, 42).lineStyle(5, INK).strokeCircle(706, 106, 42).lineStyle(4, 0xffffff, 0.7).strokeCircle(706, 106, 34);
        pause.fillStyle(0xffffff).fillRoundedRect(690, 90, 11, 32, 4).fillRoundedRect(711, 90, 11, 32, 4);
        scene.add.zone(706, 106, 104, 104).setInteractive().on('pointerup', () => !this.panel && onPause());

        const sign = scene.add.graphics();
        box(sign, 0, 0, 176, 58, 29, 0xffffff, INK, 5);
        box(sign, -48, 0, 40, 24, 7, PALETTE.gold, INK, 4);
        this.count = label(scene, 26, 0, '', 36);
        this.pill = scene.add.container(WIDTH / 2, (ROAD.top + ROAD.bottom) / 2, [sign, this.count]).setDepth(DEPTH.head);

        this.fingers();
        this.update(0);
    }

    /** Nothing is on its way any more. Trucks that only drive round do not count. */
    get quiet(): boolean {
        return this.road.quiet && this.sand.settled && [...this.parked.values()].every((one) => one.route.length === 0 && one.gate === undefined && one.shaking <= 0);
    }

    lookState(): object {
        const snapshot = this.rules.snapshot();
        return { percent: this.percent.text, onRoad: this.road.count, places: this.places, held: snapshot.picked, go: this.go.visible, cell: this.cell, panel: this.panel ? this.panel.length : 0, quiet: this.quiet, guide: !!this.guideHand };
    }

    update(seconds: number): void {
        for (const [truck, one] of [...this.parked]) this.move(truck, one, seconds);
        this.road.update(seconds);
        this.sand.update(seconds);
        const { total, picked } = this.rules.snapshot();
        this.percent.setText(`${Math.floor((this.sand.gone / total) * 100)}%`);
        this.count.setText(`${Math.min(this.road.count, this.places)}/${this.places}`);
        this.showHeld(picked);
    }

    /** Plays the events of one move. */
    play(events: GameEvent[]): void {
        for (const event of events) {
            if (event.type === 'picked') SOUND.pick();
            else if (event.type === 'dropped' || event.type === 'slid') {
                const one = this.parked.get(event.truck)!;
                SOUND.put();
                // Pulled by a finger, it is there already or on its way.
                const end = one.route[one.route.length - 1] ?? one;
                const to = event.type === 'slid' ? event.path[event.path.length - 1] : end;
                if (event.type === 'slid' && (end.x !== to.x || end.y !== to.y)) one.route = event.path.slice(1);
            } else if (event.type === 'drove') {
                const one = this.parked.get(event.truck)!;
                one.route.push(...event.path);
                one.speed = MOTION.driveCells;
                one.gate = event.gate;
                SOUND.drive();
                this.guide(null);
            } else if (event.type === 'placeAdded') {
                this.places = event.places;
                SOUND.place();
                this.scene.tweens.add({ targets: this.pill, scale: 1.35, duration: 160, yoyo: true, repeat: 1 });
            }
        }
        this.road.scoop(events);
    }

    // ---- where a move is touched, and what a touch means. Real fingers and the studio's checks use the same.

    actionAt(x: number, y: number): Action | null {
        if (this.panel) return this.panel.find((one) => Math.abs(x - one.x) < one.width / 2 && Math.abs(y - one.y) < one.height / 2)?.action ?? null;
        const offered = this.rules.actions();
        const { picked } = this.rules.snapshot();
        const truck = this.truckAt(x, y);
        if (truck >= 0 && truck !== picked) return offered.find((one) => one.type === 'pick' && one.truck === truck) ?? null;
        if (picked < 0) return null;
        const drive = offered.find((one) => one.type === 'drive');
        if (truck === picked) return drive ?? { type: 'drop' };
        const cell = { x: Math.floor((x - this.left) / this.cell), y: Math.floor((y - this.top) / this.cell) };
        // The nearest place where the truck in hand covers the touched cell.
        const from = this.state(picked);
        const near = offered.flatMap((one) => (one.type === 'slide' && this.covers(picked, one, cell) ? [one] : []))
            .sort((a, b) => Math.abs(a.x - from.x) + Math.abs(a.y - from.y) - Math.abs(b.x - from.x) - Math.abs(b.y - from.y))[0];
        return near ?? { type: 'drop' };
    }

    pointOf(action: Action): Point | null {
        const button = this.panel?.find((one) => one.action.type === action.type);
        if (this.panel) return button ? { x: button.x, y: button.y } : null;
        const { picked } = this.rules.snapshot();
        const middle = (truck: number): Point => {
            const [across, down] = this.span(truck);
            const { x, y } = this.state(truck);
            return { x: this.left + (x + across / 2) * this.cell, y: this.top + (y + down / 2) * this.cell };
        };
        if (action.type === 'pick') return middle(action.truck);
        if (action.type === 'drive') return middle(picked);
        if (action.type === 'drop') return { x: WIDTH / 2, y: HEIGHT - 60 };
        if (action.type !== 'slide') return null;
        const [across, down] = this.span(picked);
        for (let i = 0; i < across * down; i++) {
            const point = { x: this.left + (action.x + (i % across) + 0.5) * this.cell, y: this.top + (action.y + Math.floor(i / across) + 0.5) * this.cell };
            const means = this.actionAt(point.x, point.y);
            if (means?.type === 'slide' && means.x === action.x && means.y === action.y) return point;
        }
        return null;
    }

    toPage(point: Point): Point {
        const frame = this.scene.game.canvas.getBoundingClientRect();
        return { x: frame.left + (point.x * frame.width) / WIDTH, y: frame.top + (point.y * frame.height) / HEIGHT };
    }

    fromPage(x: number, y: number): Point {
        const frame = this.scene.game.canvas.getBoundingClientRect();
        return { x: ((x - frame.left) * WIDTH) / frame.width, y: ((y - frame.top) * HEIGHT) / frame.height };
    }

    private state(truck: number): Cell {
        const { x, y } = this.rules.snapshot().trucks[truck];
        return { x, y };
    }

    private span(truck: number): [number, number] {
        const look = this.level.trucks[truck];
        return lies(look) === 'across' ? [look.size, 1] : [1, look.size];
    }

    private covers(truck: number, at: Cell, cell: Cell): boolean {
        const [across, down] = this.span(truck);
        return cell.x >= at.x && cell.x < at.x + across && cell.y >= at.y && cell.y < at.y + down;
    }

    private truckAt(x: number, y: number): number {
        const cell = { x: Math.floor((x - this.left) / this.cell), y: Math.floor((y - this.top) / this.cell) };
        return this.rules.snapshot().trucks.findIndex((one, truck) => one.where === 'yard' && this.covers(truck, one, cell));
    }

    private fingers(): void {
        const { input } = this.scene;
        input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
            if (this.panel || this.drag || this.rules.status !== 'playing') return;
            const truck = this.truckAt(pointer.x, pointer.y);
            if (truck < 0) return;
            const again = this.rules.snapshot().picked === truck;
            if (!again) {
                const pick = this.actionAt(pointer.x, pointer.y);
                if (!pick) {
                    this.parked.get(truck)!.shaking = 0.28;
                    SOUND.blocked();
                    return;
                }
                this.act(pick);
            }
            const at = this.state(truck);
            this.drag = { truck, again, at, moved: false, downX: pointer.x, downY: pointer.y,
                          offX: at.x - (pointer.x - this.left) / this.cell, offY: at.y - (pointer.y - this.top) / this.cell };
        });
        input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
            const drag = this.drag;
            if (!drag || !pointer.isDown) return;
            if (!drag.moved && Math.hypot(pointer.x - drag.downX, pointer.y - drag.downY) < DRAG) return;
            drag.moved = true;
            this.pull(drag, (pointer.x - this.left) / this.cell + drag.offX, (pointer.y - this.top) / this.cell + drag.offY);
        });
        const up = (pointer: Phaser.Input.Pointer) => {
            if (this.panel || this.rules.status !== 'playing') return;
            const drag = this.drag;
            this.drag = undefined;
            if (drag?.moved) this.put(drag);
            else if (!drag || drag.again) {
                const action = this.actionAt(pointer.x, pointer.y);
                // A finger that lifts from a truck it did not press down on does nothing.
                if (action && action.type !== 'pick') this.act(action);
            }
        };
        input.on('pointerup', up);
        input.on('pointerupoutside', up);
    }

    /** The truck follows the finger over free cells; at a gate a pull past the wall takes it out. */
    private pull(drag: Drag, x: number, y: number): void {
        const free = this.freeFor(drag.truck);
        const best = free.reduce((one, other) => (Math.hypot(other.x - x, other.y - y) < Math.hypot(one.x - x, one.y - y) ? other : one));
        const one = this.parked.get(drag.truck)!;
        one.speed = MOTION.dragCells;
        if (best.x !== drag.at.x || best.y !== drag.at.y) {
            const from = one.route[0] ?? drag.at;
            one.route = this.wayOver(free, from, best);
            drag.at = best;
        }
        const [across, down] = this.span(drag.truck);
        const { width, height } = this.level.yard;
        const past = { left: -x, right: x + across - width, top: -y, bottom: y + down - height };
        if (this.gatesAt(drag.truck, best).some((side) => past[side] > PULL)) {
            this.drag = undefined;
            this.put(drag);
        }
    }

    /** The finger lets go: the truck stays where it is shown, and at a gate it drives out. */
    private put(drag: Drag): void {
        const at = this.state(drag.truck);
        const moved = drag.at.x !== at.x || drag.at.y !== at.y;
        const leaves = this.gatesAt(drag.truck, drag.at).length > 0;
        if (moved) this.act({ type: 'slide', x: drag.at.x, y: drag.at.y });
        if (!leaves) {
            if (!moved) this.act({ type: 'drop' });
            return;
        }
        if (moved) this.act({ type: 'pick', truck: drag.truck });
        this.act({ type: 'drive' });
    }

    /** The sides on which the truck, standing there, has a gate wide enough in front of it. */
    private gatesAt(truck: number, { x, y }: Cell): ('top' | 'bottom' | 'left' | 'right')[] {
        const [across, down] = this.span(truck);
        const { width, height } = this.level.yard;
        const touches = { left: x === 0, right: x + across === width, top: y === 0, bottom: y + down === height };
        return this.level.gates.filter(({ side, from, size }) => {
            const [start, long] = side === 'left' || side === 'right' ? [y, down] : [x, across];
            return touches[side] && start >= from && start + long <= from + size;
        }).map((gate) => gate.side);
    }

    /** Where the rules let the truck in hand go, and where it stands. */
    private freeFor(truck: number): Cell[] {
        return [this.state(truck), ...this.rules.actions().flatMap((one) => (one.type === 'slide' ? [{ x: one.x, y: one.y }] : []))];
    }

    private wayOver(free: Cell[], from: Cell, to: Cell): Cell[] {
        const key = (cell: Cell) => cell.y * 100 + cell.x;
        const open = new Set(free.map(key));
        const before = new Map<number, Cell | null>([[key(from), null]]);
        const next = [from];
        for (const cell of next) {
            if (cell.x === to.x && cell.y === to.y) break;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const other = { x: cell.x + dx, y: cell.y + dy };
                if (!open.has(key(other)) || before.has(key(other))) continue;
                before.set(key(other), cell);
                next.push(other);
            }
        }
        const way: Cell[] = [];
        for (let cell: Cell | null | undefined = to; cell; cell = before.get(key(cell))) way.unshift(cell);
        return way;
    }

    // ---- what moves in the yard

    private move(truck: number, one: Parked, seconds: number): void {
        for (let left = one.speed * seconds; left > 0 && one.route.length > 0; ) {
            const to = one.route[0];
            const far = Math.abs(to.x - one.x) + Math.abs(to.y - one.y);
            if (far > left) {
                one.x += ((to.x - one.x) * left) / far;
                one.y += ((to.y - one.y) * left) / far;
                break;
            }
            one.x = to.x;
            one.y = to.y;
            one.route.shift();
            left -= far;
        }
        one.shaking = Math.max(0, one.shaking - seconds);
        const [across, down] = this.span(truck);
        const x = this.left + (one.x + across / 2) * this.cell + Math.sin(one.shaking * 70) * (one.shaking > 0 ? 6 : 0);
        const y = this.top + (one.y + down / 2) * this.cell;
        const held = this.rules.snapshot().picked === truck;
        one.picture.setPosition(x, y - (held ? 4 : 0)).setDepth(held ? DEPTH.held : one.gate !== undefined ? DEPTH.driving : DEPTH.truck + (one.y + down) * 0.1).setScale((this.cell / CELL) * (held ? 1.05 : 1));
        if (one.gate !== undefined && one.route.length === 0) this.leave(truck, one, { x, y });
    }

    /** Out of the gate, round the yard and onto the lower straight of the road. */
    private leave(truck: number, one: Parked, at: Point): void {
        const { side } = this.level.gates[one.gate!];
        const right = this.left + this.level.yard.width * this.cell;
        const bottom = this.top + this.level.yard.height * this.cell;
        const long = (one.look.size * ROAD.truck) / 2;
        const lane = { left: Math.min(40, (this.left - YARD.wall) / 2), right: Math.max(WIDTH - 40, (right + YARD.wall + WIDTH) / 2) };
        const beside = (toLeft: boolean): Point[] => [{ x: toLeft ? lane.left : lane.right, y: ROAD.bottom + 74 }, { x: toLeft ? ROAD.left + 46 : ROAD.right - 26, y: ROAD.bottom }];
        const way: Point[] = [at];
        if (side === 'top') way.push({ x: at.x, y: ROAD.bottom });
        else if (side === 'bottom') {
            const toLeft = at.x < WIDTH / 2;
            way.push({ x: at.x, y: bottom + YARD.wall + long + 6 }, { x: toLeft ? lane.left : lane.right, y: bottom + YARD.wall + 40 }, ...beside(toLeft));
        } else way.push({ x: side === 'left' ? lane.left : lane.right, y: at.y }, ...beside(side === 'left'));
        const turn = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[one.look.facing];
        one.picture.destroy();
        this.parked.delete(truck);
        this.road.enter(truck, one.look, way, turn);
    }

    private showHeld(picked: number): void {
        this.glow.clear();
        const one = this.parked.get(picked);
        const shown = !!one && !this.panel;
        this.go.setVisible(shown && !this.drag?.moved && this.rules.actions().some((action) => action.type === 'drive'));
        if (!one || !shown) return;
        const [across, down] = this.span(picked);
        const { x, y } = one.picture;
        this.glow.fillStyle(0x000000, 0.25).fillRoundedRect(x - (across * this.cell) / 2, y - (down * this.cell) / 2 + 12, across * this.cell, down * this.cell, 16);
        this.glow.lineStyle(7, 0xffffff).strokeRoundedRect(x - (across * this.cell) / 2 - 3, y - (down * this.cell) / 2 - 3, across * this.cell + 6, down * this.cell + 6, 16);
        this.go.setPosition(x, y - (down * this.cell) / 2 - 20);
    }

    // ---- the first taps

    /** A hand that drags a truck along this way out through its gate, again and again. null: the player knows how. */
    guide(out: Extract<GameEvent, { type: 'drove' }> | null, text = 'Drag a truck out through a gate'): void {
        this.guideHand?.destroy();
        this.tip?.destroy();
        this.guideHand = this.tip = undefined;
        if (!out) return;
        const [across, down] = this.span(out.truck);
        const way = out.path.map(({ x, y }) => ({ x: this.left + (x + across / 2) * this.cell, y: this.top + (y + down / 2) * this.cell }));
        const last = way[way.length - 1];
        const { side } = this.level.gates[out.gate];
        const far = this.cell * 1.2;
        way.push({ x: last.x + (side === 'left' ? -far : side === 'right' ? far : 0), y: last.y + (side === 'top' ? -far : side === 'bottom' ? far : 0) });
        const pen = this.scene.add.graphics();
        pen.fillStyle(0xffffff).lineStyle(6, INK);
        pen.fillRoundedRect(-14, 0, 28, 66, 14).strokeRoundedRect(-14, 0, 28, 66, 14).fillRoundedRect(-24, 44, 72, 62, 22).strokeRoundedRect(-24, 44, 72, 62, 22).fillRect(-10, 40, 20, 24);
        this.guideHand = this.scene.add.container(way[0].x, way[0].y, [pen]).setDepth(DEPTH.guide).setAngle(-14);
        this.scene.tweens.chain({ targets: this.guideHand, repeat: -1, repeatDelay: 500,
                                  tweens: way.map((point, i) => ({ x: point.x, y: point.y, duration: i === 0 ? 1 : 260, delay: i === 0 ? 350 : 0 })) });
        this.say(text);
    }

    /** One line in a plate below the yard. */
    say(text: string, forMs = 0): void {
        this.tip?.destroy();
        const words = label(this.scene, 0, 0, text, 34);
        this.tip = this.scene.add.container(WIDTH / 2, HEIGHT - 96, [box(this.scene.add.graphics(), 0, 0, words.width + 64, 78, 26, PALETTE.cream, INK, 5), words]).setDepth(DEPTH.guide);
        const tip = this.tip;
        if (forMs > 0) this.scene.time.delayedCall(forMs, () => tip.destroy());
    }

    // ---- what never moves

    private ground(index: number): void {
        const look = GROUNDS[index % GROUNDS.length];
        const pen = this.scene.add.graphics().setDepth(DEPTH.ground);
        pen.fillStyle(look.fill).fillRect(0, 0, WIDTH, HEIGHT).fillStyle(look.stripe);
        for (let x = 0; x < WIDTH; x += 156) pen.fillRect(x, 0, 78, HEIGHT);
        pen.lineStyle(4, look.mark);
        for (let i = 0; i < 120; i++) {
            const x = (i * 211 + 37) % WIDTH;
            const y = (i * 347 + 61) % HEIGHT;
            pen.beginPath().moveTo(x - 7, y - 7).lineTo(x, y).lineTo(x + 7, y - 9).strokePath();
        }
    }

    private frame(): void {
        const { x, y } = SAND;
        const { width, height } = this.sand;
        const pen = this.scene.add.graphics().setDepth(DEPTH.sand - 1);
        pen.fillStyle(INK).fillRoundedRect(x - 17, y - 17, width + 34, height + 18, 10).fillStyle(0xffffff).fillRoundedRect(x - 12, y - 12, width + 24, height + 12, 6);
    }

    private roadPicture(): void {
        const pen = this.scene.add.graphics().setDepth(DEPTH.road);
        const { left, right, top, bottom, width } = ROAD;
        const middle = (top + bottom) / 2;
        const radius = (bottom - top) / 2;
        const strip = (wide: number, colour: number) => {
            pen.lineStyle(wide, colour).beginPath().moveTo(left, top).lineTo(right, top).arc(right, middle, radius, -Math.PI / 2, Math.PI / 2).lineTo(left, bottom).arc(left, middle, radius, Math.PI / 2, Math.PI * 1.5).strokePath();
            pen.lineBetween(right, top, WIDTH + 20, top);
        };
        strip(width + 14, PALETTE.roadEdge);
        strip(width + 4, 0xffffff);
        strip(width - 2, PALETTE.road);
        for (let i = 0; i < 12; i++) pen.fillStyle(i % 2 ? 0xffffff : INK).fillRect(left - 2 + Math.floor(i / 6) * 9, top - 28 + (i % 6) * 9 + (i > 5 ? (i % 2 ? -9 : 9) : 0) * 0, 9, 9);
        const arrow = (x: number, y: number, way: number) => pen.fillStyle(PALETTE.roadEdge).fillRect(x - way * 16 - 8, y - 4, 20, 8).fillTriangle(x + way * 16, y, x - way * 4, y - 13, x - way * 4, y + 13);
        arrow(WIDTH - 34, top, 1);
        arrow(260, bottom, -1);
        arrow(520, bottom, -1);
    }

    private yard(): void {
        const pen = this.scene.add.graphics().setDepth(DEPTH.yard);
        const { width, height } = this.level.yard;
        const [wide, high] = [width * this.cell, height * this.cell];
        const { wall } = YARD;
        const [x, y] = [this.left, this.top];
        pen.fillStyle(0x000000, 0.14).fillRoundedRect(x - wall - 4, y - wall + 10, wide + wall * 2 + 8, high + wall * 2 + 8, 12);
        pen.fillStyle(INK).fillRoundedRect(x - wall - 4, y - wall - 4, wide + wall * 2 + 8, high + wall * 2 + 8, 10);
        pen.fillStyle(PALETTE.wall).fillRect(x - wall, y - wall, wide + wall * 2, high + wall * 2);
        pen.fillStyle(PALETTE.wallEdge);
        for (const [cx, cy] of [[x - wall, y - wall], [x + wide, y - wall], [x - wall, y + high], [x + wide, y + high]]) pen.fillRect(cx, cy, wall, wall);
        pen.fillRect(x - 4, y - 4, wide + 8, high + 8);
        pen.fillStyle(PALETTE.floor).fillRect(x, y, wide, high).lineStyle(2, PALETTE.floorLine);
        for (let i = 1; i < width; i++) pen.lineBetween(x + i * this.cell, y, x + i * this.cell, y + high);
        for (let i = 1; i < height; i++) pen.lineBetween(x, y + i * this.cell, x + wide, y + i * this.cell);
        for (const { side, from, size } of this.level.gates) {
            const [start, long] = [from * this.cell, size * this.cell];
            const flat = side === 'top' || side === 'bottom';
            const gx = flat ? x + start : side === 'left' ? x - wall - 6 : x + wide;
            const gy = flat ? (side === 'top' ? y - wall - 6 : y + high) : y + start;
            pen.fillStyle(PALETTE.gate).fillRect(gx, gy, flat ? long : wall + 6, flat ? wall + 6 : long);
            const [mx, my] = [gx + (flat ? long : wall + 6) / 2, gy + (flat ? wall + 6 : long) / 2];
            const out = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[side];
            pen.fillStyle(0xffffff).fillTriangle(mx + out[0] * 9, my + out[1] * 9, mx - out[0] * 7 + out[1] * 14, my - out[1] * 7 + out[0] * 14, mx - out[0] * 7 - out[1] * 14, my - out[1] * 7 - out[0] * 14);
        }
    }
}
