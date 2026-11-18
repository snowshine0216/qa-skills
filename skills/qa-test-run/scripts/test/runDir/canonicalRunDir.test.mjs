import { describe, expect, it } from 'vitest';
import { canonicalRunDir, mintRunId } from '../../lib/runDir/canonicalRunDir.mjs';

describe('canonicalRunDir', () => {
  it('places the run under the main root output folder', () => {
    expect(canonicalRunDir({ mainRoot: '/repo/qa-skills', key: 'BCVE-11350', runId: '20261118-1132' }))
      .toBe('/repo/qa-skills/output/qa-test-run/BCVE-11350/runs/20261118-1132');
  });

  it('accepts a suffixed key and a named resumed run', () => {
    expect(canonicalRunDir({ mainRoot: '/repo', key: 'BCIN-1140-android', runId: 'run-a' }))
      .toBe('/repo/output/qa-test-run/BCIN-1140-android/runs/run-a');
  });

  it.each(['', '..', '../BCIN-1', 'BCIN-1/x', '.hidden', 'a b'])('rejects unsafe key %j', key => {
    expect(() => canonicalRunDir({ mainRoot: '/repo', key, runId: '20261118-1132' })).toThrow(/feature key/);
  });

  it.each(['', '..', '../x', 'a/b', 'runs/20261118-1132', '.x'])('rejects run id %j that is not one safe segment', runId => {
    expect(() => canonicalRunDir({ mainRoot: '/repo', key: 'BCIN-1', runId })).toThrow(/run id/);
  });

  it('rejects a relative main root', () => {
    expect(() => canonicalRunDir({ mainRoot: 'repo', key: 'BCIN-1', runId: 'r' })).toThrow(/absolute/);
  });
});

describe('mintRunId', () => {
  it('formats local time as YYYYMMDD-HHMM', () => {
    expect(mintRunId(new Date(2026, 10, 18, 9, 5, 59))).toBe('20261118-0905');
    expect(mintRunId(new Date(2026, 0, 2, 23, 41))).toBe('20260102-2341');
  });
});
