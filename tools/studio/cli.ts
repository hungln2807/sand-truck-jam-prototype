/** `npm run studio -- <command>`. The program decides what is done; a person or an agent only does the work in between. See GUIDE.md here. */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ACCEPTED, accepted, browserGates, probe, type Shot } from './browser';
import { historyFindings, proveLines, rulesGate, safetyGate, scopeGate, type LineResult } from './gates';
import { ROOT, WORK, config, git, gitOk, lines, loadGame, ownerPolicy, policyGap, readJson, run, sha, tracked, writeJson, writeText, type GateResult } from './lib';
import { checkTicket, loadTicket, newTicket, sign, ticketFile, widen, type Line, type Ticket } from './ticket';

const MARK: Record<string, string> = { pass: 'PASS', fail: 'FAIL', unverified: 'UNVERIFIED', waits: 'WAITS FOR A PERSON', skipped: 'not asked' };
const LAST = join(WORK, 'last-gate.json');

function flags(args: string[]): { words: string[]; flag: Record<string, string> } {
    const words: string[] = [];
    const flag: Record<string, string> = {};
    for (let i = 0; i < args.length; i++) {
        if (args[i].startsWith('--')) flag[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : 'yes';
        else words.push(args[i]);
    }
    return { words, flag };
}

/** One name for exactly this content of the game: every file that is or would be in the repository, but not the studio's own notes. Committing does not change it. */
function stateOf(): string {
    return sha(tracked().filter((file) => !file.startsWith('studio/evidence/')).map((file) => `${file}:${sha(readFileSync(join(ROOT, file)))}`).join('\n'));
}

function show(gate: GateResult): void {
    console.log(`\n${MARK[gate.status].padEnd(20)} ${gate.gate}${gate.numbers ? `   ${JSON.stringify(gate.numbers)}` : ''}`);
    for (const one of gate.findings) console.log(`   ${one.level === 'error' ? '✗' : one.level === 'warn' ? '!' : '·'} ${one.say}${one.where ? `\n       ${one.where}` : ''}`);
}

/** The points of a ticket nobody but a person can settle, and the pictures a person has to have looked at. */
function personLines(ticket: Ticket, shots: Shot[], browserRan: boolean): LineResult[] {
    const out: LineResult[] = [];
    const log = accepted();
    for (const line of ticket.accept as Line[]) {
        const signed = ticket.signs.find((one) => one.line === line.id);
        if (line.kind === 'person') {
            out.push(signed
                ? { id: line.id, status: signed.verdict === 'ok' ? 'pass' : 'fail', how: `${signed.by} said ${signed.verdict} on ${signed.at.slice(0, 10)}`, seen: signed.words }
                : { id: line.id, status: 'waits', how: `only ${line.who} can say`, seen: 'not answered yet' });
        } else if (line.kind === 'shot') {
            const shot = shots.find((one) => one.name === `level-${line.level}-start`);
            const taken = shot && [...log].reverse().find((entry) => entry.file === shot.baseline);
            if (!browserRan || !shot) out.push({ id: line.id, status: 'unverified', how: 'needs a browser to take the picture' });
            else if (signed?.verdict === 'no') out.push({ id: line.id, status: 'fail', how: `${signed.by} said no`, seen: signed.words, file: shot.file });
            else if (shot.status !== 'same') out.push({ id: line.id, status: 'waits', how: 'a new picture that nobody accepted yet', seen: shot.status === 'new' ? 'no accepted picture' : `${(shot.ratio * 100).toFixed(1)} % differs`, file: shot.diff ?? shot.file });
            else if (signed?.verdict === 'ok' || taken?.ticket === ticket.id) out.push({ id: line.id, status: 'pass', how: signed ? `${signed.by} looked at it and said ok` : `picture accepted by ${taken!.by} for this ticket`, seen: 'same as the accepted picture', file: shot.baseline });
            else out.push({ id: line.id, status: 'waits', how: 'the picture is as accepted before this ticket; a person has to look at it for this ticket', file: shot.file });
        }
    }
    return out;
}

async function gate(flag: Record<string, string>): Promise<number> {
    const ticket = flag.ticket ? loadTicket(flag.ticket) : undefined;
    const only = flag.only?.split(',');
    const want = (name: string) => !only || only.includes(name);
    const gates: GateResult[] = [];
    let lineResults: LineResult[] = [];
    let shots: Shot[] = [];
    let browserRan = false;
    if (ticket) {
        const wrong = checkTicket(ticket);
        gates.push({ gate: 'ticket', status: wrong.length ? 'fail' : 'pass', findings: wrong });
    }
    if (want('scope')) gates.push(await scopeGate(ticket));
    if (want('rules')) gates.push(await rulesGate());
    if (want('interaction') || want('visual')) {
        const seen = await browserGates(ticket);
        browserRan = seen.interaction.status !== 'unverified';
        if (want('interaction')) gates.push(seen.interaction);
        if (want('visual')) gates.push(seen.visual);
        lineResults = seen.lines;
        shots = seen.shots;
    }
    if (want('safety')) gates.push(await safetyGate());
    if (ticket) lineResults = [...(await proveLines(ticket)), ...lineResults, ...personLines(ticket, shots, browserRan)];

    for (const one of gates) show(one);
    if (ticket) {
        console.log(`\nTicket ${ticket.id}: ${ticket.title}`);
        for (const line of ticket.accept as Line[]) {
            const got = lineResults.find((one) => one.id === line.id);
            console.log(`   ${MARK[got?.status ?? 'unverified'].padEnd(20)} ${line.id}  ${line.says}`);
        }
    }
    const all = [...gates.map((one) => one.status), ...lineResults.map((one) => one.status)];
    const verdict = all.includes('fail') ? 'red' : all.includes('unverified') ? 'not proven' : all.includes('waits') ? 'waits for a person' : 'green';
    writeJson(LAST, { at: new Date().toISOString(), state: stateOf(), ticket: ticket?.id ?? null, only: only ?? null, verdict, gates, lines: lineResults, shots });
    console.log(`\n=> ${verdict.toUpperCase()}${only ? `   (only ${only.join(', ')}: not a full run)` : ''}`);
    return verdict === 'green' ? 0 : verdict === 'red' ? 1 : 2;
}

function evidence(flag: Record<string, string>): number {
    const ticket = loadTicket(flag.ticket ?? '');
    if (!existsSync(LAST)) throw new Error('no gate has run yet: studio gate --ticket <id>');
    const last = readJson(LAST);
    if (last.ticket !== ticket.id || last.only) throw new Error(`the last gate was not a full run for ticket ${ticket.id}: run studio gate --ticket ${ticket.id}`);
    if (last.state !== stateOf()) throw new Error('the game changed since the last gate: run it again, evidence is only written for what was checked');
    const cell = (text: unknown) => String(typeof text === 'string' ? text : JSON.stringify(text) ?? '').replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 260);
    const rows = (ticket.accept as Line[]).map((line) => {
        const got = (last.lines as LineResult[]).find((one) => one.id === line.id);
        return `| ${line.id} | ${cell(line.says)} | ${cell(got?.how ?? '')} | **${MARK[got?.status ?? 'unverified']}** | ${cell(got?.seen ?? '')} | ${got?.file ? `\`${got.file}\`` : ''} |`;
    });
    const gates = (last.gates as GateResult[]).map((one) => `| ${one.gate} | **${MARK[one.status]}** | ${cell(one.findings.filter((found) => found.level !== 'info').map((found) => found.say).join(' · ') || (one.numbers ? JSON.stringify(one.numbers) : ''))} |`);
    const text = [
        `# ${ticket.id}: ${ticket.title}`, '',
        `Asked by ${ticket.asked_by} on ${ticket.asked_at}. Checked ${last.at.slice(0, 16).replace('T', ' ')} UTC, on commit ${git(['rev-parse', '--short', 'HEAD'])}${lines(git(['status', '--porcelain'])).length ? ' plus changes not committed yet' : ''}, starting from ${ticket.base.slice(0, 7)}.`, '',
        `**Result: ${String(last.verdict).toUpperCase()}**`, '',
        '## What was asked', '', `> ${ticket.words.replace(/\n/g, '\n> ')}`, '', `What the player will notice: ${ticket.means}`, '',
        `May change: ${ticket.layers.join(', ')}. Must play as before: ${ticket.layers.some((layer) => ['rules', 'tuning', 'levels'].includes(layer)) ? (ticket.protect.length ? `levels ${ticket.protect.join(', ')}` : 'nothing was named') : 'every level'}.`,
        ...(ticket.widened?.length ? ['', ...ticket.widened.map((one) => `Widened to ${one.layers.join(', ')} by ${one.by}: ${one.why}`)] : []),
        ...(ticket.assumptions.length ? ['', '## Assumed, not asked', '', ...ticket.assumptions.map((one) => `- ${one}`)] : []),
        '', '## Point by point', '', '| | What has to be true | How it was checked | Result | What was seen | File |', '|---|---|---|---|---|---|', ...rows,
        '', '## Gates', '', '| Gate | Result | Notes |', '|---|---|---|', ...gates, '',
        'PASS: a program proved it on this computer. UNVERIFIED: it could not be tried here. WAITS FOR A PERSON: how it looks or feels; no program decides that.',
        'The browser is a desktop one in the size of a phone: speed and touch on a real phone are not proven by this.', ''
    ].join('\n');
    writeText(join(ROOT, 'studio/evidence', `${ticket.id}.md`), text);
    console.log(`studio/evidence/${ticket.id}.md   (${last.verdict})`);
    return 0;
}

