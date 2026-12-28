import * as Phaser from 'phaser';
import { COLOURS, DEPTH, MOTION, SAND } from './look';

/** Every grain is drawn as so many by so many small dots, each a little lighter or darker. */
const DOTS = 2;

interface Column {
    /** From the bottom up: colour letter and the number that gives a grain its shade. */
    grains: { colour: string; shade: number }[];
    /** Empty rows below the lowest grain: what is still coming down. */
    gap: number;
    speed: number;
}

/** The picture of sand. It takes away what the rules say a truck took, and lets the rest come down. */
export class SandView {
    readonly width: number;
    readonly height: number;
    gone = 0;
    private readonly columns: Column[];
    private readonly rows: number;
    private readonly texture: Phaser.Textures.CanvasTexture;
    private readonly dots: ImageData;
    private dirty = true;

    constructor(scene: Phaser.Scene, sand: string[]) {
        this.rows = Math.max(...sand.map((column) => column.length));
        this.columns = sand.map((column, x) => ({ grains: [...column].map((colour, y) => ({ colour, shade: (x * 7919 + y * 104729 + ((x * y) % 97) * 31) % 1009 })), gap: 0, speed: 0 }));
        this.width = this.columns.length * SAND.grain;
        this.height = this.rows * SAND.grain;
        if (scene.textures.exists('sand')) scene.textures.remove('sand');
        this.texture = scene.textures.createCanvas('sand', this.columns.length * DOTS, this.rows * DOTS)!;
        this.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
        this.dots = this.texture.context.createImageData(this.columns.length * DOTS, this.rows * DOTS);
        scene.add.image(SAND.x, SAND.y, 'sand').setOrigin(0).setDisplaySize(this.width, this.height).setDepth(DEPTH.sand);
        this.draw();
    }

    get settled(): boolean {
        return this.columns.every((column) => column.gap === 0 || column.grains.length === 0);
    }

    columnX(column: number): number {
        return SAND.x + (column + 0.5) * SAND.grain;
    }

    get bottom(): number {
        return SAND.y + this.height;
    }

    take(column: number, count: number): void {
        const from = this.columns[column];
        from.grains.splice(0, count);
        from.gap += count;
        this.gone += count;
        this.dirty = true;
    }

    update(seconds: number): void {
        for (const column of this.columns) {
            if (column.gap <= 0 || column.grains.length === 0) continue;
            column.speed += MOTION.sandFall * seconds;
            column.gap = Math.max(0, column.gap - column.speed * seconds);
            if (column.gap === 0) column.speed = 0;
            this.dirty = true;
        }
        if (this.dirty) this.draw();
    }

    private draw(): void {
        this.dirty = false;
        const { data, width, height } = this.dots;
        // Where sand is gone: the dark back of the frame.
        for (let i = 0; i < data.length; i += 4) {
            data[i] = 61;
            data[i + 1] = 56;
            data[i + 2] = 92;
            data[i + 3] = 255;
        }
        this.columns.forEach((column, x) => {
            const lift = Math.round(column.gap * DOTS);
            column.grains.forEach(({ colour, shade }, row) => {
                const base = COLOURS[colour].sand;
                for (let dot = 0; dot < DOTS * DOTS; dot++) {
                    const y = height - 1 - (row * DOTS + Math.floor(dot / DOTS) + lift);
                    if (y < 0) continue;
                    const at = (y * width + x * DOTS + (dot % DOTS)) * 4;
                    const light = (((shade * (dot + 3) * 37) % 101) - 50) * 0.32 + ((shade % 5) - 2) * 3;
                    data[at] = Phaser.Math.Clamp(((base >> 16) & 255) + light, 0, 255);
                    data[at + 1] = Phaser.Math.Clamp(((base >> 8) & 255) + light, 0, 255);
                    data[at + 2] = Phaser.Math.Clamp((base & 255) + light, 0, 255);
                }
            });
        });
        this.texture.context.putImageData(this.dots, 0, 0);
        this.texture.refresh();
    }
}
