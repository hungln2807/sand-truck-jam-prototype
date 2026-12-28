/** What every part of the studio shares: files, git, the rules of the game, and how a result is written down. Run from the prototype's root. */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOT = process.cwd();
/** A sandboxed shell often lacks the folders where git, gh, python with Pillow and ImageMagick live. */
const PATH = [...['/opt/homebrew/bin', '/usr/local/bin'].filter((folder) => existsSync(folder) && !(process.env.PATH ?? '').split(':').includes(folder)), process.env.PATH ?? ''].join(':');
process.env.PATH = PATH;
export const WORK = join(ROOT, '.studio');

export type Level = 'error' | 'warn' | 'info';
export interface Finding { level: Level; say: string; where?: string }
/** pass: proven. fail: proven wrong. unverified: could not be tried here. waits: only a person can say. skipped: does not apply. */
export type Status = 'pass' | 'fail' | 'unverified' | 'waits' | 'skipped';
export interface GateResult { gate: string; status: Status; findings: Finding[]; numbers?: Record<string, unknown>; files?: string[] }

export function result(gate: string, findings: Finding[], more: Partial<GateResult> = {}): GateResult {
    const status: Status = more.status ?? (findings.some((one) => one.level === 'error') ? 'fail' : 'pass');
    return { gate, findings, ...more, status };
}

export const readJson = (file: string): any => JSON.parse(readFileSync(file, 'utf8'));
export function writeJson(file: string, value: unknown): void {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
export function writeText(file: string, text: string): void {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
}
export const sha = (data: string | Buffer): string => createHash('sha1').update(data).digest('hex');

/** Runs a program. Never throws: the exit code and what it printed come back. */
export function run(program: string, args: string[], cwd = ROOT, env: Record<string, string> = {}): { code: number; out: string } {
    const done = spawnSync(program, args, { cwd, encoding: 'utf8', env: { ...process.env, PATH: PATH, ...env }, maxBuffer: 64 * 1024 * 1024 });
    return { code: done.status ?? 1, out: `${done.stdout ?? ''}${done.stderr ?? ''}${done.error ? String(done.error) : ''}` };
}
export function git(args: string[], cwd = ROOT): string {
    return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}
export function gitOk(args: string[], cwd = ROOT): boolean {
    return spawnSync('git', args, { cwd, stdio: 'ignore' }).status === 0;
}
export const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

/** Same value, same text: keys in order. */
export function stable(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value as object).sort().map((key) => `${JSON.stringify(key)}:${stable((value as any)[key])}`).join(',')}}`;
    return JSON.stringify(value) ?? 'null';
}

/** `a.b[2].c`, and `a[].b` for every item of a list. The second gives a list. */
export function at(value: any, path: string): any {
    if (!path) return value;
    let now: any[] = [value];
    let many = false;
    for (const part of path.replace(/\[(\d*)\]/g, '.[$1]').split('.').filter(Boolean)) {
        if (part === '[]') {
            many = true;
            now = now.flatMap((one) => (Array.isArray(one) ? one : []));
        } else {
            const key = part.startsWith('[') ? Number(part.slice(1, -1)) : part;
            now = now.map((one) => (one == null ? undefined : one[key]));
        }
    }
    return many ? now : now[0];
}

export type Op = 'is' | 'not' | 'gte' | 'lte' | 'gt' | 'lt' | 'has' | 'length';
export function holds(seen: any, op: Op, wanted: any): boolean {
    if (op === 'is') return stable(seen) === stable(wanted);
    if (op === 'not') return stable(seen) !== stable(wanted);
    if (op === 'has') return Array.isArray(seen) ? seen.some((one) => stable(one) === stable(wanted)) : String(seen).includes(String(wanted));
    if (op === 'length') return (seen?.length ?? -1) === wanted;
    if (typeof seen !== 'number') return false;
    return op === 'gte' ? seen >= wanted : op === 'lte' ? seen <= wanted : op === 'gt' ? seen > wanted : seen < wanted;
}

export interface Config {
    viewports: { name: string; width: number; height: number; scale: number }[];
    levelUrl: string;
    storage: Record<string, string>;
    assets: { in: string; file: string }[];
    checks: { name: string; run: string }[];
    fpsFloor: number;
    shotsMaxChanged: number;
    layers: [string, string][];
    publish: { visibility: 'private' | 'public'; repo?: string; privateSourcesAllowedBy?: string; autoPush?: boolean; orgs?: string[] };
    privateSources: string[];
}
/** First match wins. A game may put its own lines in front with `layers` of studio.config.json. */
const LAYERS: [string, string][] = [
    ['studio/', 'studio'], ['studio.config.json', 'studio'],
    ['src/core/tuning.ts', 'tuning'], ['src/core/', 'rules'],
    ['src/levels/', 'levels'], ['src/economy.ts', 'economy'],
    ['src/', 'view'], ['index.html', 'view'],
    ['public/', 'art'], ['docs/', 'docs']
];
export function config(): Config {
    const file = join(ROOT, 'studio.config.json');
    const own = existsSync(file) ? readJson(file) : {};
    return {
        viewports: own.viewports ?? [{ name: 'phone', width: 390, height: 844, scale: 2 }],
        levelUrl: own.levelUrl ?? '/?level={n}',
        storage: own.storage ?? {},
        assets: own.assets ?? [],
        checks: own.checks ?? [],
        fpsFloor: own.fpsFloor ?? 45,
        shotsMaxChanged: own.shotsMaxChanged ?? 0.002,
        layers: [...(own.layers ?? []), ...LAYERS],
        publish: own.publish ?? { visibility: 'private' },
        privateSources: own.privateSources ?? []
    };
}
/** The owner's standing decision about publishing new prototypes. It lives outside every prototype; without the file there is none. */
export interface OwnerPolicy { decidedBy: string; decidedOn: string; words?: string; account: string; visibility: 'private' | 'public'; auto: boolean; privateSourcesAllowed?: boolean; since: string; repoSuffix?: string }
export function ownerPolicy(): OwnerPolicy | null {
    const file = resolve(process.env.STUDIO_OWNER_POLICY ?? join(homedir(), '.config/proto-studio/owner-policy.json'));
    // The owner's decision is never a file of the prototype itself: one found inside it does not count.
    if (!existsSync(file) || file === ROOT || file.startsWith(`${ROOT}/`)) return null;
    let own: OwnerPolicy | undefined;
    try {
        own = readJson(file).publish;
    } catch {
        return null;
    }
    const whole = own && own.auto === true && own.account && own.decidedBy && own.decidedOn && !Number.isNaN(Date.parse(own.since ?? '')) && (own.visibility === 'public' || own.visibility === 'private');
    return whole ? own! : null;
}
/** Why the standing decision does not cover this prototype; '' when it does. It covers a NEW prototype, marked as decided, bound for `<account>/<name><suffix>`. */
export function policyGap(policy: OwnerPolicy, settings: Config): string {
    if (settings.publish.visibility !== policy.visibility) return `it is marked ${settings.publish.visibility}, the decision is for ${policy.visibility}`;
    const [account, name, ...more] = (settings.publish.repo ?? '').split('/');
    if (!name || more.length) return 'studio.config.json names no repository (publish.repo)';
    if (account !== policy.account) return `${settings.publish.repo} is not under ${policy.account}`;
    if (policy.repoSuffix && (!name.endsWith(policy.repoSuffix) || name === policy.repoSuffix)) return `the repository's name must end with ${policy.repoSuffix}`;
    if (!/^[A-Za-z0-9._-]+$/.test(name)) return `${name} is not a repository name`;
    const roots = gitOk(['rev-parse', 'HEAD']) ? lines(git(['log', '--max-parents=0', '--format=%cI', 'HEAD'])) : [];
    if (!roots.length) return 'the prototype has no commit yet';
    if (roots.some((when) => Date.parse(when) < Date.parse(policy.since))) return `the prototype was begun before the decision (${policy.decidedOn}): it is not a new one`;
    return '';
}
/** Which part of the game a file belongs to. What nobody named is tooling. */
export function layerOf(file: string, map: [string, string][]): string {
    return map.find(([start]) => file === start || file.startsWith(start))?.[1] ?? 'tooling';
}

