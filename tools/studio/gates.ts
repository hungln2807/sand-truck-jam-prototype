/** The gates that need no browser: was only the agreed part touched, do the rules hold, may this leave the computer. */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, WORK, apply, at, config, declaredEvents, git, gitOk, holds, layerOf, lines, listFiles, loadGame, ownerPolicy, policyGap, readJson, result, run, sha, stable, tracked, type Finding, type GateResult, type Op } from './lib';
import type { Line, Ticket } from './ticket';

const FREE = ['studio', 'docs'];

/** Every file that differs from the commit the change started from, tracked or new. */
export function changedSince(base: string): string[] {
    const known = lines(git(['diff', '--name-only', base]));
    const fresh = lines(git(['ls-files', '--others', '--exclude-standard']));
    return [...new Set([...known, ...fresh])].sort();
}

/** What a kept play does, move by move: the events of each move, and everything the rules know at the end. */
async function trace(root: string, plays: Record<string, unknown[]>): Promise<Record<string, { moves: string[]; end: string } | { gone: true } | { broke: string }>> {
    const { game, seed, levels } = await loadGame(root);
    const out: Record<string, any> = {};
    for (const [id, play] of Object.entries(plays)) {
        const found = levels.find((one) => one.id === id);
        if (!found) {
            out[id] = { gone: true };
            continue;
        }
        try {
            const rules = game.createGame(found.level, seed);
            out[id] = { moves: play.map((move) => stable(apply(rules, move))), end: stable(rules.snapshot()) };
        } catch (error) {
            out[id] = { broke: String((error as Error).message ?? error) };
        }
    }
    return out;
}

export async function scopeGate(ticket?: Ticket): Promise<GateResult> {
    if (!ticket) return result('scope', [{ level: 'info', say: 'No ticket: nothing was promised, so nothing to hold the change against.' }], { status: 'skipped' });
    const found: Finding[] = [];
    const map = config().layers;
    const changed = changedSince(ticket.base);
    const allowed = new Set([...ticket.layers, ...FREE]);
    const byLayer: Record<string, string[]> = {};
    for (const file of changed) (byLayer[layerOf(file, map)] ??= []).push(file);
    for (const [layer, files] of Object.entries(byLayer)) {
        if (allowed.has(layer)) continue;
        found.push({ level: 'error', say: `The ticket allows ${ticket.layers.join(', ')}, but ${layer} was changed: ${files.slice(0, 6).join(', ')}${files.length > 6 ? ` and ${files.length - 6} more` : ''}.`, where: `take the change back, or have a person widen the ticket: studio ticket widen ${ticket.id}` });
    }
    if ((byLayer.rules || byLayer.tuning) && !changed.includes('docs/gdd/rules.md')) {
        found.push({ level: 'error', say: 'The rules or their numbers changed, the rules in words did not.', where: 'docs/gdd/rules.md' });
    }

    // What must play exactly as before: named levels when behaviour may change, every level when it may not.
    const behaviour = ticket.layers.some((layer) => ['rules', 'tuning', 'levels'].includes(layer));
    const baseRoot = join(WORK, 'base');
    rmSync(baseRoot, { recursive: true, force: true });
    mkdirSync(baseRoot, { recursive: true });
    const packed = run('sh', ['-c', `git archive ${ticket.base} src | tar -x -C "${baseRoot}"`]);
    if (packed.code !== 0) return result('scope', [...found, { level: 'error', say: 'The game as it was at the start of the ticket could not be read.', where: packed.out.slice(-300) }]);
    const before = await loadGame(baseRoot);
    const guard = behaviour ? ticket.protect : before.levels.map((one) => one.id);
    const plays: Record<string, unknown[]> = {};
    for (const id of guard) {
        const kept = before.levels.find((one) => one.id === id)?.win;
        if (kept) plays[id] = kept;
        else found.push({ level: 'error', say: `Level ${id} cannot be guarded: it had no kept win when the ticket started.`, where: 'keep wins first (studio wins), commit, then open the ticket' });
    }
    const [was, now] = [await trace(baseRoot, plays), await trace(ROOT, plays)];
    for (const id of Object.keys(plays)) {
        const [old, cur] = [was[id] as any, now[id] as any];
        if (cur.gone) found.push({ level: 'error', say: `Level ${id} was to stay as it is, and is gone.` });
        else if (cur.broke) found.push({ level: 'error', say: `Level ${id} was to stay as it is, and the rules now break on it: ${cur.broke}` });
        else if (stable(old) !== stable(cur)) {
            const move = old.moves.findIndex((events: string, i: number) => events !== cur.moves[i]);
            found.push({ level: 'error', say: `Level ${id} no longer plays as before${move >= 0 ? `: move ${move + 1} of its kept win now does something else` : ': the same moves end in another position'}.`, where: move >= 0 ? `was ${old.moves[move].slice(0, 160)} · is ${String(cur.moves[move]).slice(0, 160)}` : undefined });
        }
    }
    return result('scope', found, { numbers: { changed: changed.length, byLayer: Object.fromEntries(Object.entries(byLayer).map(([layer, files]) => [layer, files.length])), guarded: Object.keys(plays) } });
}

