import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tlcBreak } from '../../lib/formal/tlcBreak.mjs';

const fixture = name => readFileSync(new URL(`./fixtures/trace/${name}`, import.meta.url), 'utf8');
const SUMMARY = ['7 states generated, 6 distinct states found, 0 states left on queue.',
  'The depth of the complete state graph search is 3.'];

describe('tlcBreak', () => {
  it('reads an invariant violation and its path length (states minus one)', () => {
    expect(tlcBreak(fixture('witness-reach.tlc.out')))
      .toEqual({ kind: 'broken', name: 'REACH_RFR_AFTER_EXECUTED_UNSAVED_TEMPLATE', steps: 4, distinctStates: 317 });
  });

  it('reads a violation by the initial state as a path of 0 steps', () => {
    expect(tlcBreak(fixture('witness-initial.tlc.out')))
      .toEqual({ kind: 'broken', name: 'RULE_X', steps: 0, distinctStates: null });
  });

  it('reads a deadlock and its path length', () => {
    const text = ['Error: Deadlock reached.', 'Error: The behavior up to this point is:', 'State 1: <Initial predicate>',
      '/\\ x = 0', '', 'State 2: <Step line 3, col 1 to line 3, col 9 of module M>', '/\\ x = 1', '', ...SUMMARY].join('\n');
    expect(tlcBreak(text)).toEqual({ kind: 'deadlock', name: null, steps: 1, distinctStates: 6 });
  });

  it('reads a finished run with no error as holds', () => {
    expect(tlcBreak(fixture('rejected.tlc.out'))).toEqual({ kind: 'holds', name: null, steps: null, distinctStates: 6 });
  });

  it('reads anything else as an error with the first Error line', () => {
    const text = 'Error: TLC threw an unexpected exception.\nThe exception was a java.lang.RuntimeException\n';
    expect(tlcBreak(text)).toEqual({ kind: 'error', reason: 'Error: TLC threw an unexpected exception.' });
    expect(tlcBreak(null)).toEqual({ kind: 'error', reason: 'tlc.out is missing' });
    expect(tlcBreak('Starting...\n')).toEqual({ kind: 'error', reason: 'tlc.out has no verdict' });
  });
});
