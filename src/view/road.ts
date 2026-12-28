import * as Phaser from 'phaser';
import type { GameEvent, Truck, TruckState } from '../core/game';
import { TUNING } from '../core/tuning';
import { label } from './button';
import { COLOURS, DEPTH, MOTION, ROAD, SAND, WIDTH } from './look';
import type { SandView } from './sand';
import { SOUND } from './sound';
import { CELL, heap, truckPicture } from './truck';

type Point = { x: number; y: number };

const RADIUS = (ROAD.bottom - ROAD.top) / 2;
const MIDDLE = (ROAD.top + ROAD.bottom) / 2;
const SCALE = ROAD.truck / CELL;
/** Points on the screen for one tenth of a column, the measure the rules use for the road. */
const TENTH = SAND.grain / 10;
/** Where the drawn straight begins and ends, in that measure. The bends are drawn a little below the ends of the picture. */
const BEGIN = (ROAD.left - SAND.x) / TENTH;
const END = (ROAD.right - SAND.x) / TENTH;
const HALF = TUNING.loop / 2;

/** Where the rules' place on the loop is on the screen, and which way a truck looks there. */
export function onLoop(at: number): Point & { turn: number } {
    const s = ((at % TUNING.loop) + TUNING.loop) % TUNING.loop;
    if (s >= BEGIN && s <= END) return { x: SAND.x + s * TENTH, y: ROAD.top, turn: 0 };
    if (s > END && s < HALF + BEGIN) {
        const turn = ((s - END) / (HALF + BEGIN - END)) * Math.PI;
        return { x: ROAD.right + Math.sin(turn) * RADIUS, y: MIDDLE - Math.cos(turn) * RADIUS, turn };
    }
    if (s >= HALF + BEGIN && s <= HALF + END) return { x: ROAD.right - (s - HALF - BEGIN) * TENTH, y: ROAD.bottom, turn: Math.PI };
    const past = s > HALF ? s - HALF - END : s + HALF - END;
    const turn = (past / (HALF + BEGIN - END)) * Math.PI;
    return { x: ROAD.left - Math.sin(turn) * RADIUS, y: MIDDLE + Math.cos(turn) * RADIUS, turn: Math.PI + turn };
}

interface Driver {
    truck: number;
    look: Truck;
    body: Phaser.GameObjects.Container;
    heap: Phaser.GameObjects.Graphics;
    percent: Phaser.GameObjects.Text;
    load: number;
    /** From the gate to the road, its length, and how many steps were left when it set out. */
    way: Point[];
    long: number;
    steps: number;
    leaving: boolean;
    turn: number;
    was: { at: number; coming: number };
    now: { at: number; coming: number };
}

/** The trucks on the road. Where they are and what they scoop is the rules' word, step by step; between two steps they glide. */
export class RoadView {
    private readonly drivers = new Map<number, Driver>();
    private readonly flying: { from: Point; to: Driver; colour: number; age: number; side: number }[] = [];
    private readonly grains: Phaser.GameObjects.Graphics;

    constructor(private readonly scene: Phaser.Scene, private readonly sand: SandView) {
        this.grains = scene.add.graphics().setDepth(DEPTH.grains);
    }

    /** No grain is in the air and nobody is on the way out. Trucks that only drive round do not count. */
    get quiet(): boolean {
        return this.flying.length === 0 && [...this.drivers.values()].every((driver) => !driver.leaving);
    }