export async function rulesGate(): Promise<GateResult> {
    const found: Finding[] = [];
    const numbers: Record<string, unknown> = {};
    const types = run('npx', ['tsc', '--noEmit']);
    if (types.code !== 0) found.push({ level: 'error', say: 'The code does not hold together (typecheck).', where: types.out.trim().split('\n').slice(0, 6).join(' | ') });
    const scripts = readJson(join(ROOT, 'package.json')).scripts ?? {};
    if (scripts['port:check']) {
        // The kit's script is `tsx tools/port/check.ts`; run the same file with tsx as a loader, which also works inside a sandbox.
        const port = existsSync(join(ROOT, 'tools/port/check.ts')) ? run('node', ['--import', 'tsx', 'tools/port/check.ts']) : run('npm', ['run', '--silent', 'port:check']);
        numbers.portCheck = port.out.trim().split('\n').slice(-1)[0];
        if (port.code !== 0) found.push({ level: 'error', say: 'The kit\'s own check of the rules and levels is red (npm run port:check).', where: port.out.trim().split('\n').slice(-8).join(' | ') });
    } else found.push({ level: 'warn', say: 'This prototype has no port:check: it is not in the shape of the proto-kit.' });

    let loaded;
    try {
        loaded = await loadGame();
    } catch (error) {
        return result('rules', [...found, { level: 'error', say: 'The rules or a level file cannot be loaded.', where: String((error as Error).message ?? error).slice(0, 300) }], { numbers });
    }
    const { game, seed, levels, source } = loaded;
    const seen = new Set<string>();
    for (const { id, level, win } of levels) {
        try {
            if (!win) found.push({ level: 'error', say: `Level ${id} has no kept win.`, where: `studio wins   (writes src/levels/wins/${id}.json from the solver; or play it and save window.lastWin)` });
            else {
                const rules = game.createGame(level, seed);
                win.forEach((move, i) => {
                    const events = apply(rules, move);
                    for (const event of events) seen.add(event.type);
                    if (events[0]?.type === 'refused') found.push({ level: 'error', say: `Level ${id}: move ${i + 1} of its kept win is no longer allowed.`, where: `src/levels/wins/${id}.json` });
                });
                if (rules.status !== 'won') found.push({ level: 'error', say: `Level ${id}: its kept win no longer wins (ends ${rules.status}).`, where: `src/levels/wins/${id}.json` });
            }
            // Players who tap anything: the rules must never break, and must offer nothing once it is over.
            for (let player = 0; player < 20; player++) {
                const rules = game.createGame(level, seed);
                let dice = (player + 1) * 2654435761 % 4294967296;
                for (let move = 0; move < 600 && rules.status === 'playing'; move++) {
                    const offered = rules.actions();
                    if (offered.length === 0) {
                        if (game.PORT.mode !== 'realtime') found.push({ level: 'error', say: `Level ${id}: the game goes on but offers no move.`, where: `after ${move} random moves` });
                        break;
                    }
                    dice = (dice * 1664525 + 1013904223) % 4294967296;
                    for (const event of rules.input(offered[dice % offered.length])) seen.add(event.type);
                }
                if (rules.status !== 'playing' && rules.actions().length > 0) found.push({ level: 'error', say: `Level ${id}: it is over (${rules.status}) and still offers moves.` });
            }
        } catch (error) {
            found.push({ level: 'error', say: `Level ${id}: the rules break while playing.`, where: String((error as Error).stack ?? error).split('\n').slice(0, 2).join(' ') });
        }
    }
    const never = declaredEvents(source).filter((type) => !seen.has(type) && type !== 'refused');
    if (never.length) found.push({ level: 'warn', say: `Written in the rules, but it happened in no kept win and no random play: ${never.join(', ')}.`, where: 'src/core/game.ts, type GameEvent' });

    // Everything a level names has to be there.
    const settings = config();
    for (const rule of settings.assets) {
        const used = new Set<string>();
        for (const { id, level } of levels) {
            const named = at(level, rule.in);
            for (const name of (Array.isArray(named) ? named : [named]).filter((one) => one != null)) {
                const file = rule.file.replace('{}', String(name));
                used.add(file);
                if (!existsSync(join(ROOT, file))) found.push({ level: 'error', say: `Level ${id} asks for a picture or sound that is not there: ${file}`, where: `src/levels/${id}.json, ${rule.in}` });
            }
        }
        const [front, back] = [rule.file.split('{}')[0], rule.file.split('{}')[1] ?? ''];
        const spare = listFiles(join(ROOT, dirname(`${front}x`))).map((file) => file.replace(`${ROOT}/`, '')).filter((file) => file.startsWith(front) && file.endsWith(back) && !used.has(file));
        if (spare.length) found.push({ level: 'warn', say: `${spare.length} file(s) no level uses: ${spare.slice(0, 5).map((file) => basename(file)).join(', ')}${spare.length > 5 ? ' ...' : ''}.` });
    }
    for (const check of settings.checks) {
        const done = run('sh', ['-c', check.run]);
        if (done.code !== 0) found.push({ level: 'error', say: `This game's own check is red: ${check.name}.`, where: done.out.trim().split('\n').slice(-4).join(' | ') });
    }
    numbers.levels = levels.length;
    numbers.keptWins = levels.filter((one) => one.win).length;
    return result('rules', found, { numbers });
}

