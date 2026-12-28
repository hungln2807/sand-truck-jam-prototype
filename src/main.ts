import * as Phaser from 'phaser';
import { Game } from './scenes/Game';
import { Levels } from './scenes/Levels';
import { GROUNDS, HEIGHT, WIDTH } from './view/look';

// Portrait phone: 390x844 points drawn at 2x.
async function start(): Promise<void> {
    // The letters must be there before the first word is drawn; without them the browser's own rounded letters are used.
    await Promise.race([document.fonts.load('600 32px Fredoka').catch(() => undefined), new Promise((done) => setTimeout(done, 2500))]);
    const game = new Phaser.Game({
        type: Phaser.AUTO,
        title: 'Sand Truck Jam',
        backgroundColor: GROUNDS[1].fill,
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, parent: 'game-container', width: WIDTH, height: HEIGHT },
        scene: [Levels, Game]
    });

    // ?level=2 opens that level at once: for screenshots and for sending somebody straight to a level.
    const wanted = Number(new URLSearchParams(location.search).get('level'));
    if (wanted > 0) game.events.once(Phaser.Core.Events.READY, () => game.scene.stop('Levels').start('Game', { index: wanted - 1 }));

    if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
}

void start();
