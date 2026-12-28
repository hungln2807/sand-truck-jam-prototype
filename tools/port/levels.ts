// npm run port:levels [-- --root DIR] [--plays N]: how hard each level is, as a table.
import { LEVEL_SEED, dice, findWin, loadGame, make, wander } from './play';
import { option, print, readLevels } from './project';

const root = option('root', '.');
const plays = Number(option('plays', '200'));
const game = await loadGame(root);
const { levels, findings } = readLevels(root);
console.log('| Level | Moves in a win | Choices per move | Won by a player who taps at random |\n|---|---|---|---|');
for (const { id, level } of levels) {
    const win = await findWin(root, game, id, level, Number(option('seconds', '10')));
    const roll = dice(5);
    const end = performance.now() + 5000;
    let won = 0;
    let choices = 0;
    let moves = 0;
    let done = 0;
    for (; done < plays && performance.now() < end; done++) {
        const rules = make(game, level, LEVEL_SEED);
        wander(game, rules, roll, (move) => {
            if (move[0] !== 'input') return;
            choices += rules.actions().length;
            moves++;
        });
        if (rules.status === 'won') won++;
    }
    console.log(`| ${id} | ${win ? win.moves.filter((move) => move[0] === 'input').length : 'none found'} | ${(choices / Math.max(1, moves)).toFixed(1)} | ${Math.round((100 * won) / done)}% |`);
}
print(findings);
