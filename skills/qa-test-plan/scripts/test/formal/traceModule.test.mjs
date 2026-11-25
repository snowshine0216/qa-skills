// traceModule: the TLA+ module that asks TLC whether the feature model can show an observed trace.
import { describe, expect, it } from 'vitest';
import { traceModule } from '../../lib/formal/traceModule.mjs';

const lines = [
  { i: 0, t: null, action: null, obs: { screen: 'closed' } },
  { i: 1, t: 10, action: 'open', obs: { screen: 'author', grid: ['M', 'A'] } },
  { i: 2, t: 20, action: 'Wait', obs: {} },
];

describe('traceModule', () => {
  const { name, text } = traceModule({ feature: 'XButtonRemoveOnBase', lines });

  it('names the module after the feature and extends its observation module', () => {
    expect(name).toBe('XButtonRemoveOnBaseTrace');
    expect(text).toMatch(/^-+ MODULE XButtonRemoveOnBaseTrace -+$/m);
    expect(text).toMatch(/^EXTENDS XButtonRemoveOnBaseObs, Naturals, Sequences$/m);
    expect(text).toMatch(/^VARIABLE i$/m);
    expect(text.trimEnd()).toMatch(/\n=+$/);
  });

  it('holds the observations in order as records of the fields they have (lists become sets)', () => {
    expect(text).toContain([
      'Trace == <<',
      '  [screen |-> "closed"],',
      '  [screen |-> "author", grid |-> {"A", "M"}],',
      '  [f \\in {} |-> TRUE]',
      '>>',
    ].join('\n'));
  });

  it('starts at the model start matching the first observation', () => {
    expect(text).toMatch(/^TraceInit == Init \/\\ i = 1 \/\\ Matches\(Trace\[1\]\)$/m);
  });

  it('takes one model step or none per observed step and matches the next observation on the primed state only', () => {
    expect(text).toContain('MatchesNext(o) == \\A f \\in DOMAIN o : o[f] = ObsOf\'[f]');
    expect(text).toContain([
      'TraceNext ==',
      '  /\\ i < Len(Trace)',
      '  /\\ i\' = i + 1',
      '  /\\ (Next \\/ UNCHANGED allVars)',
      '  /\\ MatchesNext(Trace[i + 1])',
    ].join('\n'));
  });

  it('defines the invariant whose violation means the whole trace was matched', () => {
    expect(text).toMatch(/^TraceNotDone == i < Len\(Trace\)$/m);
  });

  it('refuses a feature name that is not a TLA+ module name and an empty trace', () => {
    expect(() => traceModule({ feature: 'bad name', lines })).toThrow(/module name/);
    expect(() => traceModule({ feature: 'F', lines: [] })).toThrow(/no observations/);
  });
});
