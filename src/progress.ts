/** How far the player got, kept in the browser. The game works without it. */
const KEY = 'sand-truck-jam.levels-done';

export function levelsDone(): number {
    try {
        return Number(localStorage.getItem(KEY)) || 0;
    } catch {
        return 0;
    }
}

export function finished(index: number): void {
    try {
        localStorage.setItem(KEY, String(Math.max(levelsDone(), index + 1)));
    } catch {
        // Private browsing: nothing is kept.
    }
}