    /** A truck has come out of the yard at the first point of `way`; from its last point it goes to its place on the road. */
    enter(truck: number, look: Truck, way: Point[], turn: number, state: TruckState): void {
        const body = this.scene.add.container(way[0].x, way[0].y).setDepth(DEPTH.driving).setScale(SCALE);
        const load = this.scene.add.graphics();
        const percent = label(this.scene, heap(look.size).x, 0, '', 38, '#ffffff', { stroke: '#2a2440', strokeThickness: 9 });
        body.add([this.scene.add.image(0, 0, truckPicture(this.scene, look.colour, look.size, 'right')), load, percent]);
        const all = [...way, onLoop(state.at)];
        const long = all.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - all[i].x, point.y - all[i].y), 0);
        const place = { at: state.at, coming: state.coming };
        this.drivers.set(truck, { truck, look, body, heap: load, percent, load: 0, way: all, long, steps: Math.max(1, state.coming), leaving: false, turn, was: place, now: place });
    }

    /** The rules have made one step. */
    step(events: GameEvent[], trucks: TruckState[]): void {
        for (const driver of this.drivers.values()) {
            driver.was = driver.now;
            driver.now = { at: trucks[driver.truck].at, coming: trucks[driver.truck].coming };
        }
        for (const event of events) {
            if (event.type === 'scooped') this.take(event.truck, event.columns);
            else if (event.type === 'full') this.full(event.truck);
        }
    }

    /** between: how much of the time to the next step has gone, 0 to 1. */
    update(seconds: number, between: number): void {
        for (const driver of [...this.drivers.values()]) {
            if (driver.leaving) this.drive(driver, seconds);
            else if (driver.was.coming > 0) this.come(driver, seconds, between);
            else {
                const far = (driver.now.at - driver.was.at + TUNING.loop) % TUNING.loop;
                const { x, y, turn } = onLoop(driver.was.at + far * between);
                driver.body.setPosition(x, y);
                driver.turn = Phaser.Math.Angle.RotateTo(driver.turn, turn, seconds * 14);
            }
            this.pose(driver);
        }
        this.fly(seconds);
    }

    private come(driver: Driver, seconds: number, between: number): void {
        const left = driver.was.coming + (driver.now.coming - driver.was.coming) * between;
        let far = Phaser.Math.Clamp(1 - left / driver.steps, 0, 1) * driver.long;
        for (let i = 1; i < driver.way.length; i++) {
            const [from, to] = [driver.way[i - 1], driver.way[i]];
            const part = Math.hypot(to.x - from.x, to.y - from.y);
            if (far > part && i < driver.way.length - 1) {
                far -= part;
                continue;
            }
            const share = part === 0 ? 1 : Math.min(1, far / part);
            driver.body.setPosition(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share);
            if (part > 2) driver.turn = Phaser.Math.Angle.RotateTo(driver.turn, Math.atan2(to.y - from.y, to.x - from.x), seconds * 14);
            return;
        }
    }

    private drive(driver: Driver, seconds: number): void {
        const { body } = driver;
        const step = MOTION.leaveSpeed * seconds;
        body.x += step;
        body.y += Phaser.Math.Clamp(ROAD.top - body.y, -step, step);
        driver.turn = Phaser.Math.Angle.RotateTo(driver.turn, 0, seconds * 10);
        if (body.x < WIDTH + 130) return;
        this.drivers.delete(driver.truck);
        for (let i = this.flying.length - 1; i >= 0; i--) if (this.flying[i].to === driver) this.flying.splice(i, 1);
        body.destroy();
    }

    private take(truck: number, columns: number[]): void {
        this.sand.take(columns);
        const driver = this.drivers.get(truck);
        if (!driver) return;
        driver.load += columns.length;
        const colour = COLOURS[driver.look.colour].sand;
        columns.forEach((column, i) => this.flying.push({ from: { x: this.sand.columnX(column), y: this.sand.bottom - 3 }, to: driver, colour, age: -((i * 7) % 5) * 0.012, side: ((column * 13 + i * 7) % 9) - 4 }));
        SOUND.grain();
        const share = driver.load / driver.look.holds;
        const { x, width, height } = heap(driver.look.size);
        const wide = width * Math.min(1, 0.35 + share * 0.65);
        const high = height * Math.min(1, 0.35 + share * 0.65);
        driver.heap.clear().fillStyle(Phaser.Display.Color.IntegerToColor(colour).darken(14).color).fillEllipse(x, 3, wide, high)
            .fillStyle(Phaser.Display.Color.HexStringToColor(COLOURS[driver.look.colour].cab).color).fillEllipse(x, -3, wide * 0.92, high * 0.84)
            .fillStyle(0xffffff, 0.28).fillEllipse(x - wide * 0.14, -high * 0.2, wide * 0.35, high * 0.22);
        driver.percent.setText(`${Math.min(100, Math.floor(share * 100))}%`);
    }

    private full(truck: number): void {
        const driver = this.drivers.get(truck);
        if (!driver) return;
        driver.leaving = true;
        driver.percent.setText('✓').setColor('#8dff6a');
        SOUND.full();
    }

    private fly(seconds: number): void {
        this.grains.clear();
        for (let i = this.flying.length - 1; i >= 0; i--) {
            const grain = this.flying[i];
            grain.age += seconds;
            const done = Phaser.Math.Clamp((grain.age * 1000) / MOTION.grainFlyMs, 0, 1);
            if (done >= 1) {
                this.flying.splice(i, 1);
                continue;
            }
            const x = grain.from.x + (grain.to.body.x + grain.side * 3 - grain.from.x) * done;
            const y = grain.from.y + (grain.to.body.y - grain.from.y) * done * done;
            this.grains.fillStyle(grain.colour).fillRect(x - 4, y - 4, 8, 8);
        }
    }

    /** Driving left, the truck is turned over instead of standing on its head. */
    private pose({ body, turn, percent }: Driver): void {
        const over = Math.cos(turn) < -0.01;
        body.setRotation(over ? turn + Math.PI : turn).setScale(over ? -SCALE : SCALE, SCALE);
        percent.setScale(over ? -1 : 1, 1);
    }
}
