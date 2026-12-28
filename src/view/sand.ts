import * as Phaser from 'phaser';
import { Heap } from '../core/heap';
import { COLOURS, DEPTH, SAND } from './look';

/** Every grain is drawn as so many by so many small dots, each a little lighter or darker. */
const DOTS = 2;

/** colour: its letter. shade: the number that gives it its own light. */
interface Grain {
    colour: string;
    shade: number;
}

/** The picture of sand. It takes away what the rules say a truck took; the rest flows by the same rule as theirs (core/heap.ts). */
export class SandView {
    readonly width: number;
    readonly height: number;
    private readonly heap: Heap<Grain>;
    private readonly texture: Phaser.Textures.CanvasTexture;
    private readonly dots: ImageData;

    constructor(scene: Phaser.Scene, sand: string[]) {
        const rows = Math.max(...sand.map((column) => column.length));
        this.heap = new Heap(sand.map((column, x) => [...column].map((colour, y) => ({ colour, shade: (x * 7919 + y * 104729 + ((x * y) % 97) * 31) % 1009 }))));
        this.width = sand.length * SAND.grain;
        this.height = rows * SAND.grain;
        if (scene.textures.exists('sand')) scene.textures.remove('sand');
        this.texture = scene.textures.createCanvas('sand', sand.length * DOTS, rows * DOTS)!;
        this.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
        this.dots = this.texture.context.createImageData(sand.length * DOTS, rows * DOTS);
        scene.add.image(SAND.x, SAND.y, 'sand').setOrigin(0).setDisplaySize(this.width, this.height).setDepth(DEPTH.sand);
        this.draw();
    }

    columnX(column: number): number {
        return SAND.x + (column + 0.5) * SAND.grain;
    }

    get bottom(): number {
        return SAND.y + this.height;
    }

    /** What is shown, written as the rules write it. */
    shown(): string[] {
        return this.heap.columns.map((column) => column.map((grain) => grain.colour).join(''));
    }

    /** One bite of a truck: a grain from the bottom of each of these columns, then the slopes slide. */
    take(columns: number[]): void {
        for (const column of columns) this.heap.take(column);
        this.heap.settle(columns);
        this.draw();
    }

    private draw(): void {
        const { data, width, height } = this.dots;
        // Where sand is gone: the pale back of the frame.
        for (let i = 0; i < data.length; i += 4) {
            data[i] = 200;
            data[i + 1] = 205;
            data[i + 2] = 230;
            data[i + 3] = 255;
        }
        this.heap.columns.forEach((column, x) => column.forEach(({ colour, shade }, row) => {
            const base = COLOURS[colour].sand;
            for (let dot = 0; dot < DOTS * DOTS; dot++) {
                const y = height - 1 - (row * DOTS + Math.floor(dot / DOTS));
                if (y < 0) continue;
                const at = (y * width + x * DOTS + (dot % DOTS)) * 4;
                const light = (((shade * (dot + 3) * 37) % 101) - 50) * 0.32 + ((shade % 5) - 2) * 3;
                data[at] = Phaser.Math.Clamp(((base >> 16) & 255) + light, 0, 255);
                data[at + 1] = Phaser.Math.Clamp(((base >> 8) & 255) + light, 0, 255);
                data[at + 2] = Phaser.Math.Clamp((base & 255) + light, 0, 255);
            }
        }));
        this.texture.context.putImageData(this.dots, 0, 0);
        this.texture.refresh();
    }
}