function acceptBaselines(flag: Record<string, string>): number {
    if (!flag.by || !flag.why) throw new Error('a picture is accepted by a person: --by <name> --why "<what they saw>"');
    if (!existsSync(LAST)) throw new Error('no gate has run yet');
    const last = readJson(LAST);
    if (last.state !== stateOf()) throw new Error('the game changed since the last gate: run it again, then accept what it shows');
    const log = accepted();
    const picked = (last.shots as Shot[]).filter((shot) => shot.status !== 'same' && (!flag.only || flag.only.split(',').includes(shot.name)));
    for (const shot of picked) {
        mkdirSync(dirname(join(ROOT, shot.baseline)), { recursive: true });
        copyFileSync(join(ROOT, shot.file), join(ROOT, shot.baseline));
        log.push({ file: shot.baseline, sha: sha(readFileSync(join(ROOT, shot.baseline))), by: flag.by, at: new Date().toISOString(), why: flag.why, ...(flag.ticket ? { ticket: flag.ticket } : {}) });
        console.log(`accepted ${shot.baseline}`);
    }
    writeJson(ACCEPTED, log);
    console.log(picked.length ? `${picked.length} picture(s) accepted by ${flag.by}. Run the gate again.` : 'Nothing to accept: every picture is the accepted one.');
    return 0;
}

