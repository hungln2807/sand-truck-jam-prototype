import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { Finding } from './project';

const NEEDED = ['src/core/game.ts', 'src/core/tuning.ts'];
const SHOWN = 8;
/** What makes a run different each time, or ties the rules to a web page. */
const OUTSIDE: Record<string, string> = {
    Date: 'the clock', performance: 'the clock', crypto: 'dice that never repeat',
    setTimeout: 'the clock', setInterval: 'the clock', requestAnimationFrame: 'the clock', queueMicrotask: 'the clock',
    window: 'the web page', document: 'the web page', navigator: 'the web page', localStorage: 'the web page', sessionStorage: 'the web page',
    location: 'the web page', globalThis: 'the web page', fetch: 'the internet', process: 'the computer it runs on', require: 'code from outside'
};
const CHANGERS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin', 'set', 'add', 'delete', 'clear']);
const PLAIN_NUMBERS = new Set(['0', '1', '2']);
/** Numbers here are balance (tuning) or the arithmetic of chance (random). */
const NUMBER_HOMES = new Set(['tuning.ts', 'random.ts']);

/** The rules' code without running it: is it closed off from everything that Unity does not have or that never repeats? */
export function checkCode(root: string): Finding[] {
    const core = resolve(root, 'src/core');
    const findings: Finding[] = NEEDED.filter((path) => !existsSync(join(root, path)))
        .map((path) => ({ kind: 'error', rule: 'shape', say: `The game is not in the agreed shape yet: ${path} is missing.`, where: path }));
    if (!existsSync(join(root, 'docs/gdd/rules.md'))) {
        findings.push({ kind: 'warning', rule: 'gdd', say: 'The rules are not written down in words yet.', where: 'docs/gdd/rules.md' });
    }
    if (!existsSync(core)) return findings;
    for (const name of readdirSync(core, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name)).sort()) {
        findings.push(...checkFile(core, join(core, name)));
    }
    return findings;
}

function checkFile(core: string, path: string): Finding[] {
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const shown = relative(resolve(core, '../..'), path).split(sep).join('/');
    const out: Finding[] = [];
    const strange = new Map<string, number>();
    const line = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const wrong = (rule: string, node: ts.Node, say: string) => {
        const same = out.find((one) => one.say === say);
        if (same) same.where += `, ${line(node)}`;
        else out.push({ kind: 'error', rule, say, where: `${shown}:${line(node)}` });
    };
    const shared = topLevel(source);

    const visit = (node: ts.Node): void => {
        const from = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier
            ? node.moduleSpecifier
            : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0]
            : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
        if (from && !inside(core, path, from)) wrong('import', node, `The rules use something from outside the rules (${from.getText().slice(1, -1)}). They have to stand on their own.`);
        if (ts.isIdentifier(node) && isRead(node)) {
            if (node.text === 'Math' && ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === 'random') {
                wrong('random', node, 'The rules roll dice that never repeat, so a level cannot be played the same way twice.');
            } else if (OUTSIDE[node.text] && !declaredHere(source, node.text)) {
                wrong(OUTSIDE[node.text] === 'the clock' ? 'clock' : 'outside', node, `The rules look at ${OUTSIDE[node.text]} (${node.text}). Only the player's moves may change the game.`);
            }
        }
        const changed = changes(node);
        if (changed && shared.has(changed.text) && !isLocal(changed)) wrong('shared', node, `Something is remembered from one game to the next (${changed.text}): the second try of a level could go differently.`);
        if (ts.isPropertyDeclaration(node) && has(node, ts.SyntaxKind.StaticKeyword) && !has(node, ts.SyntaxKind.ReadonlyKeyword)) {
            wrong('shared', node, `Something is remembered from one game to the next (${node.name.getText()}).`);
        }
        if (ts.isNumericLiteral(node) && !PLAIN_NUMBERS.has(node.text) && !NUMBER_HOMES.has(relative(core, path)) && !isName(node) && !inPort(node)) {
            strange.set(node.text, line(node));
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    for (const node of source.statements) {
        if (ts.isVariableStatement(node) && !(node.declarationList.flags & ts.NodeFlags.Const) && !has(node, ts.SyntaxKind.DeclareKeyword)) {
            wrong('shared', node, `Something is remembered from one game to the next (${node.declarationList.declarations.map((one) => one.name.getText()).join(', ')}).`);
        }
    }
    if (strange.size) {
        const some = [...strange].slice(0, SHOWN);
        const more = strange.size > SHOWN ? ` and ${strange.size - SHOWN} more` : '';
        out.push({ kind: 'warning', rule: 'numbers', say: `Numbers hidden in the rules: ${some.map(([text]) => text).join(', ')}${more}. A balance number is easier to change in tuning.ts.`,
                   where: `${shown}:${[...new Set(some.map(([, at]) => at))].join(', ')}` });
    }
    return out;
}

function inside(core: string, path: string, from: ts.Node): boolean {
    if (!ts.isStringLiteral(from) || !from.text.startsWith('.')) return false;
    return resolve(dirname(path), from.text).startsWith(core + sep);
}

/** An identifier that stands for a value, not the name of a field, a type or a declaration. */
function isRead(node: ts.Identifier): boolean {
    const up = node.parent;
    if (ts.isPropertyAccessExpression(up)) return up.expression === node;
    if (ts.isTypeReferenceNode(up) || ts.isQualifiedName(up)) return false;
    return !('name' in up && up.name === node && !ts.isShorthandPropertyAssignment(up));
}

function declaredHere(source: ts.SourceFile, name: string): boolean {
    let found = false;
    const visit = (node: ts.Node): void => {
        if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node) || ts.isFunctionDeclaration(node) || ts.isImportSpecifier(node)) && node.name?.getText() === name) found = true;
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

