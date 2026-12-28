import { createGame, type Action, type Level, type RulesGame } from './game';
import { TUNING } from './tuning';

/**
 * A win by sending trucks out one after the other, without sliding any aside and without the extra place.
 * Tries first the trucks that scoop the most at once. Not every level that can be won is won this way; the ones made by tools/level are.
 */
export function solve(level: Level, seed: number): Action[] | null {
    const seen: Record<string, boolean> = {};
    let looked = 0;

    const play = (order: number[]): RulesGame => {
        const game = createGame(level, seed);
        for (const truck of order) send(game, truck);
        return game;
    };
    const search = (order: number[]): number[] | null => {
        const game = play(order);
        const now = game.snapshot();
        if (now.status === 'won') return order;
        if (now.status === 'lost' || now.stuck) return null;
        const key = now.trucks.map((truck) => `${truck.where[0]}${truck.load}`).join();
        if (seen[key] || looked >= TUNING.solverPositions) return null;
        seen[key] = true;
        looked++;
        const next: { truck: number; left: number; road: number }[] = [];
        for (let truck = 0; truck < level.trucks.length; truck++) {
            if (now.trucks[truck].where !== 'yard') continue;
            const then = play(order);
            if (!send(then, truck)) continue;
            const after = then.snapshot();
            if (!after.stuck && after.status !== 'lost') next.push({ truck, left: after.left, road: after.road.length });
        }
        next.sort((a, b) => a.road - b.road || a.left - b.left || a.truck - b.truck);
        for (const { truck } of next) {
            const found = search([...order, truck]);
            if (found) return found;
        }
        return null;
    };
    const order = search([]);
    return order && order.flatMap((truck): Action[] => [{ type: 'pick', truck }, { type: 'drive' }]);
}

function send(game: RulesGame, truck: number): boolean {
    return game.input({ type: 'pick', truck })[0].type !== 'refused' && game.input({ type: 'drive' })[0].type !== 'refused';
}
