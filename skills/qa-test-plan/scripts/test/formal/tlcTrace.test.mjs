// tlcTrace: the verdict of a trace-validation TLC run and the observations of a witness counterexample,
// on real TLC 2.19 output captured from the BCIN-6386 pilot model (paths replaced by /work and /tmp).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { errorTraceObservations, traceVerdict } from '../../lib/formal/tlcTrace.mjs';

const fixture = name => readFileSync(new URL(`fixtures/trace/${name}.tlc.out`, import.meta.url), 'utf8');

describe('traceVerdict', () => {
  it('reads a TraceNotDone violation as accepted', () => {
    expect(traceVerdict(fixture('accepted'))).toEqual({ verdict: 'accepted', depth: 3, reason: null });
  });

  it('reads a finished run with no violation as rejected, with the search depth (the matched prefix)', () => {
    expect(traceVerdict(fixture('rejected'))).toEqual({ verdict: 'rejected', depth: 3, reason: null });
  });

  it('reads the depth line even when the output has no final count line', () => {
    const text = 'Model checking completed. No error has been found.\nThe depth of the complete state graph search is 12.\n';
    expect(traceVerdict(text)).toEqual({ verdict: 'rejected', depth: 12, reason: null });
  });

  it('reads a violation by the initial state (a one-line trace) as accepted', () => {
    const text = 'Error: Invariant TraceNotDone is violated by the initial state:\n/\\ i = 1\n';
    expect(traceVerdict(text).verdict).toBe('accepted');
  });

  it('gives an error with the first TLC error line when there is no verdict', () => {
    const text = 'Parsing file /work/src/F.tla\nError: Unknown operator: `Matches`.\nFinished in 00s\n';
    expect(traceVerdict(text)).toEqual({ verdict: 'error', depth: null, reason: 'Error: Unknown operator: `Matches`.' });
    expect(traceVerdict('').reason).toBe('tlc.out has no verdict');
  });

  it('treats a violation of another invariant as an error, not an acceptance', () => {
    const text = 'Error: Invariant TypeOK is violated.\n';
    expect(traceVerdict(text).verdict).toBe('error');
  });
});

describe('errorTraceObservations', () => {
  it('reads the action and the observation of every counterexample state', () => {
    const states = errorTraceObservations(fixture('witness-reach'));
    expect(states.map(s => s.action)).toEqual([
      null, 'YouOpenReport', 'YouClickEdit', 'YouAddToTheTemplate', 'YouChooseRemoveFromReportInTheMenu',
    ]);
    expect(states[0].obs).toEqual({ screen: 'closed', retrieval: 'paused', grid: ['A', 'M'], ro: ['A', 'M'], undo: false });
    expect(states[4].obs.screen).toBe('author');
    expect(states[4].obs.retrieval).toBe('live');
    expect(states[4].obs.undo).toBe(false);
  });

  it('throws when the output has no counterexample', () => {
    expect(() => errorTraceObservations(fixture('rejected'))).toThrow(/no counterexample/);
  });

  it('throws when a state has no obs variable', () => {
    const text = 'Error: The behavior up to this point is:\nState 1: <Initial predicate>\n/\\ x = 1\n\n';
    expect(() => errorTraceObservations(text)).toThrow(/state 1 has no obs/);
  });
});
