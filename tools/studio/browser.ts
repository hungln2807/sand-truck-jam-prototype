/** The gates that need a screen: a real browser plays the built game with real touches, and its pictures are held against the accepted ones. */
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { ROOT, WORK, actionOf, apply, at, config, holds, loadGame, readJson, rel, result, run, sha, stable, type Finding, type GateResult, type Op } from './lib';
import type { LineResult } from './gates';
import type { Line, Ticket } from './ticket';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

export interface Shot { name: string; viewport: string; file: string; baseline: string; status: 'same' | 'changed' | 'new'; ratio: number; diff?: string }
export interface BrowserOut { interaction: GateResult; visual: GateResult; lines: LineResult[]; shots: Shot[] }

/**
 * Gives a browser context the built game under an address of its own, without a server: every request for that address is answered
 * from the folder. Nothing listens on any port, so it also works where a sandbox forbids that.
 */
const SITE = 'https://studio.test';
async function mount(context: any, dir: string): Promise<{ url: string; missing: string[] }> {
    const missing: string[] = [];
    const realDir = realpathSync(dir);
    await context.route(`${SITE}/**`, async (route: any) => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname);
        let file = resolve(dir, `.${path}`);
        if (path.endsWith('/')) file = join(file, 'index.html');
        // Only what lies in the built folder itself is given out: no way up and out of it, no link leading elsewhere.
        const inside = file.startsWith(`${realDir}${sep}`) && existsSync(file) && statSync(file).isFile() && realpathSync(file).startsWith(`${realDir}${sep}`);
        if (inside) await route.fulfill({ status: 200, path: file, contentType: TYPES[extname(file)] ?? 'application/octet-stream', headers: { 'cache-control': 'no-store' } });
        else {
            if (!path.includes('favicon')) missing.push(path);
            await route.fulfill({ status: 404, body: '' });
        }
    });
    return { url: SITE, missing };
}

/** Extra switches for the browser, from studio.config.json (`browserArgs`). Only the owner adds any: they can lower the browser's own protection. */
function browserArgs(): string[] {
    const file = join(ROOT, 'studio.config.json');
    return existsSync(file) ? (readJson(file).browserArgs ?? []) : [];
}

async function launch(args = browserArgs()): Promise<{ browser?: any; why?: string; tries: string[] }> {
    let chromium: any;
    try {
        ({ chromium } = await import('playwright-core'));
    } catch {
        return { why: 'playwright-core is not installed in this prototype (npm install --save-dev playwright-core).', tries: [] };
    }
    const tries: string[] = [];
    for (const channel of ['chrome', 'msedge', undefined]) {
        try {
            return { browser: await chromium.launch({ channel, headless: true, args }), tries };
        } catch (error) {
            tries.push(`${channel ?? "playwright's own chromium"}: ${String((error as Error).message ?? error).split('\n').filter((line) => line.trim()).slice(0, 2).join(' / ').slice(0, 260)}`);
        }
    }
    return { why: `No browser could be started here. ${tries.join(' · ')}`, tries };
}