/** May this state leave the computer without asking the owner? Every condition is checked here, none is taken on trust.
 *  Two lawful ways: a private repository the owner switched on for this prototype, or the owner's standing decision for NEW
 *  prototypes (lib.ts, ownerPolicy). `first` = the repository does not exist yet: may it be created and pushed. */
function releaseCheck(first: boolean): number {
    const settings = config();
    const policy = ownerPolicy();
    const gap = policy ? policyGap(policy, settings) : 'there is none on this computer';
    const standing = policy !== null && gap === '';
    const no: string[] = [];
    let waits = false;
    if (!existsSync(LAST)) no.push('No gate has run.');
    else {
        const last = readJson(LAST);
        // A standing decision lets a playable version out before the person has signed how it looks: nothing failed, nothing unproven.
        waits = standing && last.verdict === 'waits for a person';
        if (last.only) no.push('The last gate was not a full run (--only).');
        if (last.verdict !== 'green' && !waits) no.push(`The last gate was not green: ${last.verdict}.`);
        if (last.state !== stateOf()) no.push('The game changed since the last gate.');
        if ((last.gates as GateResult[]).find((one) => one.gate === 'safety')?.status !== 'pass') no.push('The safety gate did not pass (UNVERIFIED is not passed).');
    }
    if (lines(git(['status', '--porcelain'])).length) no.push('There are changes that are not committed.');
    const repo = settings.publish.repo ?? '';
    if (!standing) {
        if (first) no.push(`--first is only for a new prototype under the owner's standing decision: ${gap}.`);
        if (settings.publish.autoPush !== true) no.push('Pushing without the owner is not switched on for this prototype (studio.config.json, publish.autoPush: the owner sets it).');
        if (settings.publish.visibility !== 'private') no.push(`Only a prototype marked private is pushed without the owner${policy ? ` (his standing decision does not cover this one: ${gap})` : ''}.`);
        if (!repo) no.push('studio.config.json names no repository (publish.repo).');
        else if (!(settings.publish.orgs ?? []).includes(repo.split('/')[0])) no.push(`${repo} is not under an organisation the owner named (publish.orgs).`);
        if (repo) {
            const seen = run('gh', ['repo', 'view', repo, '--json', 'visibility', '-q', '.visibility']);
            if (seen.code !== 0) no.push(`GitHub could not be asked about ${repo}: ${seen.out.trim().split('\n')[0]?.slice(0, 140)}`);
            else if (seen.out.trim().toLowerCase() !== 'private') no.push(`${repo} is ${seen.out.trim().toLowerCase()} on GitHub.`);
            const origin = run('git', ['remote', 'get-url', 'origin']);
            if (origin.code !== 0 || !origin.out.includes(repo)) no.push(`The remote "origin" is not ${repo}.`);
        }
        for (const one of no) console.log(`✗ ${one}`);
        console.log(no.length ? '\n=> DO NOT PUSH. Ask the owner.' : '=> May be pushed to its private repository. Its page will be open to anyone who has the link: say so.');
        return no.length ? 1 : 0;
    }
    const who = run('gh', ['api', 'user', '-q', '.login']);
    if (who.code !== 0) no.push(`GitHub could not be asked who is logged in: ${who.out.trim().split('\n')[0]?.slice(0, 140)}`);
    else if (who.out.trim() !== policy!.account) no.push(`gh is logged in as ${who.out.trim()}, the decision is for ${policy!.account}.`);
    const seen = run('gh', ['repo', 'view', repo, '--json', 'visibility', '-q', '.visibility']);
    const origin = run('git', ['remote', 'get-url', 'origin']);
    if (first) {
        if (seen.code === 0) no.push(`${repo} exists already on GitHub (${seen.out.trim().toLowerCase()}): the name is taken. Never push into it; ask the owner.`);
        else if (!/could not resolve to a repository|not found/i.test(seen.out)) no.push(`GitHub could not be asked about ${repo}: ${seen.out.trim().split('\n')[0]?.slice(0, 140)}`);
        if (origin.code === 0) no.push(`A remote "origin" is set already (${origin.out.trim()}): this is not a first publish.`);
        for (const one of historyFindings()) no.push(`Every commit would become ${policy!.visibility}, and ${one}.`);
    } else {
        if (seen.code !== 0) no.push(`GitHub could not be asked about ${repo}: ${seen.out.trim().split('\n')[0]?.slice(0, 140)}`);
        else if (seen.out.trim().toLowerCase() !== policy!.visibility) no.push(`${repo} is ${seen.out.trim().toLowerCase()} on GitHub, the decision is for ${policy!.visibility}.`);
        if (origin.code !== 0 || !origin.out.includes(repo)) no.push(`The remote "origin" is not ${repo}.`);
        else if (run('git', ['fetch', '--quiet', 'origin', 'main']).code !== 0) no.push('origin/main could not be fetched.');
        else if (!gitOk(['merge-base', '--is-ancestor', 'FETCH_HEAD', 'HEAD'])) no.push(`What is on ${repo} is not part of this prototype's history: it is not the repository this prototype made.`);
    }
    for (const one of no) console.log(`✗ ${one}`);
    const open = policy!.visibility === 'public' ? 'Code and page are open to everyone: say so.' : 'Its page will be open to anyone who has the link: say so.';
    if (no.length) console.log('\n=> DO NOT PUSH. Ask the owner.');
    else console.log(`=> May be ${first ? `CREATED as a ${policy!.visibility} repository ${repo} and pushed` : `pushed to ${repo}`}: standing decision of ${policy!.decidedBy}, ${policy!.decidedOn}. ${open}${waits ? ' How it looks is NOT signed yet: say that too.' : ''}`);
    return no.length ? 1 : 0;
}

