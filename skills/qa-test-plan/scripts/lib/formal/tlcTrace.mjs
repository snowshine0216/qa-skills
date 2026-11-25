// Reading TLC output for trace validation (tla2tools 1.7.4, "TLC2 Version 2.19"). Pure.
// traceVerdict: a violation of the trace module's TraceNotDone means a behavior matched the whole observed trace
// (accepted); a finished run with no violation means none did (rejected); anything else is an error.
// The search depth of a rejected run is the longest prefix TLC matched (i counts states from 1, one per level).
// errorTraceObservations: the action and the "obs" variable of each state of a witness counterexample.
import { parseTlaValue } from '../model/tlaValue.mjs';

const COMPLETED = /^Model checking completed\. No error has been found\.$/m;
const DEPTH = /^The depth of the complete state graph search is ([\d,]+)\.$/m;
const depthOf = text => { const match = DEPTH.exec(text); return match ? Number(match[1].replace(/,/g, '')) : null; };
const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function traceVerdict(text, invariant = 'TraceNotDone') {
  const body = String(text ?? '');
  const depth = depthOf(body);
  if (new RegExp(`^Error: Invariant ${escapeRe(invariant)} is violated`, 'm').test(body)) {
    return { verdict: 'accepted', depth, reason: null };
  }
  if (COMPLETED.test(body)) return { verdict: 'rejected', depth, reason: null };
  const error = body.split('\n').find(line => line.startsWith('Error:'));
  return { verdict: 'error', depth: null, reason: error ?? 'tlc.out has no verdict' };
}

const STATE = /^State (\d+): <(.+)>$/;
const actionOf = label => (label.startsWith('W_') ? label.slice(2).split(' ')[0] : null);

// TLC's closing lines after a counterexample ("N states generated", "The depth of ...", "Finished in ...").
const SUMMARY = /^(\d[\d,]* states generated|The depth of |The average outdegree |Finished in )/;
const endsState = line => line.trim() === '' || SUMMARY.test(line);

// One output line folded into the blocks: a header opens a block, a blank or summary line closes it.
function addLine({ blocks, open }, line) {
  const header = STATE.exec(line);
  if (header) return { blocks: [...blocks, { n: Number(header[1]), label: header[2], body: [] }], open: true };
  if (!open || endsState(line)) return { blocks, open: false };
  const last = blocks[blocks.length - 1];
  return { blocks: [...blocks.slice(0, -1), { ...last, body: [...last.body, line] }], open };
}

// The lines of each counterexample state, from its "State n: <label>" header to the next blank or summary line.
function stateBlocks(lines) {
  const start = lines.findIndex(line => line.startsWith('Error: The behavior up to this point is:'));
  if (start < 0) throw new Error('the TLC output has no counterexample');
  return lines.slice(start + 1).reduce(addLine, { blocks: [], open: false }).blocks;
}

// The value of variable name in a state body: its "/\ name = " line and the continuation lines after it.
function variableText(body, name) {
  const at = body.findIndex(line => line.startsWith(`/\\ ${name} = `));
  if (at < 0) return null;
  const end = body.findIndex((line, index) => index > at && line.startsWith('/\\ '));
  return body.slice(at, end < 0 ? body.length : end).join('\n').slice(`/\\ ${name} = `.length);
}

export function errorTraceObservations(text) {
  return stateBlocks(String(text ?? '').split('\n')).map(block => {
    const value = variableText(block.body, 'obs');
    if (value === null) throw new Error(`state ${block.n} has no obs variable`);
    return { action: actionOf(block.label), obs: parseTlaValue(value) };
  });
}
