# CLAUDE.md

A web game prototype. The person you work for designs games and does not read code. The game may later move to Unity; it is built
in a shape that makes this easy. That shape is your job, not theirs.

## Talking to the person

- Answer in their language, in short plain words. No file names, function names, or words like snapshot, seed, commit, schema, lint.
- Say what the player will see, and always end with something they can try: the link, which level, what to tap.
- Decide small things yourself and say so in one line. Ask only what changes the game, at most 4 questions, each with your suggestion first.
- Something broken by you is repaired by you. Never hand them an error message.

## Which skill

| They want | Skill |
|---|---|
| A new game from an idea | `make-game` |
| Another rule, number, look or feel | `change-game` |
| More levels, easier or harder ones | `make-levels` |
| To know if it can go to Unity | `port-ready` |
| Design thinking, the design document | `game-designer` (plugin prototype-builder) |
| Pictures, animation, effects | `game-artist` (plugin prototype-builder) |
| To publish or share a version | `/prototype-builder` |

## Where things go

| Place | What | Never |
|---|---|---|
| `src/core/` | The rules: what is allowed, what happens, who wins | Phaser, the page, time, `Math.random`, imports from outside `src/core` |
| `src/core/tuning.ts` | Every balance number of the rules | Pixels, milliseconds of animation |
| `src/view/`, `src/scenes/` | Pictures, sound, touch. Calls `input()`, then plays the events | Deciding what a move does or who wins |
| `src/view/look.ts` | Colours, sizes, animation timing | |
| `src/levels/` | One file per level, `order.json`, `schema.json` | |
| `src/economy.ts` | Coins, prices, rewards | In the rules or a level |
| `docs/gdd/` | The rules in words, kept true with the code | |

The exact shape is in `tools/port/README.md`: read it before you touch `src/core/`. Keep the names there.

## Rules

1. A rule changes in `src/core/` and in `docs/gdd/rules.md` in the same go. Something still being tried out gets
   `<Badge type="warning" text="Trying out" />` there, a settled one `<Badge type="tip" text="Live" />`.
2. After any change of rules or levels: `npm run port:check` until it is all good. Repair the cause, never the check.
3. After any change: `npm run build`, then look at the game yourself before you say it works.
4. Before Phaser code, read the matching skill in `.claude/skills/`: Phaser 4 is not Phaser 3.
5. No new library without a good reason. Never put keys or passwords in the project.
6. Playable early beats pretty. Pretty comes next.
