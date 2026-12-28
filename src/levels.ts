import type { Level } from './core/game';
import order from './levels/order.json';

const files = import.meta.glob<Level>('./levels/*.json', { eager: true, import: 'default' });

export const LEVELS = order.map((id) => ({ id, level: files[`./levels/${id}.json`] }));

/** Unity and `npm run port:check` play this one too: a level that is proven winnable is winnable for the player. */
export const LEVEL_SEED = 1;
