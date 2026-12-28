/** Every balance number of the rules. A number only one level needs belongs in that level's file. */
export const TUNING = {
    /**
     * The road is a loop, measured in tenths of a column of the picture. It starts under the left end of the picture; the first `straight` tenths run
     * below it. Speeds are tenths in one step of 50 ms: slow below the picture, faster on the rest. Together one round takes about 5 seconds.
     */
    loop: 2040,
    straight: 800,
    slow: 14,
    fast: 31,
    /** How much road one cell of a truck's length takes, and the space kept between two trucks. */
    cell: 64,
    space: 18,
    /** How many columns to each side of its middle a truck reaches, and how many grains it takes from each of them in one step. */
    reach: 7,
    grainsPerStep: 1,
    /** Steps from the gate to the road, by the side the gate is on. */
    wayFrom: { top: 10, left: 24, right: 24, bottom: 40 },
    /** Where trucks from a side gate or the lower wall come onto the lower straight, as a share of it from the left. */
    joinLeft: 0.1,
    joinRight: 0.95,
    /** How many grains one column may stand higher than the next before sand slides down. 1 is a slope of 45 degrees. */
    slope: 1,
    /** How often a stuck player may add one place to the road, in one level. */
    extraPlaces: 1
} as const;
