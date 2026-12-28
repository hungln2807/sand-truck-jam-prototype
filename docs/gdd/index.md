# Game Design Document

**Sand Truck Jam** · Game Design Document · tracks build `latest` (see [Changelog](./changelog))

This document describes what Sand Truck Jam is, how it plays, and why it is built the way it is. Every number in it (timings, formulas, sizes, colours) comes from the current code. If the two disagree, the code is right and this document has a bug.

## How to read this document

Each feature carries a status:

| Badge | Meaning |
|---|---|
| <Badge type="tip" text="Live" /> | In the current build and playable at [the demo](https://hungln2807.github.io/sand-truck-jam-prototype/demo/). |
| <Badge type="warning" text="Coming soon" /> | Designed or planned, **not in the game yet**. Details may change before it ships. |

Coordinates and sizes are in **world pixels** on the 780 × 1688 game canvas (2× a 390 × 844 pt phone screen).

## Contents

| Part | Chapters |
|---|---|
| **I. Vision** | [1. Overview](./overview) |
| **II. Gameplay** | [2. Core loop](./core-loop) · [3. Rules & mechanics](./rules) |
| **III. Production** | [4. Roadmap & open questions](./roadmap) · [5. Changelog](./changelog) |

## One-paragraph summary

A yard full of dump trucks below a picture of coloured sand. Slide the trucks free and send them out in the right order; each scoops its own colour until the picture is gone.
