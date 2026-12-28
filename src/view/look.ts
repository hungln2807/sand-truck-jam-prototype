/** Colours, sizes and timing of everything on screen. Nothing here changes who wins. */
export const WIDTH = 780;
export const HEIGHT = 1688;
export const FONT = 'Fredoka, "Arial Rounded MT Bold", Nunito, system-ui, sans-serif';
export const INK = 0x2a2440;
export const INK_TEXT = '#2a2440';

export const PALETTE = {
    cream: 0xfff1cf,
    creamEdge: 0xd9bf8c,
    blue: 0x2f86f0,
    green: 0x45b83c,
    red: 0xe5483d,
    gold: 0xffc61a,
    greyStar: 0xd5cbb8,
    road: 0x5d617e,
    roadEdge: 0xd6d0e6,
    floor: 0x565b78,
    floorLine: 0x666b89,
    wall: 0xffffff,
    wallEdge: 0xcfc8e2,
    gate: 0x413a63,
    white: '#ffffff'
} as const;

/** The ground around the yard, one after the other for the levels. */
export const GROUNDS = [
    { fill: 0x8bd66a, stripe: 0x84cf63, mark: 0x6dbb4d },
    { fill: 0xf0d79c, stripe: 0xecd193, mark: 0xd9b872 },
    { fill: 0xa9dcd3, stripe: 0xa1d5cb, mark: 0x7fbdb2 }
] as const;

/** sand: the grain. cab and box: the truck that takes it. The letters are those of the levels. */
export const COLOURS: Record<string, { sand: number; cab: string; box: string; deep: string }> = {
    B: { sand: 0x1469f0, cab: '#3f8dff', box: '#1558d6', deep: '#0d41a8' },
    O: { sand: 0xf57a14, cab: '#ff9a3d', box: '#e2660a', deep: '#b54c02' },
    W: { sand: 0xf4f4f4, cab: '#ffffff', box: '#d3d6e0', deep: '#aeb2c2' },
    N: { sand: 0x4a2c1a, cab: '#a8734a', box: '#7a4a2a', deep: '#56311a' },
    G: { sand: 0x4cb81e, cab: '#7fdc4a', box: '#45a51c', deep: '#2f7d10' },
    P: { sand: 0xf0319b, cab: '#ff6dbd', box: '#d92388', deep: '#a81366' },
    Y: { sand: 0xffc61a, cab: '#ffdb5c', box: '#eba90c', deep: '#bd8200' },
    C: { sand: 0x1fb2f2, cab: '#67d2ff', box: '#1898d2', deep: '#0c74a4' },
    V: { sand: 0x8b2be2, cab: '#ae68f5', box: '#7a20cc', deep: '#58129a' },
    R: { sand: 0xe0261f, cab: '#ff6057', box: '#c91d17', deep: '#96100c' }
};

/** The picture of sand: its left upper corner, and how big a grain is. */
export const SAND = { x: 70, y: 196, grain: 8 } as const;

/** The road: a loop, its upper straight runs right below the picture. Middle lines; where the drawn straights end. */
export const ROAD = { left: 104, right: 676, top: 721, bottom: 825, width: 62, truck: 56 } as const;

/** The yard is fitted into this box. */
export const YARD = { middleX: WIDTH / 2, top: 906, maxWidth: 584, maxHeight: 584, maxCell: 92, wall: 22 } as const;

export const DEPTH = { ground: 0, road: 2, sand: 5, yard: 8, truck: 20, held: 40, driving: 60, grains: 70, head: 80, guide: 90, panel: 200 } as const;

export const MOTION = {
    /** Cells a second: a truck under the finger at most, one that glides into its cell, one that drives out by itself (as in the rules: stepsPerCell). */
    dragCells: 26,
    settleCells: 9,
    driveCells: 10,
    /** Points a second of a full truck on its way off the screen. */
    leaveSpeed: 430,
    grainFlyMs: 200,
    /** How long a puff of dust behind a truck is seen. */
    puffMs: 420,
    resultDelayMs: 350
} as const;
