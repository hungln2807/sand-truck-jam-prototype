---
name: make-levels
description: Add, reorder or tune levels along a difficulty curve, each one proven winnable. Use when the person wants more levels, easier or harder ones, a better start ("thêm level", "level 3 khó quá", "làm 20 màn").
---

# Make levels

1. **Look first**: `npm run port:levels`. Few choices, many moves in a win and a random player who rarely wins mean hard. Compare levels with
   each other, not with a fixed number.
2. **Plan the curve** in a small table and show it in plain words: what each level teaches or tests. One new thing at a time: shown alone
   and easy, then used, then mixed with older things. After a hard level comes an easier one. The first 3 levels almost win themselves.
3. **Make each level by hand around one idea.** For many levels at once write a small generator in `tools/`, look at every result, keep the good ones.
   No two levels in a row with the same trick. Difficulty comes from the level, not from fewer moves alone.
4. Files are `src/levels/<id>.json`; the place in the game is only `order.json`. Never rename an old level to move it.
5. **Proof**: `npm run port:check`. "No way to win it was found": first look if the level is broken. If it is only hard, search longer
   (`-- --seconds 60`), or play a win in `npm run dev` and save `window.lastWin` to `src/levels/wins/<id>.json`, or write
   `src/core/solve.ts`. Never ship a level without proof. A level whose win is much shorter than you planned has a shortcut: close it or accept it.
6. Look at each new level on screen, then tell the person which ones are new, what is special in each, and where you expect trouble.