export type Move = any;
export interface Rules { status: string; actions(): any[]; input(action: any): any[]; step?(): any[]; snapshot(): any }
export interface Game { createGame(level: any, seed: number): Rules; PORT: { mode: string; paid?: string[] } }

/** The rules, the levels in playing order and their kept wins, of this folder or of another copy of the game. */
export async function loadGame(root = ROOT): Promise<{ game: Game; seed: number; levels: { id: string; level: any; win: Move[] | null }[]; solve?: (level: any, seed: number) => any[] | null; source: string }> {
    const source = readFileSync(join(root, 'src/core/game.ts'), 'utf8');
    const game = (await import(`${pathToFileURL(join(root, 'src/core/game.ts')).href}?at=${Date.now()}${Math.random()}`)) as Game;
    const seedText = existsSync(join(root, 'src/levels.ts')) ? readFileSync(join(root, 'src/levels.ts'), 'utf8') : '';
    const seed = Number(/LEVEL_SEED\s*=\s*(\d+)/.exec(seedText)?.[1] ?? 1);
    const order: string[] = readJson(join(root, 'src/levels/order.json'));
    const levels = order.map((id) => {
        const kept = join(root, 'src/levels/wins', `${id}.json`);
        return { id, level: readJson(join(root, 'src/levels', `${id}.json`)), win: existsSync(kept) ? (readJson(kept).play as Move[]) : null };
    });
    const solver = join(root, 'src/core/solve.ts');
    const solve = existsSync(solver) ? ((await import(pathToFileURL(solver).href)) as any).solve : undefined;
    return { game, seed, levels, solve, source };
}
/** One move of a kept play: an action, or in a real-time game ["input", action] or ["step"]. What happened comes back. */
export function apply(rules: Rules, move: Move): any[] {
    if (Array.isArray(move)) return move[0] === 'step' ? rules.step!() : rules.input(move[1]);
    return rules.input(move);
}
export const actionOf = (move: Move): any => (Array.isArray(move) ? move[1] : move);

/** Every kind of thing that the rules say can happen, read from `type GameEvent`. */
export function declaredEvents(source: string): string[] {
    const block = /export type GameEvent\s*=([\s\S]*?);\s*\n/.exec(source)?.[1] ?? '';
    return [...block.matchAll(/type:\s*'([^']+)'/g)].map((match) => match[1]);
}

export function tracked(cwd = ROOT): string[] {
    return lines(git(['ls-files', '--cached', '--others', '--exclude-standard'], cwd)).filter((file) => existsSync(join(cwd, file)));
}
export function listFiles(dir: string): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath ?? (entry as any).path, entry.name));
}
export const rel = (file: string): string => resolve(file).replace(`${ROOT}/`, '');
