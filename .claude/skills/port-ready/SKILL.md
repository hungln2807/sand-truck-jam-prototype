---
name: port-ready
description: Answer "can this game go to Unity?" in plain words, repairing what can be repaired. Use when the person asks if the prototype is ready, finished enough to hand over, or can become a real app ("sang Unity được chưa", "đủ chưa", "giao cho dev").
---

# Is it ready for Unity?

1. Run `npm run port:check` and `npm run build`. Repair everything you can: rules that use the web page or the clock, numbers hidden in the
   rules, damaged level files. The game must play the same afterwards; run both again.
2. Read what no program sees:
   - Does every rule in `docs/gdd/rules.md` happen in the game, and the other way round?
   - Does the view decide anything: who wins, what a move does, a timer that ends the level? Move it into the rules.
   - What still has the badge for trying out? What is written as an open question?
   - Are coins, prices and rewards only in `src/economy.ts`?
3. Answer with one of three:
   - **Yes.** And what will come over: the rules, N levels, the look as a guide. Prices and coins will not: the real game has its own.
   - **Almost**: what you still repair, or already did.
   - **Not yet, because you have to decide**: each open decision as one question with your suggestion. No more than 4 at a time.
4. If the shape is missing altogether (an old project with the rules inside the pictures), say that the developers bring a plan for it. Do not
   rebuild the game on your own.

No technical words in the answer. "The rules are clean" is enough.
