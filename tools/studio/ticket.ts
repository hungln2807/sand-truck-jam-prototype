/** The contract of one change: what the designer asked for, what may be touched, what must stay, and how each point is proven. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, git, gitOk, readJson, writeJson, type Finding } from './lib';

export const LAYER_NAMES = ['rules', 'tuning', 'levels', 'view', 'art', 'economy', 'tooling'];
export const KINDS = ['rules', 'tuning', 'level', 'page', 'shot', 'person'];

export interface Expect { in?: 'snapshot' | 'view' | 'status'; path?: string; op: string; value: unknown }
export interface Line {
    id: string;
    /** In the designer's words: what has to be true. */
    says: string;
    kind: string;
    /** rules, page, shot: the level's id. level: the level's id. */
    level?: string;
    /** rules: 'win' (the kept win) or a list of moves. */
    play?: 'win' | unknown[];
    /** page: what a finger does, one after the other. */
    steps?: Record<string, unknown>[];
    expect?: Expect[];
    /** tuning: the name of the number. level: the path inside the level's file. */
    name?: string;
    path?: string;
    op?: string;
    value?: unknown;
    /** person: who has to say yes, and what to look at. */
    who?: string;
}
export interface Ticket {
    id: string;
    title: string;
    asked_by: string;
    asked_at: string;
    /** What the designer wrote, as written. Never tidied up. */
    words: string;
    /** One line: what the player will notice. */
    means: string;
    /** The commit the change starts from. */
    base: string;
    /** Which parts of the game may change. Everything else must not. */
    layers: string[];
    /** Levels that must play exactly as before although rules, numbers or levels may change. */
    protect: string[];
    assumptions: string[];
    accept: Line[];
    signs: { line: string; by: string; verdict: 'ok' | 'no'; words: string; at: string }[];
    /** Why the allowed parts were widened after the start, if they were. */
    widened?: { layers: string[]; why: string; by: string; at: string }[];
}

export const ticketFile = (id: string): string => join(ROOT, 'studio/tickets', `${id}.json`);
export function loadTicket(id: string): Ticket {
    if (!existsSync(ticketFile(id))) throw new Error(`there is no ticket ${id} in studio/tickets/`);
    return readJson(ticketFile(id));
}

export function newTicket(id: string, by: string, words: string, title: string): Ticket {
    if (existsSync(ticketFile(id))) throw new Error(`ticket ${id} is already there`);
    const ticket: Ticket = {
        id, title, asked_by: by, asked_at: new Date().toISOString().slice(0, 10), words, means: '',
        base: git(['rev-parse', 'HEAD']), layers: [], protect: [], assumptions: [], accept: [], signs: []
    };
    writeJson(ticketFile(id), ticket);
    return ticket;
}

/** Is the contract complete enough to start work on? */
export function checkTicket(ticket: Ticket): Finding[] {
    const found: Finding[] = [];
    const wrong = (say: string) => found.push({ level: 'error', say, where: `studio/tickets/${ticket.id}.json` });
    if (!ticket.words?.trim()) wrong('The designer\'s own words are missing (words).');
    if (!ticket.means?.trim()) wrong('It does not say what the player will notice (means).');
    if (!ticket.asked_by?.trim()) wrong('It does not say who asked (asked_by).');
    if (!ticket.base || !gitOk(['cat-file', '-e', `${ticket.base}^{commit}`])) wrong(`The starting commit is not in this repository (base: ${ticket.base}).`);
    if (!ticket.layers?.length) wrong(`No part of the game is allowed to change (layers). One or more of: ${LAYER_NAMES.join(', ')}.`);
    for (const layer of ticket.layers ?? []) if (!LAYER_NAMES.includes(layer)) wrong(`"${layer}" is not a part of the game. Parts: ${LAYER_NAMES.join(', ')}.`);
    if (!ticket.accept?.length) wrong('Nothing says how the change is proven (accept).');
    const ids = new Set<string>();
    for (const line of ticket.accept ?? []) {
        const here = (say: string) => wrong(`Line ${line.id ?? '?'}: ${say}`);
        if (!line.id || ids.has(line.id)) here('needs an id of its own.');
        ids.add(line.id);
        if (!line.says?.trim()) here('does not say what has to be true (says).');
        if (!KINDS.includes(line.kind)) here(`kind is one of ${KINDS.join(', ')}.`);
        if (line.kind === 'rules' && (!line.level || !line.play || !line.expect?.length)) here('a rules line needs level, play and expect.');
        if (line.kind === 'page' && (!line.level || !line.steps?.length || !line.expect?.length)) here('a page line needs level, steps and expect.');
        if (line.kind === 'tuning' && (!line.name || !line.op)) here('a tuning line needs name, op and value.');
        if (line.kind === 'level' && (!line.level || !line.path || !line.op)) here('a level line needs level, path, op and value.');
        if (line.kind === 'shot' && !line.level) here('a shot line needs the level whose picture is to be looked at.');
        if (line.kind === 'person' && !line.who) here('a person line needs who has to say yes (who).');
    }
    if ((ticket.accept ?? []).length > 0 && (ticket.accept ?? []).every((line) => line.kind === 'person')) {
        wrong('Every line waits for a person. At least one point has to be something a program can prove; how it feels stays with the person.');
    }
    const touchesBehaviour = (ticket.layers ?? []).some((layer) => ['rules', 'tuning', 'levels'].includes(layer));
    if (touchesBehaviour && !Array.isArray(ticket.protect)) wrong('Rules, numbers or levels may change: name the levels that must play exactly as before (protect), or give an empty list on purpose.');
    return found;
}

export function sign(id: string, line: string, by: string, verdict: 'ok' | 'no', words: string): Ticket {
    const ticket = loadTicket(id);
    const target = ticket.accept.find((one) => one.id === line);
    if (!target) throw new Error(`ticket ${id} has no line ${line}`);
    if (target.kind !== 'person' && target.kind !== 'shot') throw new Error(`line ${line} is proven by a program, not signed by a person`);
    if (!by.trim()) throw new Error('say who signs (--by)');
    ticket.signs = ticket.signs.filter((one) => one.line !== line);
    ticket.signs.push({ line, by, verdict, words, at: new Date().toISOString() });
    writeJson(ticketFile(id), ticket);
    return ticket;
}

export function widen(id: string, layers: string[], why: string, by: string): Ticket {
    const ticket = loadTicket(id);
    for (const layer of layers) if (!LAYER_NAMES.includes(layer)) throw new Error(`"${layer}" is not a part of the game`);
    if (!why.trim() || !by.trim()) throw new Error('widening needs a reason (--why) and who allowed it (--by)');
    ticket.layers = [...new Set([...ticket.layers, ...layers])];
    ticket.widened = [...(ticket.widened ?? []), { layers, why, by, at: new Date().toISOString() }];
    writeJson(ticketFile(id), ticket);
    return ticket;
}
