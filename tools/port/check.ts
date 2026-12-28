// npm run port:check [-- --static] [--seconds N] [--root DIR]: is the game clean, fair and ready to move? Exit 1 when something has to be repaired.
import { checkBehaviour } from './behaviour';
import { checkCode } from './code';
import { flag, option, print, readLevels } from './project';

const root = option('root', '.');
const { levels, findings } = readLevels(root);
findings.unshift(...checkCode(root));
const shape = findings.some((finding) => finding.rule === 'shape');
if (!flag('static') && !shape) {
    const played = await checkBehaviour(root, levels, Number(option('seconds', '10')));
    findings.push(...played.findings);
    for (const { id, moves, how } of played.proofs) console.log(`Level ${id}: can be won, for example in ${moves} moves (${how}).`);
}
print(findings);
const errors = findings.filter((finding) => finding.kind === 'error').length;
console.log(errors ? `\nNot ready: ${errors} to repair.` : `\nAll good${flag('static') ? ' as far as one can see without playing' : ''}: ${levels.length} levels.`);
process.exit(errors ? 1 : 0);
