---
name: change-game
description: Change a game that is already there. Use when the person wants another rule, another number, another look or feel, or says something is wrong ("make it faster", "too hard", "đổi luật", "chỉnh lại", "sao nó lại...").
---

# Change the game

1. **Find what they mean.** Say back in one line what the player will notice. If it can mean two very different things, ask once with your
   suggestion first. "Too hard" is usually a level or a number, not a rule: `npm run port:levels` shows which.
2. **Change the right layer**, and only that one:

   | They want | Change |
   |---|---|
   | Something else is allowed, happens, wins or loses | `src/core/game.ts` and `docs/gdd/rules.md` |
   | A balance number | `src/core/tuning.ts`, and the number in `docs/gdd/rules.md` |
   | One level | that file in `src/levels/` (skill `make-levels`) |
   | Speed of animation, colour, size, sound, touch | `src/view/`, `src/scenes/` |
   | Coins, prices, rewards | `src/economy.ts` |

   If the view would have to decide something, the rule is missing: add it, or an event, to the rules.
3. **A new kind of thing in the rules** needs: its event in `GameEvent`, its state in `snapshot()`, its field in `schema.json` if levels
   use it, a level that shows it, something to see, and a paragraph in the rules document with the badge for trying out.
4. `npm run port:check` for rules, numbers and levels. A level that can no longer be won: say so, and suggest easing the level or the change.
5. `npm run build`, look at it yourself, then tell them: what is different now, where to try it, what else it changed.

They change their mind often. That is the work: never defend the old version, and take out what is no longer used.