async function wins(flag: Record<string, string>): Promise<number> {
    const { game, seed, levels, solve } = await loadGame();
    let missing = 0;
    for (const { id, level, win } of levels) {
        if (win && !flag.again) continue;
        const play = solve?.(level, seed);
        const rules = game.createGame(level, seed);
        for (const move of play ?? []) rules.input(move);
        if (!play || rules.status !== 'won') {
            missing++;
            console.log(`level ${id}: no win found by the solver. Play it in npm run dev, then save window.lastWin.play as src/levels/wins/${id}.json ({ "play": [...] }).`);
        } else {
            writeJson(join(ROOT, 'src/levels/wins', `${id}.json`), { play });
            console.log(`level ${id}: kept a win of ${play.length} moves`);
        }
    }
    return missing ? 1 : 0;
}

async function doctor(): Promise<number> {
    const say = (ok: boolean | null, text: string) => console.log(`${ok === null ? '?' : ok ? 'ok' : 'NO'}   ${text}`);
    const source = ['src/scenes', 'src/view', 'src'].flatMap((dir) => (existsSync(join(ROOT, dir)) ? tracked().filter((file) => file.startsWith(dir) && file.endsWith('.ts')) : []));
    const hooked = source.some((file) => /__studio/.test(readFileSync(join(ROOT, file), 'utf8')));
    say(hooked, 'the game offers window.__studio (tools/studio/GUIDE.md, "The hook")');
    say(existsSync(join(ROOT, 'node_modules/playwright-core')), 'playwright-core is installed');
    const ignored = existsSync(join(ROOT, '.gitignore')) && /^\.studio\/?$/m.test(readFileSync(join(ROOT, '.gitignore'), 'utf8'));
    say(ignored, '.studio is in .gitignore');
    say(existsSync(join(ROOT, 'studio.config.json')), 'studio.config.json is there');
    const { levels } = await loadGame();
    say(levels.every((one) => one.win), `every level has a kept win (${levels.filter((one) => one.win).length} of ${levels.length}): studio wins`);
    const settings = config();
    say(settings.assets.length > 0 ? true : null, `studio.config.json names what levels load (assets): ${settings.assets.length} rule(s)`);
    say(null, `marked ${settings.publish.visibility}${settings.publish.repo ? `, goes to ${settings.publish.repo}` : ', no repository named'}`);
    const seen = await probe();
    for (const line of seen.lines) console.log(line);
    if (!seen.ok) console.log('     Without this the interaction and visual gates stay UNVERIFIED here, and nothing is green.');
    return hooked && ignored && seen.ok ? 0 : 1;
}

