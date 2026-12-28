import * as Phaser from 'phaser';
import { FONT, INK, INK_TEXT, PALETTE } from './look';

type Pen = Phaser.GameObjects.Graphics;

/** A rounded box around a middle point, with an outline. */
export function box(pen: Pen, x: number, y: number, width: number, height: number, round: number, fill: number, edge: number, line: number): Pen {
    pen.fillStyle(fill).fillRoundedRect(x - width / 2, y - height / 2, width, height, round);
    if (line > 0) pen.lineStyle(line, edge).strokeRoundedRect(x - width / 2, y - height / 2, width, height, round);
    return pen;
}

export function label(scene: Phaser.Scene, x: number, y: number, text: string, size: number, colour: string = INK_TEXT, more: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.GameObjects.Text {
    return scene.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: '600', color: colour, align: 'center', ...more }).setOrigin(0.5);
}

/** A thick button that goes down under the finger. */
export function button(scene: Phaser.Scene, x: number, y: number, width: number, height: number, text: string, onTap: () => void, fill: number = PALETTE.green): Phaser.GameObjects.Container {
    const low = box(scene.add.graphics(), 0, 8, width, height, height / 3, Phaser.Display.Color.IntegerToColor(fill).darken(28).color, INK, 5);
    const face = box(scene.add.graphics(), 0, 0, width, height, height / 3, fill, INK, 5);
    face.fillStyle(0xffffff, 0.22).fillRoundedRect(-width / 2 + 14, -height / 2 + 10, width - 28, height * 0.26, height * 0.13);
    const words = label(scene, 0, -2, text, Math.min(48, height * 0.44), PALETTE.white, { stroke: INK_TEXT, strokeThickness: 8 });
    const top = scene.add.container(0, 0, [face, words]);
    const touch = scene.add.zone(0, 4, width, height + 12).setInteractive();
    const all = scene.add.container(x, y, [low, top, touch]);
    touch.on('pointerdown', () => top.setY(7));
    touch.on('pointerout', () => top.setY(0));
    touch.on('pointerup', () => {
        top.setY(0);
        onTap();
    });
    return all;
}

export function star(pen: Pen, x: number, y: number, size: number, fill: number, edge: number): Pen {
    const points = Array.from({ length: 10 }, (_, i) => {
        const far = i % 2 ? size * 0.48 : size;
        const turn = -Math.PI / 2 + (i * Math.PI) / 5;
        return new Phaser.Math.Vector2(x + Math.cos(turn) * far, y + Math.sin(turn) * far);
    });
    return pen.fillStyle(fill).fillPoints(points, true).lineStyle(5, edge).strokePoints(points, true, true);
}
