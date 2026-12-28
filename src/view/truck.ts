import * as Phaser from 'phaser';
import type { Truck } from '../core/game';
import { COLOURS } from './look';

/** Pixels of one cell in the drawn trucks; the screen shows them smaller. */
export const CELL = 96;
const LINE = 6;
const INK = '#2a2440';

type Pen = CanvasRenderingContext2D;

function round(pen: Pen, x: number, y: number, width: number, height: number, corner: number | number[], fill: string, line = LINE): void {
    pen.beginPath();
    pen.roundRect(x, y, width, height, corner);
    pen.fillStyle = fill;
    pen.fill();
    if (line === 0) return;
    pen.lineWidth = line;
    pen.strokeStyle = INK;
    pen.stroke();
}

function eye(pen: Pen, x: number, y: number, wide: number, high: number, lookX: number, lookY: number): void {
    pen.beginPath();
    pen.ellipse(x, y, wide, high, 0, 0, Math.PI * 2);
    pen.fillStyle = '#ffffff';
    pen.fill();
    pen.lineWidth = 4;
    pen.strokeStyle = INK;
    pen.stroke();
    pen.beginPath();
    pen.ellipse(x + lookX, y + lookY, wide * 0.5, high * 0.5, 0, 0, Math.PI * 2);
    pen.fillStyle = INK;
    pen.fill();
}

/** The open load box: rim, dark inside, light from above. */
function loadBox(pen: Pen, x: number, y: number, width: number, height: number, look: (typeof COLOURS)[string]): void {
    round(pen, x, y, width, height, 9, look.cab);
    round(pen, x + 9, y + 9, width - 18, height - 18, 5, look.box, 4);
    pen.fillStyle = look.deep;
    pen.fillRect(x + 12, y + 12, width - 24, 11);
    pen.fillRect(x + 12, y + 12, 7, height - 24);
}

function wheel(pen: Pen, x: number, y: number, width: number, height: number): void {
    round(pen, x - width / 2, y - height / 2, width, height, 6, '#3a3654', 0);
}

/** Seen from above, looking to the right. */
function across(pen: Pen, size: number, look: (typeof COLOURS)[string]): void {
    const long = size * CELL;
    const cab = long - CELL * 0.86;
    for (const x of [CELL * 0.35, cab - CELL * 0.28, long - CELL * 0.36]) {
        wheel(pen, x, 11, 30, 14);
        wheel(pen, x, CELL - 9, 30, 16);
    }
    round(pen, cab - 14, CELL / 2 - 10, 24, 20, 2, INK, 0);
    loadBox(pen, 5, 9, cab - 9, CELL - 20, look);
    // Bonnet, then the cab on it with its window and two eyes looking ahead.
    round(pen, cab + 26, 15, CELL * 0.86 - 32, CELL - 32, [6, 20, 20, 6], look.box);
    round(pen, cab + 4, 11, CELL * 0.52, CELL - 24, 13, look.cab);
    pen.fillStyle = 'rgba(255,255,255,0.45)';
    pen.fillRect(cab + 14, 20, 7, CELL - 42);
    round(pen, cab + CELL * 0.4, 18, 17, CELL - 38, 6, '#26345e', 4);
    eye(pen, cab + CELL * 0.55, CELL * 0.34, 12, 14, 4, 0);
    eye(pen, cab + CELL * 0.55, CELL * 0.66, 12, 14, 4, 0);
}

/** Seen from above, looking down the screen, or up. */
function along(pen: Pen, size: number, look: (typeof COLOURS)[string], down: boolean): void {
    const long = size * CELL;
    const cab = down ? long - CELL * 0.86 : 0;
    const rear = down ? 5 : CELL * 0.86 + 4;
    for (const y of [down ? CELL * 0.35 : long - CELL * 0.35, down ? cab - CELL * 0.22 : CELL * 1.1, down ? long - CELL * 0.4 : CELL * 0.4]) {
        wheel(pen, 10, y, 14, 30);
        wheel(pen, CELL - 10, y, 14, 30);
    }
    round(pen, CELL / 2 - 10, down ? cab - 12 : CELL * 0.8, 20, 24, 2, INK, 0);
    loadBox(pen, 10, rear, CELL - 20, long - CELL * 0.86 - 9, look);
    if (down) {
        round(pen, 14, cab + 26, CELL - 28, CELL * 0.86 - 32, [6, 6, 20, 20], look.box);
        round(pen, 11, cab + 4, CELL - 22, CELL * 0.52, 13, look.cab);
        pen.fillStyle = 'rgba(255,255,255,0.45)';
        pen.fillRect(20, cab + 13, CELL - 40, 7);
        round(pen, 18, cab + CELL * 0.4, CELL - 36, 17, 6, '#26345e', 4);
        eye(pen, CELL * 0.34, cab + CELL * 0.55, 14, 13, 0, 4);
        eye(pen, CELL * 0.66, cab + CELL * 0.55, 14, 13, 0, 4);
        return;
    }
    round(pen, 14, 5, CELL - 28, CELL * 0.6, [20, 20, 6, 6], look.box);
    eye(pen, CELL * 0.34, CELL * 0.27, 13, 13, 0, -5);
    eye(pen, CELL * 0.66, CELL * 0.27, 13, 13, 0, -5);
    round(pen, 11, CELL * 0.3, CELL - 22, CELL * 0.52, 13, look.cab);
    pen.fillStyle = 'rgba(255,255,255,0.45)';
    pen.fillRect(20, CELL * 0.3 + 10, CELL - 40, 7);
}

/** The picture of a truck, drawn once and kept. A truck looking left is the one looking right, turned over by `flipX`. */
export function truckPicture(scene: Phaser.Scene, colour: string, size: number, facing: Truck['facing']): string {
    const way = facing === 'left' ? 'right' : facing;
    const key = `truck-${colour}-${size}-${way}`;
    if (scene.textures.exists(key)) return key;
    const [width, height] = way === 'right' ? [size * CELL, CELL] : [CELL, size * CELL];
    const canvas = scene.textures.createCanvas(key, width, height)!;
    if (way === 'right') across(canvas.context, size, COLOURS[colour]);
    else along(canvas.context, size, COLOURS[colour], way === 'down');
    canvas.refresh();
    return key;
}

/** The heap of sand in a truck looking right: its middle, measured from the truck's, and its size when full. */
export const heap = (size: number) => ({ x: -CELL * 0.43 - 2, width: size * CELL - CELL * 0.86 - 30, height: CELL - 42 });