const HELP = `studio <command>
  doctor                                  is this prototype ready for the studio
  wins [--again]                          keep a win for every level (src/levels/wins/<id>.json)
  ticket new --id T001 --by "<who asked>" --title "<short>" --words "<their words, as written>"
  ticket check <id>                       is the contract complete
  ticket sign <id> --line <line> --by "<person>" --verdict ok|no --words "<what they said>"
  ticket widen <id> --layers view,art --why "<reason>" --by "<person who allowed it>"
  gate [--ticket <id>] [--only scope,rules,interaction,visual,safety]
                                          exit 0 green · 1 red · 2 not proven or waits for a person
  baseline accept --by "<person>" --why "<what they saw>" [--ticket <id>] [--only <picture>]
  evidence --ticket <id>                  writes studio/evidence/<id>.md from the last full gate
  release-check [--first]                 may this leave the computer without the owner: exit 0 only then (--first: the repository does not exist yet)`;

async function main(): Promise<number> {
    const [command, ...rest] = process.argv.slice(2);
    const { words, flag } = flags(rest);
    if (command === 'gate') return gate(flag);
    if (command === 'evidence') return evidence(flag);
    if (command === 'wins') return wins(flag);
    if (command === 'doctor') return doctor();
    if (command === 'release-check') return releaseCheck(rest.includes('--first'));
    if (command === 'baseline' && words[0] === 'accept') return acceptBaselines(flag);
    if (command === 'ticket' && words[0] === 'new') {
        if (!flag.id || !flag.by || !flag.words) throw new Error('ticket new needs --id, --by and --words');
        newTicket(flag.id, flag.by, flag.words, flag.title ?? flag.words.slice(0, 60));
        console.log(`${ticketFile(flag.id).replace(`${ROOT}/`, '')}: fill in means, layers, protect, accept. Then: studio ticket check ${flag.id}`);
        return 0;
    }
    if (command === 'ticket' && words[0] === 'check') {
        const wrong = checkTicket(loadTicket(words[1]));
        for (const one of wrong) console.log(`✗ ${one.say}`);
        console.log(wrong.length ? `${wrong.length} thing(s) missing` : 'The contract is complete.');
        return wrong.length ? 1 : 0;
    }
    if (command === 'ticket' && words[0] === 'sign') {
        if (flag.verdict !== 'ok' && flag.verdict !== 'no') throw new Error('--verdict ok or no');
        sign(words[1], flag.line, flag.by ?? '', flag.verdict, flag.words ?? '');
        console.log(`line ${flag.line} of ${words[1]}: ${flag.by} said ${flag.verdict}`);
        return 0;
    }
    if (command === 'ticket' && words[0] === 'widen') {
        const ticket = widen(words[1], (flag.layers ?? '').split(',').filter(Boolean), flag.why ?? '', flag.by ?? '');
        console.log(`${ticket.id} may now change: ${ticket.layers.join(', ')}`);
        return 0;
    }
    console.log(HELP);
    return command ? 1 : 0;
}

main().then((code) => process.exit(code), (error) => {
    console.error(`STOP: ${(error as Error).message ?? error}`);
    process.exit(3);
});
