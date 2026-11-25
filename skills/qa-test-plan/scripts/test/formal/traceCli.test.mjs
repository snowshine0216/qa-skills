// traceCli: argument parsing for check-trace.mjs and trace-from-counterexample.mjs, and the check summary.
import { describe, expect, it } from 'vitest';
import { checkSummary, parseCheckArgs, parseWitnessArgs } from '../../lib/formal/traceCli.mjs';

describe('parseCheckArgs', () => {
  it('reads the feature folder, the observed trace and repeated --const overrides', () => {
    expect(parseCheckArgs(['f', 'o.jsonl', '--const', 'MaxVer=6', '--const', 'MaxUndo=3'])).toEqual({
      featureDir: 'f', observed: 'o.jsonl', consts: ['MaxVer=6', 'MaxUndo=3'], bisect: true,
    });
  });

  it('turns bisection off with --no-bisect', () => {
    expect(parseCheckArgs(['f', 'o.jsonl', '--no-bisect']).bisect).toBe(false);
  });

  it('throws the usage on a wrong count, an unknown option or a --const without a value', () => {
    expect(() => parseCheckArgs([])).toThrow(/^Usage/);
    expect(() => parseCheckArgs(['f', 'o', 'x'])).toThrow(/^Usage/);
    expect(() => parseCheckArgs(['f', 'o', '--nope'])).toThrow(/^Usage/);
    expect(() => parseCheckArgs(['f', 'o', '--const'])).toThrow(/^Usage/);
  });
});

describe('parseWitnessArgs', () => {
  it('reads the feature folder, the rule to break and the output file', () => {
    expect(parseWitnessArgs(['f', 'INV_X', 'out.jsonl', '--const', 'MaxVer=4'])).toEqual({
      featureDir: 'f', invariant: 'INV_X', output: 'out.jsonl', consts: ['MaxVer=4'],
    });
  });

  it('throws the usage on a rule name that is not an identifier', () => {
    expect(() => parseWitnessArgs(['f', 'bad name', 'o'])).toThrow(/^Usage/);
  });
});

describe('checkSummary', () => {
  it('an accepted trace: every step matched', () => {
    expect(checkSummary({ steps: 5, full: { verdict: 'accepted', depth: 5 }, acceptedPrefix: null, wallMs: 1200, runs: 1 }))
      .toEqual({ accepted: true, steps: 5, acceptedPrefix: 5, tlcDepth: 5, wallMs: 1200, runs: 1 });
  });

  it('a rejected trace: the bisected prefix, and the depth of the full run beside it', () => {
    expect(checkSummary({ steps: 8, full: { verdict: 'rejected', depth: 3 }, acceptedPrefix: 3, wallMs: 4000, runs: 4 }))
      .toEqual({ accepted: false, steps: 8, acceptedPrefix: 3, tlcDepth: 3, wallMs: 4000, runs: 4 });
  });

  it('a rejected trace without bisection: the prefix is not recorded', () => {
    expect(checkSummary({ steps: 8, full: { verdict: 'rejected', depth: 3 }, acceptedPrefix: null, wallMs: 900, runs: 1 })
      .acceptedPrefix).toBeNull();
  });
});
