import * as Phaser from 'phaser';
import type { GameEvent, Truck } from '../core/game';
import { label } from './button';
import { COLOURS, DEPTH, MOTION, ROAD, SAND, WIDTH } from './look';
import type { SandView } from './sand';
import { SOUND } from './sound';
import { CELL, heap, truckPicture } from './truck';

type Point = { x: number; y: number };
type Pass = Extract<GameEvent, { type: 'scooped' }> & { last: boolean };

const RADIUS = (ROAD.bottom - ROAD.top) / 2;
const STRAIGHT = ROAD.right - ROAD.left;
const HALF_TURN = Math.PI * RADIUS;
const LOOP = 2 * STRAIGHT + 2 * HALF_TURN;
const SCALE = ROAD.truck / CELL;
const SPACE = 12;

/** Where a truck is after so many points of the loop, and which way it looks. 0: under the left end of the picture. */
function onLoop(at: number): Point & { turn: number } {
    const s = ((at % LOOP) + LOOP) % LOOP;
    const middle = (ROAD.top + ROAD.bottom) / 2;
    if (s < STRAIGHT) return { x: ROAD.left + s, y: ROAD.top, turn: 0 };
    if (s < STRAIGHT + HALF_TURN) {
        const turn = (s - STRAIGHT) / RADIUS;
        return { x: ROAD.right + Math.sin(turn) * RADIUS, y: middle - Math.cos(turn) * RADIUS, turn };
    }
    if (s < 2 * STRAIGHT + HALF_TURN) return { x: ROAD.right - (s - STRAIGHT - HALF_TURN), y: ROAD.bottom, turn: Math.PI };
    const turn = (s - 2 * STRAIGHT - HALF_TURN) / RADIUS;
    return { x: ROAD.left - Math.sin(turn) * RADIUS, y: middle + Math.cos(turn) * RADIUS, turn: Math.PI + turn };
}

/** The place of the lower straight below this point. */
const joinAt = (x: number) => STRAIGHT + HALF_TURN + (ROAD.right - Phaser.Math.Clamp(x, ROAD.left, ROAD.right));

interface Driver {
    truck: number;
    look: Truck;
    body: Phaser.GameObjects.Container;
    picture: Phaser.GameObjects.Image;
    heap: Phaser.GameObjects.Graphics;
    percent: Phaser.GameObjects.Text;
    load: number;
    state: 'coming' | 'waiting' | 'round' | 'leaving';
    /** Still to drive before the loop. */
    way: Point[];
    at: number;
    turn: number;
    pass?: Pass;
    next: number;
}

/** The trucks on the road. The rules have settled long ago who takes what; here it is shown, in the same order. */
export class RoadView {
    private readonly drivers: Driver[] = [];
    private readonly passes: Pass[] = [];
    private readonly flying: { from: Point; to: Driver; colour: number; age: number; side: number }[] = [];
    private readonly grains: Phaser.GameObjects.Graphics;

    constructor(private readonly scene: Phaser.Scene, private readonly sand: SandView) {
        this.grains = scene.add.graphics().setDepth(DEPTH.grains);
    }

    /** Trucks one sees on the road that are not on their way out. */
    get count(): number {
        return this.drivers.filter((driver) => driver.state !== 'leaving').length;
    }

    /** Everything the rules said has been shown. Trucks that wait for their colour go on driving round. */
    get quiet(): boolean {
        return this.passes.length === 0 && this.flying.length === 0 && this.drivers.every((driver) => driver.state === 'round' && !driver.pass);
    }

    /** A truck has come out of the yard at the first point of `way`; the last one lies on the lower straight. */
    enter(truck: number, look: Truck, way: Point[], turn: number): void {
        const body = this.scene.add.container(way[0].x, way[0].y).setDepth(DEPTH.driving).setScale(SCALE);
        const picture = this.scene.add.image(0, 0, truckPicture(this.scene, look.colour, look.size, 'right'));
        const load = this.scene.add.graphics();
        const percent = label(this.scene, heap(look.size).x, 0, '', 38, '#ffffff', { stroke: '#2a2440', strokeThickness: 9 });
        body.add([picture, load, percent]);
        this.drivers.push({ truck, look, body, picture, heap: load, percent, load: 0, state: 'coming', way: way.slice(1), at: joinAt(way[way.length - 1].x), turn, next: 0 });
        this.pose(this.drivers[this.drivers.length - 1]);
    }

    /** What the rules say the trucks scoop, in order. */
    scoop(events: GameEvent[]): void {
        events.forEach((event) => {
            if (event.type === 'scooped') this.passes.push({ ...event, last: false });
            else if (event.type === 'full') [...this.passes].reverse().find((pass) => pass.truck === event.truck)!.last = true;
        });
    }

