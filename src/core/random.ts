/** Chance that repeats: the same state gives the same numbers, on the web and in Unity. The state belongs in snapshot(). */
export interface Random { state: number }

/** 0 up to, but not, 1. */
export function next(random: Random): number {
    random.state = (random.state + 0x6d2b79f5) >>> 0;
    let t = random.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
}

/** A whole number from 0 to count - 1. */
export function pick(random: Random, count: number): number {
    return Math.floor(next(random) * count);
}
