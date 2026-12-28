import * as Phaser from 'phaser';
import type { Truck } from '../core/game';
import { COLOURS } from './look';

/** Pixels of one cell in the drawn trucks; the screen shows them smaller. */
export const CELL = 96;
/** The picture is so much bigger than the cells on every side: wheels and the box stand out a little. */
const PAD = 12;
/** The cab with its bonnet, along the truck. */
const CAB = 84;
const INK = '#231f3a';
const GLASS = '#223a86';

type Pen = CanvasRenderingContext2D;

interface Paint {
    /** Roof, body and bonnet, floor of the box, its shaded edge. */
    roof: string;
    body: string;
    floor: string;
    shade: string;
}

function paint(colour: string): Paint {
    const { cab, box, deep } = COLOURS[colour];
    const [a, b] = [cab, box].map((one) => Phaser.Display.Color.HexStringToColor(one));
    const mix = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, 42);
    return { roof: cab, body: Phaser.Display.Color.RGBToString(Math.round(mix.r), Math.round(mix.g), Math.round(mix.b)), floor: box, shade: deep };
}

function plate(pen: Pen, x: number, y: number, width: number, height: number, corner: number | number[], fill: string, line = 5): void {
    pen.beginPath();
    pen.roundRect(x, y, width, height, corner);
    pen.fillStyle = fill;
    pen.fill();
    if (line === 0) return;
    pen.lineWidth = line;
    pen.strokeStyle = INK;
    pen.stroke();
}

function oval(pen: Pen, x: number, y: number, wide: number, high: number, fill: string, line = 0): void {
    pen.beginPath();
    pen.ellipse(x, y, wide, high, 0, 0, Math.PI * 2);
    pen.fillStyle = fill;
    pen.fill();
    if (line === 0) return;
    pen.lineWidth = line;
    pen.strokeStyle = INK;
    pen.stroke();
}

function wheel(pen: Pen, x: number, y: number, hub: string): void {
    oval(pen, x, y, 17, 12, INK);
    oval(pen, x, y + 1, 11, 7.5, '#dfe3f0');
    oval(pen, x, y + 1, 5, 3.5, hub);
}

function shine(pen: Pen, x: number, y: number, width: number, height: number): void {
    plate(pen, x, y, width, height, 2, 'rgba(255,255,255,0.6)', 0);
}

/** The open box from above: a bright rim, a darker floor, shade under the far rim. */
function box(pen: Pen, x: number, y: number, width: number, height: number, look: Paint): void {
    plate(pen, x, y, width, height, 6, look.body);
    plate(pen, x + 7, y + 7, width - 14, height - 14, 3, look.floor, 0);
    pen.fillStyle = look.shade;
    pen.fillRect(x + 7, y + 7, width - 14, 8);
    pen.fillRect(x + 7, y + 7, 5, height - 14);
    pen.lineWidth = 2;
    pen.strokeStyle = look.shade;
    pen.strokeRect(x + 7, y + 7, width - 14, height - 14);
}

/** Looking to the right, seen from above and a little from the front: below the box one sees its side and the wheels. */
function across(pen: Pen, size: number, look: Paint): void {
    const long = size * CELL;
    const cab = long - CAB - 3;
    plate(pen, 3, 16, long - 6, 74, 10, INK, 0);
    // The side of the box, its lower edge, and the box standing higher than the cab.
    plate(pen, 5, 60, cab - 2, 26, [2, 2, 5, 5], look.body);
    pen.fillStyle = look.shade;
    pen.fillRect(9, 78, cab - 10, 4);
    box(pen, 5, 0, cab - 2, 73, look);
    // The cab: roof, side with its window, bonnet in front.
    plate(pen, cab + 4, 58, 60, 28, 4, look.body);
    plate(pen, cab + 48, 15, CAB - 50, 70, [6, 18, 13, 4], look.body);
    pen.fillStyle = look.shade;
    pen.fillRect(cab + 70, 76, 10, 4);
    oval(pen, cab + 77, 70, 3.5, 6, '#fff2b0', 2);
    pen.beginPath();
    pen.moveTo(cab + 42, 14);
    pen.lineTo(cab + 57, 20);
    pen.lineTo(cab + 57, 60);
    pen.lineTo(cab + 42, 68);
    pen.closePath();
    pen.fillStyle = GLASS;
    pen.fill();
    pen.lineWidth = 5;
    pen.strokeStyle = INK;
    pen.stroke();
    plate(pen, cab + 4, 11, 41, 55, 7, look.roof);
    shine(pen, cab + 11, 53, 20, 4);
    shine(pen, cab + 34, 53, 5, 4);
    plate(pen, cab + 10, 69, 32, 10, [2, 7, 2, 2], GLASS, 3);
    shine(pen, cab + 25, 72, 9, 3);
    for (const y of [28, 50]) {
        oval(pen, cab + 53, y, 9.5, 12, '#ffffff', 3);
        oval(pen, cab + 57, y + 1, 4.5, 6, INK);
        oval(pen, cab + 58, y - 2, 1.6, 2, '#ffffff');
    }
    for (const x of size > 2 ? [cab * 0.42, cab * 0.42 + 40, cab + 56] : [cab * 0.42, cab + 56]) wheel(pen, x, 89, look.roof);
}