    update(seconds: number): void {
        const hurry = Math.min(MOTION.hurryMost, 1 + this.passes.length * MOTION.hurryPerPass);
        const step = MOTION.roadSpeed * hurry * seconds;
        const round = this.drivers.filter((driver) => driver.state === 'round');
        const crowded = this.drivers.length > 7;
        const before = new Map(round.map((driver) => [driver, driver.at]));
        for (const driver of [...this.drivers]) {
            if (driver.state === 'coming') this.come(driver, step);
            else if (driver.state === 'waiting') {
                const clear = round.every((other) => {
                    const apart = Math.abs(((driver.at - before.get(other)! + LOOP * 1.5) % LOOP) - LOOP / 2);
                    return apart > this.room(driver, other);
                });
                if (clear || crowded) driver.state = 'round';
            } else if (driver.state === 'leaving') {
                driver.body.x += step * 1.15;
                if (driver.body.x > WIDTH + 120) this.remove(driver);
            } else {
                const blocked = !crowded && round.some((other) => {
                    if (other === driver) return false;
                    const ahead = (((before.get(other)! - before.get(driver)!) % LOOP) + LOOP) % LOOP;
                    return ahead > 0 && ahead < this.room(driver, other) + step;
                });
                if (!blocked) this.goRound(driver, step);
            }
            if (this.drivers.includes(driver)) this.pose(driver);
        }
        this.fly(seconds);
    }

    private room(one: Driver, other: Driver): number {
        return ((one.look.size + other.look.size) * ROAD.truck) / 2 + SPACE;
    }

    private come(driver: Driver, step: number): void {
        for (let left = step * 0.9; left > 0 && driver.way.length > 0; ) {
            const to = driver.way[0];
            const far = Math.hypot(to.x - driver.body.x, to.y - driver.body.y);
            const wanted = Math.atan2(to.y - driver.body.y, to.x - driver.body.x);
            if (far > 2) driver.turn = Phaser.Math.Angle.RotateTo(driver.turn, wanted, step * 0.022);
            if (far > left) {
                driver.body.x += ((to.x - driver.body.x) * left) / far;
                driver.body.y += ((to.y - driver.body.y) * left) / far;
                return;
            }
            driver.body.setPosition(to.x, to.y);
            driver.way.shift();
            left -= far;
        }
        if (driver.way.length === 0) driver.state = 'waiting';
    }

    private goRound(driver: Driver, step: number): void {
        const was = driver.at % LOOP;
        driver.at = was + step;
        if (driver.at >= LOOP) {
            driver.at -= LOOP;
            // Under the left end of the picture: is it this truck's turn to take something?
            if (this.passes[0]?.truck === driver.truck) {
                driver.pass = this.passes.shift();
                driver.next = 0;
            }
        }
        const pass = driver.pass;
        if (!pass) return;
        const columns = this.sand.width / SAND.grain;
        while (driver.next < pass.columns.length && driver.at >= ((pass.columns[driver.next] + 0.5) / columns) * STRAIGHT) {
            this.take(driver, pass.columns[driver.next], pass.counts[driver.next]);
            driver.next++;
        }
        if (driver.at < STRAIGHT) return;
        driver.pass = undefined;
        if (!pass.last) return;
        driver.state = 'leaving';
        driver.body.setPosition(ROAD.left + driver.at, ROAD.top);
        driver.turn = 0;
        driver.percent.setText('✓').setColor('#8dff6a');
        SOUND.full();
    }

    private take(driver: Driver, column: number, count: number): void {
        this.sand.take(column, count);
        driver.load += count;
        const colour = COLOURS[driver.look.colour].sand;
        for (let i = 0; i < Math.min(3, count); i++) {
            this.flying.push({ from: { x: this.sand.columnX(column) + (i - 1) * 3, y: this.sand.bottom - 4 - i * 9 }, to: driver, colour, age: -i * 0.02, side: ((column * 13 + i * 7) % 9) - 4 });
        }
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

    private pose(driver: Driver): void {
        if (driver.state === 'round') {
            const { x, y, turn } = onLoop(driver.at);
            driver.body.setPosition(x, y);
            driver.turn = Phaser.Math.Angle.RotateTo(driver.turn, turn, 0.35);
        }
        // Driving left, the truck is turned over instead of standing on its head.
        const over = Math.cos(driver.turn) < -0.01;
        driver.body.setRotation(over ? driver.turn - Math.PI : driver.turn).setScale(over ? -SCALE : SCALE, SCALE);
        if (over) driver.body.setRotation(driver.turn + Math.PI);
        driver.percent.setScale(over ? -1 : 1, 1);
    }

    private remove(driver: Driver): void {
        this.drivers.splice(this.drivers.indexOf(driver), 1);
        driver.body.destroy();
        for (let i = this.flying.length - 1; i >= 0; i--) if (this.flying[i].to === driver) this.flying.splice(i, 1);
    }
}
