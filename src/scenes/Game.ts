import * as Phaser from 'phaser';
import { PORT, createGame, type Action, type GameEvent, type RulesGame } from '../core/game';
import { LEVELS, LEVEL_SEED } from '../levels';
import { finished, levelsDone } from '../progress';
import { box, button, label, star } from '../view/button';
import { COLOURS, DEPTH, HEIGHT, INK, INK_TEXT, MOTION, PALETTE, WIDTH } from '../view/look';
import { PlayView } from '../view/play';
import { SOUND } from '../view/sound';

export class Game extends Phaser.Scene {
    private index = 0;
    private rules!: RulesGame;
    private view!: PlayView;
    private played: Action[] = [];
    /** Everything that happened, steps of the road too: a win can be kept from it. */
    private log: unknown[] = [];
    /** Time not yet given to the rules, in ms. */
    private owed = 0;
    private cover?: Phaser.GameObjects.Container;
    private driven = 0;
    /** How long the screen has been at rest after the last word of the rules. */
    private restedMs = 0;
    private guided = false;

    constructor() {
        super('Game');
    }

    init(data: { index?: number }): void {
        this.index = Phaser.Math.Clamp(data.index ?? 0, 0, LEVELS.length - 1);
        this.played = [];
        this.log = [];
        this.owed = 0;
        this.cover = undefined;
        this.driven = 0;
        this.restedMs = 0;
    }

    create(): void {
        const { level } = LEVELS[this.index];
        this.rules = createGame(level, LEVEL_SEED);
        this.view = new PlayView(this, level, this.index, this.rules, (action) => this.act(action), () => this.pause());
        this.guided = this.index === 0 && (levelsDone() === 0 || new URLSearchParams(location.search).has('guide'));
        if (this.guided) this.view.guide(this.easiest());
        if (import.meta.env.VITE_STUDIO) this.studio();
    }

    /** The shortest way out for a truck that finds its colour at once: what the first hint shows. */
    private easiest(): Extract<GameEvent, { type: 'drove' }> | null {
        const { level } = LEVELS[this.index];
        const ways = level.trucks.flatMap((_, truck) => {
const trial = createGame(level, LEVEL_SEED);
            const useful = trial.snapshot().sand.some((column) => column[0] === level.trucks[truck].colour);
            trial.input({ type: 'pick', truck });
            const [event] = trial.input({ type: 'drive' });
            return useful && event.type === 'drove' ? [event] : [];
        });
        return ways.sort((a, b) => a.path.length - b.path.length)[0] ?? null;
    }

    override update(_time: number, delta: number): void {
        const passed = Math.min(delta, 100);
        if (!this.cover) this.owed += passed;
        for (; this.owed >= PORT.stepMs; this.owed -= PORT.stepMs) {
            if (this.rules.status !== 'playing' || this.rules.snapshot().stuck) continue;
            const events = this.rules.step!();
            if (import.meta.env.DEV) this.log.push(['step']);
            this.view.step(events);
        }
        this.view.update(passed / 1000, this.owed / PORT.stepMs);
        const waits = this.rules.status !== 'playing' || this.rules.snapshot().stuck;
        if (!waits || this.cover) return;
        this.restedMs = this.view.quiet ? this.restedMs + delta : 0;
        if (this.restedMs < MOTION.resultDelayMs) return;
        this.restedMs = 0;
        if (this.rules.status === 'won') this.won();
        else if (this.rules.status === 'lost') this.lost();
        else this.stuck();
    }

    /** What tools/studio needs to play this game with real fingers and to know what happened. Only in a build made for it. */
    private studio(): void {
        (window as unknown as { __studio: unknown }).__studio = {
            version: 1,
            level: () => LEVELS[this.index].id,
            status: () => this.rules.status,
            snapshot: () => this.rules.snapshot(),
            played: () => this.played,
            offered: () => this.rules.actions(),
            locate: (action: Action) => {
                const point = this.view.pointOf(action);
                return point && this.view.toPage(point);
            },
            hit: (x: number, y: number) => {
                const point = this.view.fromPage(x, y);
                return this.view.actionAt(point.x, point.y);
            },
            idle: () => this.view.quiet,
            view: () => this.view.lookState()
        };
    }

    /** A move takes effect at once; the pictures follow. So fast fingers are never held back. */
    private act(action: Action): GameEvent[] {
        const events = this.rules.input(action);
        if (events[0].type !== 'refused') {
            this.played.push(action);
            this.log.push(['input', action]);
        }
        this.view.play(events);
        if (this.guided && events[0].type === 'drove') {
            this.driven++;
            if (this.driven === 1) this.view.say('It scoops its colour from the bottom row', 5000);
            if (this.driven === 3) this.view.say('Not full? It keeps its place on the road', 5000);
        }
        return events;
    }

