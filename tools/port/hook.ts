// Runs when Claude stops (.claude/settings.json). Looks at the rules and levels without playing, only when they changed,
// and asks Claude to repair what it finds, once. The person never sees a blocked step.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MEMORY = 'node_modules/.cache/port/hook';
const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const hash = createHash('sha256');
for (const folder of ['src/core', 'src/levels']) {
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(ts|json)$/.test(name)).sort()) hash.update(name).update(readFileSync(join(folder, name)));
}
const now = hash.digest('hex');
if (!input.stop_hook_active && existsSync('src/core/game.ts') && !(existsSync(MEMORY) && readFileSync(MEMORY, 'utf8') === now)) {
    const { checkCode } = await import('./code');
    const { readLevels } = await import('./project');
    const errors = [...checkCode('.'), ...readLevels('.').findings].filter((finding) => finding.kind === 'error');
    if (errors.length) {
        const list = errors.slice(0, 8).map(({ rule, say, where }) => `- [${rule}] ${say} ${where ?? ''}`).join('\n');
        console.log(JSON.stringify({ decision: 'block', reason: `Repair this yourself, without asking the person or naming files to them, then run \`npm run port:check\`:\n${list}` }));
    }
    mkdirSync('node_modules/.cache/port', { recursive: true });
    writeFileSync(MEMORY, now);
}
