import * as Phaser from 'phaser';
import { LEVELS } from '../levels';
import { levelsDone } from '../progress';
import { box, button, label, star } from '../view/button';
import { COLOURS, GROUNDS, HEIGHT, INK, INK_TEXT, PALETTE, WIDTH } from '../view/look';
import { truckPicture } from '../view/truck';

/** The first screen: the name of the game and its levels, each with its picture. */
export class Levels extends Phaser.Scene {
    constructor() {
        super('Levels');
    }

    create(): void {
        const back = this.add.graphics().fillStyle(GROUNDS[1].fill).fillRect(0, 0, WIDTH, HEIGHT).fillStyle(GROUNDS[1].stripe);
        for (let x = 0; x < WIDTH; x += 156) back.fillRect(x, 0, 78, HEIGHT);
        const words = { stroke: INK_TEXT, strokeThickness: 18 };
        label(this, WIDTH / 2, 170, 'Sand Truck', 116, '#ffc61a', words);
        label(this, WIDTH / 2, 288, 'Jam', 116, '#ffffff', words);
        ['O', 'C', 'P'].forEach((colour, i) => this.add.image(150 + i * 240, 404, truckPicture(this, colour, 2, 'right')).setScale(0.82));

        const done = levelsDone();
        LEVELS.forEach(({ level }, index) => {
            const y = 600 + index * 316;
            const card = box(this.add.graphics(), WIDTH / 2, y, 660, 284, 36, PALETTE.cream, INK, 6);
            const grain = 3.6;
            const [left, top] = [94, y - 108];
            card.fillStyle(INK).fillRoundedRect(left - 8, top - 8, level.sand[0].length * grain + 16, level.sand.length * grain + 16, 8);
            level.sand.forEach((row, j) => [...row].forEach((letter, i) => card.fillStyle(COLOURS[letter].sand).fillRect(left + i * grain, top + j * grain, grain + 0.5, grain + 0.5)));
            label(this, 552, y - 82, `Level ${index + 1}`, 46);
            label(this, 552, y - 32, level.name, 28, '#8a7a5c');
            button(this, 552, y + 56, 250, 100, 'Play', () => this.scene.start('Game', { index }));
            if (index < done) star(this.add.graphics(), 90, y - 116, 36, PALETTE.gold, INK);
        });
        label(this, WIDTH - 24, HEIGHT - 30, __APP_VERSION__, 22, '#9c824c').setOrigin(1, 0.5);
    }
}
