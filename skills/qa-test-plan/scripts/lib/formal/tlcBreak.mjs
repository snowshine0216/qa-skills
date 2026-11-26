// What one TLC run (no -continue) ended with, from its tlc.out (tla2tools 1.7.4). Pure.
// TLC stops at the first broken invariant or deadlock; with one worker its search is breadth-first, so the path it
// prints is a shortest one. steps = the states on the path minus one (0 for a violation by the initial state).
// kind: broken | deadlock | holds | error. distinctStates comes from the final count line (parseTlcOut.mjs).
import { parseTlcOut } from './parseTlcOut.mjs';

const VIOLATED = /^Error: Invariant (\S+) is violated( by the initial state)?/m;
const DEADLOCK = /^Error: Deadlock reached\./m;
const COMPLETED = /^Model checking completed\. No error has been found\.$/m;
const STATE = /^State (\d+): /gm;

const pathSteps = text => Math.max(0, ...[...text.matchAll(STATE)].map(m => Number(m[1]))) - 1;
const verdict = (kind, name, steps, text) => ({ kind, name, steps, distinctStates: parseTlcOut(text).distinctStates });

export function tlcBreak(text) {
  if (text === null || text === undefined) return { kind: 'error', reason: 'tlc.out is missing' };
  const violated = VIOLATED.exec(text);
  if (violated) return verdict('broken', violated[1], violated[2] ? 0 : pathSteps(text), text);
  if (DEADLOCK.test(text)) return verdict('deadlock', null, pathSteps(text), text);
  if (COMPLETED.test(text)) return verdict('holds', null, null, text);
  const error = text.split('\n').find(line => line.startsWith('Error:'));
  return { kind: 'error', reason: error ?? 'tlc.out has no verdict' };
}
