import { TUNING } from './tuning';

/** Sand in columns, the lowest grain first. The rules use it with letters, the screen with the grains it draws, so both flow the same way. */
export class Heap<Grain> {
    constructor(readonly columns: Grain[][]) {}

    /** Takes the lowest grain of a column; what lies above comes down by one. */
    take(column: number): Grain | undefined {
        return this.columns[column].shift();
    }

    /**
     * Sand does not stand steeper than TUNING.slope: around the changed columns the top grain slides to the lower neighbour until nothing slides.
     * `slid` hears of every grain that changes its column.
     */
    settle(changed: number[], slid?: (grain: Grain, from: number, to: number) => void): void {
        const todo: number[] = [];
        const waits: boolean[] = [];
        const look = (column: number) => {
            for (let one = column - 1; one <= column + 1; one++) {
                if (one < 0 || one >= this.columns.length || waits[one]) continue;
                waits[one] = true;
                todo.push(one);
            }
        };
        changed.forEach(look);
        for (let at = 0; at < todo.length; at++) {
            const column = todo[at];
            waits[column] = false;
            const to = this.lower(column);
            if (to < 0) continue;
            const grain = this.columns[column].pop()!;
            this.columns[to].push(grain);
            slid?.(grain, column, to);
            look(column);
            look(to);
        }
    }

    /** The neighbour a grain slides to from the top of this column. -1: it stays. */
    private lower(column: number): number {
        const high = this.columns[column].length;
        const drop = (other: number) => (other < 0 || other >= this.columns.length ? 0 : high - this.columns[other].length);
        const [left, right] = [drop(column - 1), drop(column + 1)];
        if (Math.max(left, right) <= TUNING.slope) return -1;
        if (left === right) return high % 2 === 0 ? column - 1 : column + 1;
        return left > right ? column - 1 : column + 1;
    }
}