/** Looking down the screen: the face is seen. */
function downward(pen: Pen, size: number, look: Paint): void {
    const long = size * CELL;
    const cab = long - CAB - 3;
    plate(pen, 6, 12, CELL - 12, long - 16, 10, INK, 0);
    for (const y of size > 2 ? [cab * 0.4, cab * 0.4 + 34] : [cab * 0.45]) for (const x of [4, CELL - 4]) plate(pen, x - 5, y, 10, 26, 4, INK, 0);
    // Tyres and mirrors beside the cab, then roof, glass with the eyes, bonnet, lights.
    for (const x of [6, CELL - 6]) plate(pen, x - 7, cab + 36, 14, 30, 5, INK, 0);
    plate(pen, 10, cab - 4, CELL - 20, 50, 6, look.roof);
    shine(pen, 22, cab + 8, 5, 24);
    shine(pen, 31, cab + 8, 3, 13);
    plate(pen, 9, cab + 50, CELL - 18, 32, [5, 5, 13, 13], look.body);
    plate(pen, 14, cab + 36, CELL - 28, 25, [5, 5, 9, 9], GLASS);
    for (const x of [36, 60]) {
        oval(pen, x, cab + 47, 12.5, 11.5, '#ffffff', 3);
        oval(pen, x + (x < 48 ? 3 : -3), cab + 49, 6, 6, INK);
        oval(pen, x + (x < 48 ? 5 : -1), cab + 46.5, 2, 2, '#ffffff');
    }
    pen.fillStyle = look.shade;
    pen.fillRect(28, cab + 70, 40, 3);
    for (const x of [20, CELL - 20]) oval(pen, x, cab + 76, 6, 3.5, '#fff2b0', 2);
    plate(pen, 42, cab + 75, 12, 5, 2, '#e8527a', 0);
    // The box stands higher and nearer: it hides the back of the roof.
    plate(pen, 5, cab - 12, CELL - 10, 12, [0, 0, 5, 5], look.body);
    box(pen, 5, -2, CELL - 10, cab - 2, look);
}

/** Looking up the screen: only the tops of the eyes are seen over the roof. */
function upward(pen: Pen, size: number, look: Paint): void {
    const long = size * CELL;
    plate(pen, 6, 10, CELL - 12, long - 14, 12, INK, 0);
    for (const x of [6, CELL - 6]) plate(pen, x - 7, 24, 14, 28, 5, INK, 0);
    for (const y of size > 2 ? [long - 90, long - 52] : [long - 56]) for (const x of [4, CELL - 4]) plate(pen, x - 5, y, 10, 26, 4, INK, 0);
    plate(pen, 9, 2, CELL - 18, 40, [15, 15, 5, 5], look.body);
    plate(pen, 14, 20, CELL - 28, 16, 5, GLASS);
    for (const x of [37, 59]) {
        oval(pen, x, 22, 11.5, 8, '#ffffff', 3);
        oval(pen, x, 18, 5, 3.5, INK);
    }
    plate(pen, 10, 28, CELL - 20, 54, 7, look.roof);
    shine(pen, 68, 38, 5, 24);
    shine(pen, 61, 38, 3, 13);
    // Box, then its back wall with two red lights.
    plate(pen, 5, long - 24, CELL - 10, 20, [0, 0, 5, 5], look.body);
    for (const x of [18, CELL - 18]) plate(pen, x - 7, long - 11, 14, 5, 2, '#ff4d5e', 0);
    box(pen, 5, 66, CELL - 10, long - 80, look);
}

/** The picture of a truck, drawn once and kept. A truck looking left is the one looking right, turned over by `flipX`. */
export function truckPicture(scene: Phaser.Scene, colour: string, size: number, facing: Truck['facing']): string {
    const way = facing === 'left' ? 'right' : facing;
    const key = `truck-${colour}-${size}-${way}`;
    if (scene.textures.exists(key)) return key;
    const [width, height] = way === 'right' ? [size * CELL, CELL] : [CELL, size * CELL];
    const canvas = scene.textures.createCanvas(key, width + 2 * PAD, height + 2 * PAD)!;
    const pen = canvas.context;
    pen.lineJoin = 'round';
    pen.translate(PAD, PAD);
    (way === 'right' ? across : way === 'down' ? downward : upward)(pen, size, paint(colour));
    canvas.refresh();
    return key;
}

/** The floor of the box of a truck looking right: its middle, measured from the truck's, and its size. */
export const floor = (size: number) => ({ x: (5 + size * CELL - CAB - 5) / 2 - (size * CELL) / 2, y: 36.5 - CELL / 2, width: size * CELL - CAB - 21, height: 57 });
