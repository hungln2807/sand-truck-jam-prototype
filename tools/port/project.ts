import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Something wrong, in words for a person who does not read code. where: for whoever repairs it. */
export interface Finding {
    kind: 'error' | 'warning';
    rule: string;
    say: string;
    where?: string;
}

export interface LevelFile {
    id: string;
    file: string;
    level: Json;
}

export const option = (name: string, otherwise = ''): string => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 ? process.argv[at + 1] : otherwise;
};
export const flag = (name: string): boolean => process.argv.includes(`--${name}`);

export const isObject = (value: unknown): value is Record<string, Json> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The same value always gives the same text, whatever order its keys were set in. */
export function stable(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
    return JSON.stringify(value) ?? 'undefined';
}

/** Where a value is something JSON cannot carry; null when all of it is plain. */
export function notPlain(value: unknown, at = 'value'): string | null {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? null : `${at} is ${value}`;
    if (Array.isArray(value)) return first(Array.from(value), (part, i) => notPlain(part, `${at}[${i}]`));
    if (typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
        return first(Object.entries(value), ([key, part]) => notPlain(part, `${at}.${key}`));
    }
    return `${at} is ${typeof value === 'object' ? `a ${value.constructor?.name}` : typeof value}`;
}

function first<T>(parts: T[], look: (part: T, i: number) => string | null): string | null {
    for (let i = 0; i < parts.length; i++) {
        const found = look(parts[i], i);
        if (found) return found;
    }
    return null;
}

/** What does not fit the schema. Knows the part of JSON Schema that levels need. */
export function misfits(value: Json, schema: any, at = 'level'): string[] {
    const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
    const wanted = schema.type;
    if (wanted && !(wanted === kind || (wanted === 'integer' && Number.isInteger(value)))) return [`${at} should be of type ${wanted}`];
    if (schema.enum && !schema.enum.some((one: Json) => stable(one) === stable(value))) return [`${at} should be one of ${schema.enum.join(', ')}`];
    const out: string[] = [];
    if (typeof value === 'number') {
        if (value < schema.minimum) out.push(`${at} is ${value}, below ${schema.minimum}`);
        if (value > schema.maximum) out.push(`${at} is ${value}, above ${schema.maximum}`);
    }
    if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at} "${value}" does not look like ${schema.pattern}`);
    if (Array.isArray(value)) {
        if (value.length < schema.minItems) out.push(`${at} has ${value.length} entries, fewer than ${schema.minItems}`);
        if (value.length > schema.maxItems) out.push(`${at} has ${value.length} entries, more than ${schema.maxItems}`);
        if (schema.items) value.forEach((part, i) => out.push(...misfits(part, schema.items, `${at}[${i}]`)));
    } else if (isObject(value)) {
        const fields = schema.properties ?? {};
        for (const name of schema.required ?? []) if (!(name in value)) out.push(`${at}.${name} is missing`);
        if (Object.keys(value).length < schema.minProperties) out.push(`${at} is empty`);
        for (const [name, part] of Object.entries(value)) {
            const rest = schema.additionalProperties;
            if (fields[name]) out.push(...misfits(part, fields[name], `${at}.${name}`));
            else if (rest === false) out.push(`${at}.${name} is not a field the game knows`);
            else if (isObject(rest)) out.push(...misfits(part, rest, `${at}.${name}`));
        }
    }
    return out;
}

/** The levels in playing order, and what is wrong with their files. */
export function readLevels(root: string): { levels: LevelFile[]; findings: Finding[] } {
    const folder = join(root, 'src/levels');
    const findings: Finding[] = [];
    const wrong = (say: string, where: string) => findings.push({ kind: 'error', rule: 'levels', say, where });
    const read = (name: string): Json | undefined => {
        try {
            return JSON.parse(readFileSync(join(folder, name), 'utf8'));
        } catch (error) {
            const needed = ['order.json', 'schema.json'].includes(name);
            if (existsSync(join(folder, name))) wrong(`The file ${name} is damaged and cannot be read.`, `src/levels/${name}: ${(error as Error).message}`);
            else if (needed) findings.push({ kind: 'error', rule: 'shape', say: `The game is not in the agreed shape yet: src/levels/${name} is missing.`, where: `src/levels/${name}` });
            else wrong(`The file ${name} is missing.`, `src/levels/${name}`);
            return undefined;
        }
    };
    const order = read('order.json');
    const schema = read('schema.json');
    if (!Array.isArray(order) || !schema) return { levels: [], findings };
    if (order.length === 0) wrong('The game has no level yet.', 'src/levels/order.json');
    const levels: LevelFile[] = [];
    for (const id of order as string[]) {
        const level = read(`${id}.json`);
        if (level === undefined) continue;
        const bad = misfits(level, schema);
        if (bad.length) wrong(`Level ${id} is not filled in the way the game expects: ${bad.slice(0, 3).join('; ')}.`, `src/levels/${id}.json, src/levels/schema.json`);
        else levels.push({ id, file: join(folder, `${id}.json`), level });
    }
    for (const id of new Set(order as string[])) {
        if (order.filter((other) => other === id).length > 1) wrong(`Level ${id} is in the playing order more than once.`, 'src/levels/order.json');
    }
    const loose = readdirSync(folder).filter((name) => /\.json$/.test(name) && !['order.json', 'schema.json'].includes(name) && !order.includes(name.slice(0, -5)));
    if (loose.length) findings.push({ kind: 'warning', rule: 'levels', say: `Made but not in the playing order: ${loose.map((name) => name.slice(0, -5)).join(', ')}.`, where: 'src/levels/order.json' });
    return { levels, findings };
}

export function print(findings: Finding[]): void {
    for (const kind of ['error', 'warning'] as const) {
        const some = findings.filter((finding) => finding.kind === kind);
        if (some.length) console.log(kind === 'error' ? '\nTo repair:' : '\nWorth a look:');
        for (const { rule, say, where } of some) console.log(`- [${rule}] ${say}${where ? `\n    ${where}` : ''}`);
    }
}
