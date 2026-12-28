---
name: make-game
description: Turn an idea into a playable game. Use when the person describes a game they want ("I want a game where...", "làm game...", "ý tưởng game"), or when the project still holds the sample game with popping blocks and they ask for something else.
---

# Make a game from an idea

The goal is something they can tap within the first round. Read `CLAUDE.md` and `tools/port/README.md` first.

1. **Ask once, at most 4 questions**, only what the idea leaves open and what changes the game. Each with 2 or 3 choices, your suggestion
   first, so that "ok" is a full answer. Usual gaps: what the player does with the finger, how a level is won, how it is lost, what makes
   it harder later. If the idea is clear, do not ask: say what you assumed.
2. **Write the rules in words** in `docs/gdd/rules.md`, replacing the sample's: what the player does, what happens step by step, winning,
   losing, the odd cases (two things at once, nothing left to do). Badge what is a guess as trying out. Fill `overview.md` and `core-loop.md`
   in a few lines. For real design questions use the `game-designer` skill.
3. **Code the rules** in `src/core/game.ts`, replacing the sample's insides and keeping the shape. Does anything move by itself while the
   player waits? Then `mode: 'realtime'` with `step()`, else `'turn'`. Balance numbers go to `tuning.ts`. Update `schema.json`.
4. **Three first levels**: one that teaches the finger movement and cannot really be lost, one that shows the main idea, one with a small
   twist. Then `npm run port:check` until it is all good.
5. **Show it simply**: `src/view/` and `src/scenes/` with clean shapes and colours. Keep level choice, win, lose and play again.
   Every event gets something to see; a refused move gets a small shake. Delete what is left of the sample.
6. **Play it yourself**: `npm run build`, start `npm run dev` in the background, take pictures of `/?level=1` before a move, after some moves,
   at a win and at a loss, and look at them (how: `reference.md` of `game-artist`, or the Playwright tools). `window.game` is there in dev.
   Repair what looks wrong: cut-off text, blocks too small for a finger, no sign that something happened.
7. **Give it to them**: the link, one line on how to play, what you assumed, and one question about how it feels.
8. Only then **make it pretty**: offer it, and use `game-artist`.

Do not wait for approval between 2 and 7. If a step takes long, say in one line what you are doing.