/** For `studio doctor`: can this computer do what the interaction gate needs, step by step, and if not, at which step. */
export async function probe(): Promise<{ ok: boolean; lines: string[] }> {
    const lines: string[] = [];
    mkdirSync(join(WORK, 'probe'), { recursive: true });
    writeFileSync(join(WORK, 'probe', 'index.html'), '<canvas id="c"></canvas>');
    const started = await launch();
    let ok = false;
    if (!started.browser) {
        lines.push(`NO   a browser starts. ${started.why}`);
        if (started.tries.length && !browserArgs().includes('--no-sandbox')) {
            const bare = await launch(['--no-sandbox']);
            lines.push(bare.browser ? '?    it WOULD start with the browser\'s own sandbox switched off ("browserArgs": ["--no-sandbox"] in studio.config.json). That is the owner\'s decision, not yours.' : `NO   not even with --no-sandbox. ${bare.tries[0] ?? bare.why}`);
            await bare.browser?.close();
        }
    } else {
        lines.push(`ok   a browser starts${browserArgs().length ? ` (with ${browserArgs().join(' ')})` : ''}`);
        try {
            const context = await started.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
            const site = await mount(context, join(WORK, 'probe'));
            const page = await context.newPage();
            await page.goto(`${site.url}/`);
            const drawn = await page.evaluate('(() => { const c = document.getElementById("c"); return !!(c.getContext("webgl2") || c.getContext("webgl")); })()');
            lines.push(drawn ? 'ok   the page loads and WebGL draws' : 'NO   the page loads, but WebGL is not available: a Phaser game will not draw');
            ok = !!drawn;
        } catch (error) {
            lines.push(`NO   the browser cannot open the local page: ${String((error as Error).message ?? error).split('\n')[0].slice(0, 200)}`);
        }
        await started.browser.close();
    }
    return { ok, lines };
}

/** tsx gives every function a name through a helper the page does not have. This gives the page one. */
const NAMED = 'globalThis.__name ??= (named) => named;';

const hook = (page: any, name: string, ...args: unknown[]): Promise<any> => page.evaluate(([call, given]: [string, unknown[]]) => (window as any).__studio[call](...given), [name, args]);

async function open(context: any, url: string, problems: string[]): Promise<any> {
    const page = await context.newPage();
    await page.addInitScript(NAMED);
    page.on('console', (message: any) => {
        if (message.type() === 'error' && !/favicon|Failed to load resource/.test(message.text())) problems.push(`console: ${message.text().slice(0, 200)}`);
    });
    page.on('pageerror', (error: Error) => problems.push(`error in the page: ${String(error.message ?? error).slice(0, 200)}`));
    await page.goto(url);
    return page;
}
async function hooked(page: any): Promise<boolean> {
    try {
        await page.waitForFunction(() => typeof (window as any).__studio?.status === 'function' && (window as any).__studio.status() != null, null, { timeout: 12000 });
        return true;
    } catch {
        return false;
    }
}
async function rest(page: any): Promise<boolean> {
    let calm = 0;
    for (let i = 0; i < 60 && calm < 3; i++) {
        calm = (await hook(page, 'idle')) ? calm + 1 : 0;
        await page.waitForTimeout(80);
    }
    return calm >= 3;
}
/** Waits until the game on the screen knows exactly what the rules say it should. null: it does. Otherwise the first part that differs. */
async function agrees(page: any, wanted: any): Promise<string | null> {
    const text = stable(wanted);
    let seen: any;
    for (const end = Date.now() + 3000; Date.now() < end; ) {
        seen = await hook(page, 'snapshot');
        if (stable(seen) === text) return null;
        await page.waitForTimeout(20);
    }
    const key = Object.keys(wanted).find((one) => stable(wanted[one]) !== stable(seen?.[one])) ?? '?';
    return `${key}: the rules say ${stable(wanted[key]).slice(0, 120)}, the screen has ${stable(seen?.[key]).slice(0, 120)}`;
}
async function touch(page: any, action: unknown): Promise<string | null> {
    const point = await hook(page, 'locate', action);
    if (!point) return `${stable(action)} cannot be touched: it has no place on the screen`;
    await page.touchscreen.tap(point.x, point.y);
    return null;
}

