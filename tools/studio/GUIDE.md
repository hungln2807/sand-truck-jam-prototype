# The studio

Checks that decide, by program, whether a change to this prototype is done. `npm run studio -- <command>`; `npm run studio` alone lists the commands. Installed from the proto-studio skill; changes go there, not here.

A change starts with a **ticket** (`studio/tickets/<id>.json`): what the designer wrote, what the player will notice, which parts of the game
may change, which levels must play exactly as before, and for each point how it is proven. Then the **gate** runs:

| Gate | Red when |
|---|---|
| scope | a part of the game changed that the ticket does not allow · rules changed and `docs/gdd/rules.md` did not · a level that was to stay plays differently, move for move, than at the ticket's starting commit |
| rules | typecheck or `port:check` fail · a level has no kept win, or its kept win no longer wins · random players break the rules · a level names a file that is not there · one of this game's own checks fails |
| interaction | the built game, in a real browser the size of a phone, with real touches: a move the rules offer cannot be reached by a finger · after a touch the screen knows something else than the rules alone · errors in the page, missing files · too few pictures a second · the build players get does not start, or carries `window.__studio` |
| visual | an accepted picture was replaced without `baseline accept`. A new or changed picture is not red: it **waits for a person** |
| safety | keys or passwords · frames or video of the game we follow · files copied from private sources in a prototype marked public · the repository on GitHub is not what `studio.config.json` says |

Results: `PASS` a program proved it here · `FAIL` · `UNVERIFIED` could not be tried here (no browser, GitHub not reachable) ·
`WAITS FOR A PERSON` how it looks or feels. Only all-PASS is green (exit 0). Red is 1, everything else 2. Never report green from 2.

## A ticket's points (`accept`)

| kind | proves | fields |
|---|---|---|
| `tuning` | a balance number | `name`, `op`, `value` |
| `level` | something in a level file | `level`, `path` (`tray`, `baskets[0].count`, `things[].kind`), `op`, `value` |
| `rules` | what the rules alone do | `level`, `play` (`"win"` or a list of moves), `expect`: `[{ "in": "snapshot" or "status" or "events", "path", "op", "value" }]` |
| `page` | what happens under a finger | `level`, `steps`, `expect`: `[{ "in": "view" or "snapshot" or "status" or "played", "path", "op", "value" }]` |
| `shot` | a person looked at the level's picture | `level`. Passes when the picture is accepted for this ticket, or the line is signed |
| `person` | how it feels | `who`. Passes only by `ticket sign` |

`op`: `is` `not` `gte` `lte` `gt` `lt` `has` `length`.
Steps of a `page` line, sizes in the page's points (390 x 844 by default): `{ "tap": <action> }` · `{ "tapAt": [x, y] }` · `{ "play": "win", "moves": 5 }` ·
`{ "pinch": { "at": [x, y], "from": 60, "to": 180, "keep": true } }` (keep: one finger stays down) · `{ "drag": { "from": [x, y], "to": [x, y], "held": true, "finger": 2 } }` (held: the finger is already down) ·
`{ "wait": 300 }` · `{ "url": "&guide" }` (added to the level's address).

A ticket with only `person` lines is refused: at least one point has to be something a program can prove.

## The hook

The game offers this in builds made with `VITE_STUDIO=1`, and only there (`if (import.meta.env.VITE_STUDIO) ...` in the playing scene):

```ts
window.__studio = {
    version: 1,
    level(): string,                       // id of the level on screen
    status(): 'playing' | 'won' | 'lost',  // from the rules
    snapshot(): Snapshot,                  // rules.snapshot(), nothing added
    played(): Action[],                    // moves the rules accepted so far
    offered(): Action[],                   // rules.actions()
    locate(action): { x, y } | null,       // a point of the page where a finger does this move now; null when it cannot be touched
    hit(x, y): Action | null,              // the move a finger at this point would do, without doing it
    idle(): boolean,                       // nothing is moving (endless decorations do not count)
    view(): object                         // anything about the screen worth checking: zoom, open panels, counters shown
};
```

`locate` and `hit` must use the same code as real touches do. The gate plays every kept win through them and compares the screen's
snapshot with the rules run alone after every touch, so a view that decides something by itself is found.

## studio.config.json

```json
{
  "viewports": [{ "name": "phone", "width": 390, "height": 844, "scale": 2 }],
  "levelUrl": "/?level={n}",
  "storage": { "<key the game keeps in the browser>": "<value that skips first-run guides>" },
  "assets": [{ "in": "things[].art", "file": "public/assets/things/{}.png" }],
  "checks": [{ "name": "what it guards", "run": "a command; exit 0 is good" }],
  "fpsFloor": 45,
  "shotsMaxChanged": 0.002,
  "layers": [["src/audio/", "view"]],
  "publish": { "visibility": "private", "repo": "owner/name", "orgs": ["<organisations the owner allows>"], "autoPush": false },
  "privateSources": ["../zf-framework/proto-kit/template"]
}
```

`browserArgs` (not in the example) are extra switches for the gate's browser, e.g. `["--no-sandbox"]` where the browser cannot start inside an agent's sandbox. They lower the browser's own protection: the owner's to set. `npm run studio -- doctor` says whether a browser starts here and whether it would with that switch.

`publish.autoPush` and `publish.orgs` are the owner's to set. `npm run studio -- release-check` exits 0 only when the last full gate is green for exactly this content, everything is committed, the safety gate passed, the owner switched pushing on, and GitHub itself says the named repository is private and under an allowed organisation.

A second way, only where the owner left a standing decision on the computer (`~/.config/proto-studio/owner-policy.json`): a NEW prototype marked as that decision says, bound for `<his account>/<name><suffix>`, may be published while the gate still waits for a person's look, as long as nothing failed and nothing is unverified. `release-check --first` answers for a repository that does not exist yet (the name must be free, the history clean), `release-check` for every later push (only into the repository this prototype made). Without that file nothing of this exists.

`checks` is where a game's own invariants go (a level generator's output is current, a table matches the pictures). A new kind of
request that keeps coming back becomes a check here, not a habit.

## Order of work

1. `studio ticket new ...`, fill it in, `studio ticket check <id>`. Commit before the ticket: its `base` is the commit it was opened on.
2. Do the work, only in the allowed parts. Needs more? A person widens: `studio ticket widen`.
3. `studio gate --ticket <id>`. Red: repair the cause, never the check.
4. Pictures changed on purpose: show them to the person; they run or dictate `studio baseline accept --by <them> --why "..." --ticket <id>`.
5. `studio ticket sign` for each point that waits for a person, in their words.
6. `studio gate --ticket <id>` again until green, then `studio evidence --ticket <id>`.

Working files are in `.studio/` (not in git): `run/shots`, `run/diff`, `run/lines`, `last-gate.json`.
