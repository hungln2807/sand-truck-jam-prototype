# 3. Rules & mechanics

What the player can do, what happens, and when a level ends. The code of these rules is `src/core/`; a rule changes here and there at the same time.

The idea follows *Beep Sand: Truck Jam Puzzle* (Akiyo Games). Only still pictures of the start of levels and the store text could be studied, no moving game.
What was not seen there carries the badge "Trying out". The pictures are our own.

## 3.1 The yard <Badge type="tip" text="Live" />

Trucks stand crowded in a walled yard. A truck is one cell wide and 2 or 3 cells long.

1. The player drags a truck. It slides along and sideways over free cells, also round corners, and never turns.
2. Trucks cannot pass through each other or the wall.
3. A truck that cannot move at all is refused with a small shake.
4. Sliding costs nothing and there is no clock.

## 3.2 Gates <Badge type="tip" text="Live" />

Gates are openings in the wall, 1 or 2 cells wide, on any side. Every truck may use every gate, if the gate is wide enough for the way the truck lies.

1. Dragged to a gate, the truck drives out onto the road by itself.
2. Without dragging: a tap takes a truck in hand, a second tap on it sends it out by the nearest gate if its way is free. If not, it is put down again.
   A tap on a free cell slides the truck in hand there. <Badge type="warning" text="Trying out" />

## 3.3 The road and the sand <Badge type="tip" text="Live" />

The picture is made of 80 × 60 grains and stands open at the bottom, right above the road. The road is a loop.

1. A truck drives past below the picture from left to right. From each column it takes the grains of its colour that lie at the very bottom.
   A grain with another colour below it cannot be reached.
2. It takes at most **20** grains from one column each time it passes. <Badge type="warning" text="Trying out" />
3. What lay above comes straight down. Sand does not flow sideways. <Badge type="warning" text="Trying out" />
4. A truck that is full leaves for good and frees its place. One that is not full stays on the road and drives round again.
5. With several trucks on the road they pass in the order they came, so of two trucks of one colour the first fills first.
6. All of this is settled at the moment the truck leaves the yard. The player sees it happen and may go on playing meanwhile.

The trucks of a colour together hold exactly the grains of that colour. A longer truck holds more: 3 cells hold about half as much again as 2.
How much one cell holds differs from level to level. <Badge type="warning" text="Trying out" />

## 3.4 Winning, being stuck, losing

- **Win:** the last grain is gone. Every truck is then full and away. <Badge type="tip" text="Live" />
- **Stuck:** all places of the road are taken and none of the trucks there can scoop. The player may add **one** place, once in a level and for free, or give up.
  <Badge type="warning" text="Trying out" /> (once, and free)
- **Lose:** giving up, or being stuck again after the extra place.

A level cannot jam in the yard alone: sliding can always be undone, and a truck that leaves only makes room.

## 3.5 What a level sets

| Part | What |
|---|---|
| Picture | The colour of every grain |
| Places | How many trucks the road takes, 5 in the first three levels |
| Yard | Its size, up to 10 × 9 cells |
| Gates | On which side, where and how wide |
| Trucks | Colour, place, length, where the cab is, how many grains fill it |

The yards are made by `tools/level/make.ts`, backwards from the last truck to leave, so there is always an order that works without the extra place.

| Level | Yard | Trucks | Colours | Of 100 players who send out any free truck, this many win without the extra place |
|---|---|---|---|---|
| 1 Goldfish | 6 × 6 | 9 | 4 | 82 |
| 2 Frog | 7 × 7 | 15 | 6 | 44 |
| 3 Captain Octopus | 9 × 8 | 20 | 6 | 6 |

## 3.6 Not in <Badge type="warning" text="Coming soon" />

- Two helpers of the reference: a magnet that lifts any truck onto the road, and shuffling the loads.
- Coins and prices, hard levels with a bonus.