    private open(title: string, colour: number, height: number): Phaser.GameObjects.Container {
        const shade = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x1a1530, 0.62).setInteractive();
        const card = this.add.container(WIDTH / 2, 830);
        this.cover = this.add.container(0, 0, [shade, card]).setDepth(DEPTH.panel);
        this.view.panel = [];
        card.add(box(this.add.graphics(), 0, 0, 610, height, 44, PALETTE.cream, INK, 6));
        card.add(box(this.add.graphics(), 0, -height / 2, 500, 118, 40, colour, INK, 6));
        card.add(label(this, 0, -height / 2 - 3, title, 62, PALETTE.white, { stroke: INK_TEXT, strokeThickness: 10 }));
        card.setScale(0.8);
        this.tweens.add({ targets: card, scale: 1, duration: 220, ease: 'Back.easeOut' });
        return card;
    }

    private close(): void {
        this.cover?.destroy();
        this.cover = undefined;
        this.view.panel = null;
    }

    private stuck(): void {
        const card = this.open('Road is full!', PALETTE.blue, 640);
        SOUND.blocked();
        card.add(label(this, 0, -150, 'No truck on the road\nfinds its colour at the bottom.', 38, INK_TEXT, { lineSpacing: 8 }));
        const choose = (action: Action, y: number, height: number, text: string, colour: number) => {
            card.add(button(this, 0, y, 460, height, text, () => {
                this.close();
                this.act(action);
            }, colour));
            this.view.panel!.push({ action, x: WIDTH / 2, y: 830 + y, width: 460, height });
        };
        choose({ type: 'addPlace' }, 50, 130, '+1 place', PALETTE.green);
        choose({ type: 'giveUp' }, 210, 104, 'Give up', PALETTE.red);
    }

    private lost(): void {
        const card = this.open('Jammed!', PALETTE.red, 620);
        SOUND.lost();
        const { left, total } = this.rules.snapshot();
        card.add(label(this, 0, -130, `${Math.floor((1 - left / total) * 100)}% of the sand is gone.\nTry another order.`, 40, INK_TEXT, { lineSpacing: 8 }));
        card.add(button(this, 0, 50, 460, 130, 'Try again', () => this.scene.restart({ index: this.index })));
        card.add(button(this, 0, 210, 460, 104, 'Levels', () => this.scene.start('Levels'), PALETTE.blue));
    }

    private won(): void {
        finished(this.index);
        if (import.meta.env.DEV) (window as unknown as { lastWin: unknown }).lastWin = { level: LEVELS[this.index].id, seed: LEVEL_SEED, play: this.log };
        const card = this.open('All clear!', PALETTE.green, 780);
        SOUND.won();
        const { level } = LEVELS[this.index];
        const pen = this.add.graphics();
        const grain = 4.6;
        const [wide, high] = [level.sand[0].length * grain, level.sand.length * grain];
        pen.fillStyle(INK).fillRoundedRect(-wide / 2 - 14, -290, wide + 28, high + 28, 12).fillStyle(0xffffff).fillRoundedRect(-wide / 2 - 9, -285, wide + 18, high + 18, 8);
        level.sand.forEach((row, y) => [...row].forEach((letter, x) => pen.fillStyle(COLOURS[letter].sand).fillRect(-wide / 2 + x * grain, -276 + y * grain, grain + 0.6, grain + 0.6)));
        card.add(pen);
        card.add(label(this, 0, 60, level.name, 44));
        const more = this.index + 1 < LEVELS.length;
        card.add(button(this, 0, 180, 460, 130, more ? 'Next level' : 'Play again', () => this.scene.restart({ index: more ? this.index + 1 : this.index })));
        card.add(button(this, 0, 318, 460, 96, 'Levels', () => this.scene.start('Levels'), PALETTE.blue));
        for (let i = 0; i < 44; i++) {
            const colours = Object.values(COLOURS);
            const bit = this.add.rectangle(WIDTH / 2, 520, 16, 16, colours[i % colours.length].sand);
            this.cover!.add(bit);
            const turn = (i / 44) * Math.PI * 2;
            this.tweens.add({ targets: bit, x: WIDTH / 2 + Math.cos(turn) * (240 + (i % 5) * 60), y: 1500 + (i % 7) * 60, angle: 400, alpha: 0, duration: 1300 + (i % 6) * 160, ease: 'Quad.easeIn' });
        }
        const badge = star(this.add.graphics(), 0, 0, 46, PALETTE.gold, INK);
        badge.setPosition(262, -390).setScale(0);
        card.add(badge);
        this.tweens.add({ targets: badge, scale: 1, angle: 14, delay: 300, duration: 300, ease: 'Back.easeOut' });
    }

    private pause(): void {
        if (this.cover || this.rules.status !== 'playing') return;
        const card = this.open('Paused', PALETTE.blue, 640);
        card.add(button(this, 0, -130, 460, 124, 'Go on', () => this.close()));
        card.add(button(this, 0, 30, 460, 104, 'Start again', () => this.scene.restart({ index: this.index }), PALETTE.gold));
        card.add(button(this, 0, 180, 460, 104, 'Levels', () => this.scene.start('Levels'), PALETTE.blue));
    }
}
