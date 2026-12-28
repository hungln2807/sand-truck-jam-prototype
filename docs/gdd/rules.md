# 3. Rules & mechanics

What the player can do, what happens, and when a level ends. The code of these rules is `src/core/`; a rule changes here and there at the same time.

The idea follows *Beep Sand: Truck Jam Puzzle* (Akiyo Games). Read off its store pictures and a screen recording of its first level.
What was not seen there carries the badge "Trying out". The pictures are our own.

## 3.1 The yard <Badge type="tip" text="Live" />

Trucks stand crowded in a walled yard. A truck is one cell wide and 2 or 3 cells long.

1. The player drags a truck. It follows the finger freely, along and sideways, also round corners, and never turns. Let go, it glides into the nearest cell.
2. Trucks block each other, and the wall blocks them. A truck under a fast finger still drives every bit of the way and stops at the first thing in it.
3. A truck that cannot move at all is refused with a small shake.
4. Sliding costs nothing and there is no clock.

## 3.2 Gates <Badge type="tip" text="Live" />

Gates are openings in the wall, 1 or 2 cells wide, on any side. Every truck may use every gate, if the gate is wide enough for the way the truck lies.

1. Dragged to a gate, the truck drives out onto the road by itself.
2. Without dragging: a tap takes a truck in hand, a second tap on it sends it out by the nearest gate if its way is free. If not, it is put down again.
   A tap on a free cell slides the truck in hand there. <Badge type="warning" text="Trying out" />

## 3.3 The road and the sand <Badge type="tip" text="Live" />

The picture is made of 80 × 60 grains and stands open at the bottom, right above the road. The road is a loop.

1. The road runs in real time. Every truck drives round at the same speed, about **5 seconds** a round: slower below the picture, faster on the rest.
   Trucks never pass through each other: the next one stays behind, a new one waits beside the road until there is room, and a full one drives to the exit in the row.
2. While a truck is below the picture it takes, **20 times a second**, one grain of its colour from each of the **15** columns over its box, if one lies
   at the very bottom there. A grain with another colour below it cannot be reached.
3. What lay above comes down, and sand flows: where a column stands more than one grain higher than the next, grains slide down the slope.
   Holes close and the picture sinks into heaps, and colours mix on the slopes.
4. A truck that is full frees its place at once and leaves by the exit at the right. One that is not full keeps its place and drives round again.
5. The player may go on moving trucks all the time. With all places taken no further truck gets out of a gate.

The trucks of a colour together hold exactly the grains of that colour. A longer truck holds more: 3 cells hold about half as much again as 2.
How much one cell holds differs from level to level. <Badge type="warning" text="Trying out" />

## 3.4 Winning, being stuck, losing

- **Win:** the last grain is gone. Every truck is then full and away. <Badge type="tip" text="Live" />
- **Stuck:** all places of the road are taken and no truck there has its colour at the bottom of the picture. The road stops. The player may add **one** place, once in a level and for free, or give up.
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

The yards are made by `tools/level/make.ts`, backwards from the last truck to leave. A win without the extra place is kept for each level and checked.

| Level | Yard | Trucks | Colours | Of 100 players who send out any free truck and then wait, this many win without the extra place |
|---|---|---|---|---|
| 1 Goldfish | 6 × 6 | 9 | 4 | 89 |
| 2 Frog | 7 × 7 | 15 | 6 | 44 |
| 3 Captain Octopus | 9 × 8 | 20 | 6 | 16 |

## 3.6 Not in <Badge type="warning" text="Coming soon" />

- Two helpers of the reference: a magnet that lifts any truck onto the road, and shuffling the loads.
- The button of the reference that makes the road run twice as fast.
- Coins and prices, hard levels with a bonus.