/** Names that live as long as the page: constants of the file, and what it imports. */
function topLevel(source: ts.SourceFile): Set<string> {
    const names = new Set<string>();
    for (const node of source.statements) {
        if (ts.isVariableStatement(node)) node.declarationList.declarations.forEach((one) => names.add(one.name.getText()));
        const bindings = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
        if (bindings && ts.isNamedImports(bindings)) bindings.elements.forEach((one) => names.add(one.name.text));
    }
    return names;
}

/** The name at the root of what this node writes to, as `list` in `list.items[0] = 1` or `list.push(1)`. */
function changes(node: ts.Node): ts.Identifier | undefined {
    let target: ts.Expression | undefined;
    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) target = node.left;
    else if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) target = node.operand;
    else if (ts.isDeleteExpression(node)) target = node.expression;
    else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && CHANGERS.has(node.expression.name.text)) target = node.expression.expression;
    while (target && (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target) || ts.isNonNullExpression(target) || ts.isParenthesizedExpression(target))) target = target.expression;
    return target && ts.isIdentifier(target) ? target : undefined;
}

/** A variable or parameter of a function around the node has the same name. */
function isLocal(name: ts.Identifier): boolean {
    for (let at: ts.Node = name.parent; !ts.isSourceFile(at); at = at.parent) {
        if (ts.isFunctionLike(at) && at.parameters.some((one) => one.name.getText() === name.text)) return true;
        const list = ts.isBlock(at) ? at.statements.filter(ts.isVariableStatement).map((one) => one.declarationList)
            : (ts.isForStatement(at) || ts.isForOfStatement(at) || ts.isForInStatement(at)) && at.initializer && ts.isVariableDeclarationList(at.initializer) ? [at.initializer] : [];
        if (list.some((one) => one.declarations.some((each) => each.name.getText() === name.text))) return true;
    }
    return false;
}

function has(node: ts.Node, kind: ts.SyntaxKind): boolean {
    return ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((one) => one.kind === kind);
}

function isName(node: ts.Node): boolean {
    return ts.isLiteralTypeNode(node.parent) || (ts.isPropertyAssignment(node.parent) && node.parent.name === node);
}

function inPort(node: ts.Node): boolean {
    for (let at = node.parent; at; at = at.parent) if (ts.isVariableDeclaration(at) && at.name.getText() === 'PORT') return true;
    return false;
}
