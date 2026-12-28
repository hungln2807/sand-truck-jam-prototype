/** Every balance number of the rules. A number only one level needs belongs in that level's file. */
export const TUNING = {
    /** How many grains a truck takes from one column each time it drives past under the picture. */
    grainsPerPass: 20,
    /** How often a stuck player may add one place to the road, in one level. */
    extraPlaces: 1,
    /** How many positions the solver looks at before it gives up on a level. */
    solverPositions: 4000
} as const;