const SECRETS: [string, RegExp][] = [
    ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
    ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
    ['a Google key', /\bAIza[0-9A-Za-z_-]{35}\b/],
    ['a key or password written out', /(api[_-]?key|secret|passw(or)?d|access[_-]?token)["']?\s*[:=]\s*["'][^"'\s]{16,}["']/i]
];
const REFERENCE = /(^|\/)(reference|references|frames|ref-frames)\/|\.(mp4|mov|webm|mkv)$/i;

/** What the history holds that the tree no longer shows: a first publish sends every commit. One line per finding; none = clean. */
export function historyFindings(): string[] {
    const out = new Set<string>();
    const now = new Set(tracked());
    for (const file of new Set(lines(git(['log', '--all', '--diff-filter=AD', '--name-only', '--format='])))) {
        if (!now.has(file) && REFERENCE.test(file) && !file.startsWith('docs/') && !file.startsWith('tools/')) out.add(`an earlier commit holds material of the game we follow: ${file}`);
        if (file.startsWith('.studio/')) out.add(`an earlier commit holds working files of the studio: ${file}`);
    }
    const log = run('git', ['log', '--all', '-p', '--no-color', '--format=commit %h']);
    if (log.code !== 0) return [...out, 'the history could not be read'];
    let file = '';
    for (const line of log.out.split('\n')) {
        if (line.startsWith('+++ ')) file = line.slice(6);
        else if (line.startsWith('+') && !file.startsWith('tools/studio/')) for (const [what, pattern] of SECRETS) if (pattern.test(line)) out.add(`an earlier commit holds what looks like ${what}: ${file}`);
    }
    return [...out];
}
export async function safetyGate(): Promise<GateResult> {
    const found: Finding[] = [];
    const settings = config();
    const files = tracked();
    let status: GateResult['status'] | undefined;
    for (const file of files) {
        if (file.startsWith('.studio/')) found.push({ level: 'error', say: 'Working files of the studio are in the repository.', where: `${file}: add .studio to .gitignore` });
        if (REFERENCE.test(file) && !file.startsWith('docs/') && !file.startsWith('tools/')) found.push({ level: 'error', say: 'Material of the game we follow (frames, video) must not be in the repository.', where: file });
        const size = statSync(join(ROOT, file)).size;
        if (size > 8 * 1024 * 1024) found.push({ level: 'warn', say: `A very large file (${Math.round(size / 1048576)} MB).`, where: file });
        if (size > 1024 * 1024 || /\.(png|jpe?g|webp|gif|ttf|otf|woff2?|mp3|ogg|wav|ico)$/i.test(file) || file === 'package-lock.json') continue;
        const text = readFileSync(join(ROOT, file), 'utf8');
        for (const [what, pattern] of SECRETS) if (pattern.test(text) && !file.startsWith('tools/studio/')) found.push({ level: 'error', say: `Looks like ${what}.`, where: file });
        if (/\/Users\/[A-Za-z0-9._-]+\/|[A-Z]:\\Users\\/.test(text) && !file.startsWith('tools/studio/')) found.push({ level: 'warn', say: 'A path of somebody\'s own computer is written in a file.', where: file });
    }

    // Files copied from sources that are private. Fine in a private repository, a person's decision in a public one.
    const known = new Set<string>();
    let unread = 0;
    for (const folder of settings.privateSources) {
        const place = join(ROOT, folder);
        if (!existsSync(place)) unread++;
        for (const file of listFiles(place)) if (!file.includes('/node_modules/') && statSync(file).size > 200) known.add(sha(readFileSync(file)));
    }
    const copied = files.filter((file) => statSync(join(ROOT, file)).size > 200 && known.has(sha(readFileSync(join(ROOT, file)))));
    const open = settings.publish.visibility === 'public';
    const policy = ownerPolicy();
    const allowedBy = settings.publish.privateSourcesAllowedBy ?? (policy?.privateSourcesAllowed && policyGap(policy, settings) === '' ? `${policy.decidedBy}, standing decision of ${policy.decidedOn}` : undefined);
    if (open && unread > 0) {
        status = 'unverified';
        found.push({ level: 'warn', say: `This prototype is to be public, and ${unread} private source folder(s) named in studio.config.json are not on this computer: copied files cannot be ruled out.` });
    }
    if (copied.length && open && !allowedBy) {
        found.push({ level: 'error', say: `${copied.length} file(s) are copies from private sources, and this prototype is to be public.`, where: `${copied.slice(0, 5).join(', ')} ... a person allows it in studio.config.json (publish.privateSourcesAllowedBy), or it stays private` });
    } else if (copied.length) found.push({ level: 'info', say: `${copied.length} file(s) are copies from private sources (${open ? `allowed by ${allowedBy}` : 'the prototype is private'}).` });

    // Where it would go.
    const origin = gitOk(['remote', 'get-url', 'origin']) ? git(['remote', 'get-url', 'origin']) : '';
    const repo = settings.publish.repo ?? origin.replace(/(\.git)?$/, '').replace(/.*github\.com[:/]/, '');
    if (!origin) found.push({ level: 'info', say: 'No remote yet: nothing can leave this computer.' });
    else {
        if (settings.publish.repo && !origin.includes(settings.publish.repo)) found.push({ level: 'error', say: `The remote is ${origin}, studio.config.json says ${settings.publish.repo}.` });
        const seen = run('gh', ['repo', 'view', repo, '--json', 'visibility', '-q', '.visibility']);
        if (seen.code !== 0) {
            status = 'unverified';
            found.push({ level: 'warn', say: `Could not ask GitHub whether ${repo} is private or public.`, where: seen.out.trim().split('\n')[0]?.slice(0, 160) });
        } else if (seen.out.trim().toLowerCase() !== settings.publish.visibility) {
            found.push({ level: 'error', say: `${repo} is ${seen.out.trim().toLowerCase()} on GitHub, this prototype is marked ${settings.publish.visibility}.`, where: 'studio.config.json, publish.visibility: a person decides which is right' });
        }
    }
    return result('safety', found, { status: found.some((one) => one.level === 'error') ? 'fail' : status, numbers: { files: files.length, copiedFromPrivate: copied.length, visibility: settings.publish.visibility, repo: repo || null } });
}

export interface LineResult { id: string; status: GateResult['status']; how: string; seen?: unknown; file?: string }

/** The points of a ticket that the rules, the numbers or a level file can prove without a screen. */
export async function proveLines(ticket: Ticket): Promise<LineResult[]> {
    const out: LineResult[] = [];
    const { game, seed, levels } = await loadGame();
    for (const line of ticket.accept as Line[]) {
        try {
            if (line.kind === 'tuning') {
                const tuning = ((await import(`${pathToFileURL(join(ROOT, 'src/core/tuning.ts')).href}?t=${Date.now()}`)) as any).TUNING;
                const seen = tuning[line.name!];
                out.push({ id: line.id, status: holds(seen, line.op as Op, line.value) ? 'pass' : 'fail', how: `src/core/tuning.ts: ${line.name} ${line.op} ${stable(line.value)}`, seen });
            } else if (line.kind === 'level') {
                const level = levels.find((one) => one.id === line.level);
                const seen = level ? at(level.level, line.path!) : undefined;
                out.push({ id: line.id, status: level && holds(seen, line.op as Op, line.value) ? 'pass' : 'fail', how: `src/levels/${line.level}.json: ${line.path} ${line.op} ${stable(line.value)}`, seen: level ? seen : 'no such level' });
            } else if (line.kind === 'rules') {
                const level = levels.find((one) => one.id === line.level);
                if (!level) throw new Error(`no level ${line.level}`);
                const moves = line.play === 'win' ? level.win : (line.play as unknown[]);
                if (!moves) throw new Error(`level ${line.level} has no kept win`);
                const rules = game.createGame(level.level, seed);
                const events = moves.flatMap((move) => apply(rules, move));
                const state = { snapshot: rules.snapshot(), status: rules.status, events: events.map((event) => event.type) };
                const misses = line.expect!.filter((want) => !holds(at((state as any)[want.in ?? 'snapshot'], want.path ?? ''), want.op as Op, want.value));
                out.push({ id: line.id, status: misses.length ? 'fail' : 'pass', how: `the rules alone, level ${line.level}, ${line.play === 'win' ? 'its kept win' : `${moves.length} moves`}: ${line.expect!.map((want) => `${want.in ?? 'snapshot'}${want.path ? `.${want.path}` : ''} ${want.op} ${stable(want.value)}`).join('; ')}`, seen: misses.length ? misses.map((want) => ({ [`${want.in ?? 'snapshot'}.${want.path ?? ''}`]: at((state as any)[want.in ?? 'snapshot'], want.path ?? '') })) : 'as expected' });
            }
        } catch (error) {
            out.push({ id: line.id, status: 'fail', how: 'could not be tried', seen: String((error as Error).message ?? error) });
        }
    }
    return out;
}