/** What a finger does in a `page` line of a ticket. Sizes are in the page's own points, as a phone reports them. */
async function doSteps(page: any, cdp: any, steps: Record<string, any>[], level: { level: any; win: unknown[] | null }): Promise<void> {
    const send = (type: string, touchPoints: unknown[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    for (const step of steps) {
        if (step.wait != null) await page.waitForTimeout(step.wait);
        else if (step.tap) {
            const wrong = await touch(page, step.tap);
            if (wrong) throw new Error(wrong);
            await page.waitForTimeout(step.then ?? 120);
        } else if (step.tapAt) {
            await page.touchscreen.tap(step.tapAt[0], step.tapAt[1]);
            await page.waitForTimeout(step.then ?? 120);
        } else if (step.play) {
            const moves = step.play === 'win' ? level.win : step.play;
            if (!moves) throw new Error('this level has no kept win to play');
            for (const move of moves.slice(0, step.moves ?? moves.length)) {
                const wrong = await touch(page, actionOf(move));
                if (wrong) throw new Error(wrong);
                await page.waitForTimeout(step.gap ?? 60);
            }
        } else if (step.pinch) {
            const [x, y] = step.pinch.at;
            const two = (apart: number) => [{ x: x - apart / 2, y, id: 1 }, { x: x + apart / 2, y, id: 2 }];
            await send('touchStart', two(step.pinch.from));
            for (let i = 1; i <= 6; i++) {
                await send('touchMove', two(step.pinch.from + ((step.pinch.to - step.pinch.from) * i) / 6));
                await page.waitForTimeout(25);
            }
            // touchEnd names the fingers that leave. keep: one finger stays down and can go on to drag.
            await send('touchEnd', step.pinch.keep ? [two(step.pinch.to)[0]] : two(step.pinch.to));
            await page.waitForTimeout(60);
        } else if (step.drag) {
            const [fromX, fromY] = step.drag.from;
            const [toX, toY] = step.drag.to;
            const id = step.drag.finger ?? 1;
            if (!step.drag.held) await send('touchStart', [{ x: fromX, y: fromY, id }]);
            for (let i = 1; i <= 6; i++) {
                await send('touchMove', [{ x: fromX + ((toX - fromX) * i) / 6, y: fromY + ((toY - fromY) * i) / 6, id }]);
                await page.waitForTimeout(25);
            }
            await send('touchEnd', [{ x: toX, y: toY, id }]);
            await page.waitForTimeout(60);
        } else throw new Error(`a step nobody knows: ${stable(step)}`);
    }
}

/** How much of two pictures differs. Done inside the browser, so nothing more has to be installed. */
async function compare(page: any, one: Buffer, other: Buffer): Promise<{ ratio: number; diff?: string }> {
    return page.evaluate(async ([a, b]: string[]) => {
        const load = (source: string) => new Promise<HTMLImageElement>((ok, no) => {
            const image = new Image();
            image.onload = () => ok(image);
            image.onerror = no;
            image.src = source;
        });
        const [first, second] = await Promise.all([load(a), load(b)]);
        if (first.width !== second.width || first.height !== second.height) return { ratio: 1 };
        const pen = (image: HTMLImageElement) => {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext('2d')!;
            context.drawImage(image, 0, 0);
            return context;
        };
        const [left, right] = [pen(first), pen(second)];
        const [was, is] = [left.getImageData(0, 0, first.width, first.height), right.getImageData(0, 0, first.width, first.height)];
        let far = 0;
        for (let i = 0; i < was.data.length; i += 4) {
            const off = Math.max(Math.abs(was.data[i] - is.data[i]), Math.abs(was.data[i + 1] - is.data[i + 1]), Math.abs(was.data[i + 2] - is.data[i + 2]));
            if (off > 24) {
                far++;
                is.data.set([255, 0, 90, 255], i);
            } else is.data.set([is.data[i] / 2 + 120, is.data[i + 1] / 2 + 120, is.data[i + 2] / 2 + 120, 255], i);
        }
        right.putImageData(is, 0, 0);
        return { ratio: far / (was.data.length / 4), diff: right.canvas.toDataURL('image/png') };
    }, [`data:image/png;base64,${one.toString('base64')}`, `data:image/png;base64,${other.toString('base64')}`]);
}

export const ACCEPTED = join(ROOT, 'studio/baselines/accepted.json');
export const accepted = (): { file: string; sha: string; by: string; at: string; why: string; ticket?: string }[] => (existsSync(ACCEPTED) ? readJson(ACCEPTED) : []);

export async function browserGates(ticket?: Ticket): Promise<BrowserOut> {
    const play: Finding[] = [];
    const look: Finding[] = [];
    const lineResults: LineResult[] = [];
    const shots: Shot[] = [];
    const numbers: Record<string, unknown> = {};
    const settings = config();
    const pageLines = ((ticket?.accept ?? []) as Line[]).filter((line) => line.kind === 'page');
    const cannot = (why: string): BrowserOut => ({
        interaction: result('interaction', [{ level: 'warn', say: why }], { status: 'unverified' }),
        visual: result('visual', [{ level: 'warn', say: why }], { status: 'unverified' }),
        lines: pageLines.map((line) => ({ id: line.id, status: 'unverified' as const, how: 'needs a browser', seen: why })), shots
    });

    const built = run('npx', ['vite', 'build', '--outDir', '.studio/dist', '--emptyOutDir', '--logLevel', 'error'], ROOT, { VITE_STUDIO: '1' });
    if (built.code !== 0) {
        const broken = result('interaction', [{ level: 'error', say: 'The game does not build.', where: built.out.trim().split('\n').slice(-5).join(' | ') }]);
        return { interaction: broken, visual: result('visual', [], { status: 'unverified' }), lines: pageLines.map((line) => ({ id: line.id, status: 'fail' as const, how: 'the game does not build' })), shots };
    }
    const { browser, why } = await launch();
    if (!browser) return cannot(why!);

    const missing: string[] = [];
    const { game, seed, levels } = await loadGame();
    const runDir = join(WORK, 'run');
    rmSync(runDir, { recursive: true, force: true });
    try {
        for (const [which, viewport] of settings.viewports.entries()) {
            const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale, hasTouch: true, isMobile: true });
            await context.addInitScript((storage: Record<string, string>) => {
                for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
            }, settings.storage);
            const site = await mount(context, join(WORK, 'dist'));
            const speeds: Record<string, unknown> = {};
            for (const [index, level] of levels.entries()) {
                const tag = `Level ${level.id} (${viewport.name})`;
                const problems: string[] = [];
                const url = site.url + settings.levelUrl.replace('{n}', String(index + 1)).replace('{id}', level.id);
                const page = await open(context, url, problems);
                if (!(await hooked(page))) {
                    play.push({ level: 'error', say: `${tag}: the game does not answer the studio. It has to offer window.__studio in a build made with VITE_STUDIO=1.`, where: 'tools/studio/GUIDE.md, "The hook"' });
                    await page.close();
                    break;
                }
                // Everything the rules offer now has to be something a finger can reach, and reaching it has to mean that move.
                for (const action of await hook(page, 'offered')) {
                    const point = await hook(page, 'locate', action);
                    const taken = point ? await hook(page, 'hit', point.x, point.y) : null;
                    if (!point) play.push({ level: 'error', say: `${tag}: the rules offer ${stable(action)}, but nothing on the screen can be touched for it.` });
                    else if (stable(taken) !== stable(action)) play.push({ level: 'error', say: `${tag}: the rules offer ${stable(action)}, but a finger at its place would do ${stable(taken)}.` });
                }
                // The picture of the start, before anything moves.
                if (!(await rest(page))) look.push({ level: 'warn', say: `${tag}: the screen never comes to rest, its picture may differ from run to run.` });
                const name = `level-${level.id}-start`;
                const file = join(runDir, 'shots', viewport.name, `${name}.png`);
                mkdirSync(dirname(file), { recursive: true });
                await page.locator('canvas').first().screenshot({ path: file });
                shots.push({ name, viewport: viewport.name, file: rel(file), baseline: `studio/baselines/${viewport.name}/${name}.png`, status: 'new', ratio: 1 });

                // The kept win, with real touches. After each one the screen has to know exactly what the rules alone say.
                if (!level.win) play.push({ level: 'error', say: `${tag}: no kept win to play.` });
                else if (game.PORT.mode === 'realtime') play.push({ level: 'warn', say: `${tag}: a real-time game; its kept win is not replayed by touch yet.` });
                else {
                    const shadow = game.createGame(level.level, seed);
                    await page.evaluate(() => {
                        const meter = ((window as any).__meter = { frames: 0, worst: 0, start: performance.now(), last: performance.now(), on: true });
                        const tick = (time: number) => {
                            if (!meter.on) return;
                            meter.frames++;
                            meter.worst = Math.max(meter.worst, time - meter.last);
                            meter.last = time;
                            requestAnimationFrame(tick);
                        };
                        requestAnimationFrame(tick);
                    });
                    let done = 0;
                    for (const move of level.win) {
                        const wrong = (await touch(page, actionOf(move))) ?? (apply(shadow, move), await agrees(page, shadow.snapshot()));
                        if (wrong) {
                            play.push({ level: 'error', say: `${tag}: touch ${done + 1} of ${level.win.length} of the kept win went wrong.`, where: wrong });
                            break;
                        }
                        done++;
                    }
                    await page.waitForTimeout(700);
                    const speed = await page.evaluate(() => {
                        const meter = (window as any).__meter;
                        meter.on = false;
                        const seconds = (performance.now() - meter.start) / 1000;
                        return { seconds: Math.round(seconds * 10) / 10, perSecond: Math.round(meter.frames / seconds), worstGapMs: Math.round(meter.worst) };
                    });
                    speeds[level.id] = { touches: done, ...speed };
                    const ended = await hook(page, 'status');
                    if (done === level.win.length && ended !== shadow.status) play.push({ level: 'error', say: `${tag}: after the kept win the rules say ${shadow.status}, the screen says ${ended}.` });
                    if (speed.perSecond < settings.fpsFloor) play.push({ level: 'error', say: `${tag}: only ${speed.perSecond} pictures a second while playing (floor ${settings.fpsFloor}), on this computer.`, where: `worst pause ${speed.worstGapMs} ms` });
                }
                for (const problem of problems) play.push({ level: 'error', say: `${tag}: ${problem}` });
                await page.close();

                // The ticket's own points that need a finger, on the first screen size.
                for (const line of which === 0 ? pageLines.filter((one) => one.level === level.id) : []) {
                    const own: string[] = [];
                    const fresh = await open(context, url + (line.steps!.find((step) => step.url)?.url ?? ''), own);
                    try {
                        if (!(await hooked(fresh))) throw new Error('the game does not answer the studio');
                        await rest(fresh);
                        await doSteps(fresh, await context.newCDPSession(fresh), line.steps!.filter((step) => !step.url), level);
                        const state: Record<string, unknown> = { snapshot: await hook(fresh, 'snapshot'), view: await hook(fresh, 'view'), status: await hook(fresh, 'status'), played: await hook(fresh, 'played') };
                        const misses = line.expect!.filter((want) => !holds(at(state[want.in ?? 'view'], want.path ?? ''), want.op as Op, want.value));
                        const picture = join(runDir, 'lines', `${line.id}.png`);
                        mkdirSync(dirname(picture), { recursive: true });
                        await fresh.locator('canvas').first().screenshot({ path: picture });
                        lineResults.push({ id: line.id, status: misses.length || own.length ? 'fail' : 'pass', how: `real touches in a browser, level ${level.id}: ${line.expect!.map((want) => `${want.in ?? 'view'}${want.path ? `.${want.path}` : ''} ${want.op} ${stable(want.value)}`).join('; ')}`, seen: misses.length ? misses.map((want) => ({ [`${want.in ?? 'view'}.${want.path ?? ''}`]: at(state[want.in ?? 'view'], want.path ?? '') })) : own.length ? own : 'as expected', file: rel(picture) });
                    } catch (error) {
                        lineResults.push({ id: line.id, status: 'fail', how: 'real touches in a browser', seen: String((error as Error).message ?? error) });
                    }
                    await fresh.close();
                }
            }
            numbers[viewport.name] = speeds;
            missing.push(...site.missing);
            await context.close();
        }
        for (const line of pageLines.filter((one) => !lineResults.some((done) => done.id === one.id))) lineResults.push({ id: line.id, status: 'fail', how: 'real touches in a browser', seen: `no level ${line.level} was played` });
        for (const path of new Set(missing)) play.push({ level: 'error', say: `The game asks for a file that is not there: ${path}` });

        // What players get: the normal build. It must start clean and must not carry the studio's door.
        const release = run('npm', ['run', '--silent', 'build']);
        if (release.code !== 0) play.push({ level: 'error', say: 'The build that players get fails (npm run build).', where: release.out.trim().split('\n').slice(-5).join(' | ') });
        else {
            const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
            const real = await mount(context, join(ROOT, 'dist'));
            const problems: string[] = [];
            await context.addInitScript((storage: Record<string, string>) => {
                for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
            }, settings.storage);
            // A level, not the first screen: the door is opened by the playing scene.
            const page = await open(context, real.url + settings.levelUrl.replace('{n}', '1').replace('{id}', levels[0]?.id ?? ''), problems);
            await page.waitForTimeout(4000);
            if (await page.evaluate(() => typeof (window as any).__studio !== 'undefined')) play.push({ level: 'error', say: 'The build that players get carries the studio\'s door (window.__studio). It belongs behind VITE_STUDIO only.' });
            if (!(await page.locator('canvas').count())) play.push({ level: 'error', say: 'The build that players get shows no game.' });
            for (const problem of [...problems, ...real.missing.map((path) => `asks for a file that is not there: ${path}`)]) play.push({ level: 'error', say: `The build that players get: ${problem}` });
            await context.close();
        }

        // Pictures against the accepted ones.
        const log = accepted();
        const desk = await (await browser.newContext()).newPage();
        await desk.evaluate(NAMED);
        for (const shot of shots) {
            const kept = join(ROOT, shot.baseline);
            if (!existsSync(kept)) continue;
            const last = [...log].reverse().find((entry) => entry.file === shot.baseline);
            if (!last || last.sha !== sha(readFileSync(kept))) look.push({ level: 'error', say: `An accepted picture was replaced without anybody accepting it: ${shot.baseline}`, where: 'studio baseline accept --by <name> --why "..."   is the only way a picture becomes the accepted one' });
            const { ratio, diff } = await compare(desk, readFileSync(kept), readFileSync(join(ROOT, shot.file)));
            shot.ratio = ratio;
            shot.status = ratio <= settings.shotsMaxChanged ? 'same' : 'changed';
            if (shot.status === 'changed' && diff) {
                shot.diff = rel(join(runDir, 'diff', shot.viewport, `${shot.name}.png`));
                mkdirSync(dirname(join(ROOT, shot.diff)), { recursive: true });
                writeFileSync(join(ROOT, shot.diff), Buffer.from(diff.split(',')[1], 'base64'));
            }
        }
        for (const shot of shots.filter((one) => one.status !== 'same')) {
            look.push({ level: 'warn', say: shot.status === 'new' ? `${shot.name} (${shot.viewport}): no accepted picture yet.` : `${shot.name} (${shot.viewport}): ${(shot.ratio * 100).toFixed(1)} % of the picture differs from the accepted one.`, where: shot.diff ?? shot.file });
        }
    } finally {
        await browser.close();
    }
    const waits = shots.some((shot) => shot.status !== 'same');
    return {
        interaction: result('interaction', play, { numbers }),
        visual: result('visual', look, { status: look.some((one) => one.level === 'error') ? 'fail' : waits ? 'waits' : 'pass', numbers: { pictures: shots.length, same: shots.filter((shot) => shot.status === 'same').length, changed: shots.filter((shot) => shot.status === 'changed').length, new: shots.filter((shot) => shot.status === 'new').length } }),
        lines: lineResults, shots
    };
}
