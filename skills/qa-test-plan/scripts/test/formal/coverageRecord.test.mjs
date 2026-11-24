// formal-coverage/v1: one check-model-coverage run over a feature folder.
import { describe, expect, it } from 'vitest';
import { buildCoverage, validateCoverage } from '../../lib/formal/coverageRecord.mjs';

const arrows = [
  { from: 'a', step: 's', to: 'b' }, { from: 'b', step: 's', to: 'c' }, { from: 'c', step: 's', to: 'd' }, { from: 'd', step: 's', to: 'e' },
];
const rows = [
  { from: 'a', step: 's', to: 'b', cases: ['TC-02', 'TC-01'], disposition: null },
  { from: 'b', step: 's', to: 'c', cases: [], disposition: 'not in scope' },
  { from: 'c', step: 's', to: 'd', cases: ['TC-02'], disposition: null },
  { from: 'x', step: 's', to: 'y', cases: ['TC-09'], disposition: null },
];

describe('buildCoverage', () => {
  it('counts covered, not tested and unmapped arrows and lists the cases used on model arrows', () => {
    const record = buildCoverage({ at: '2026-11-24T10:00:00.000Z', wallMs: 10400, graphStates: 44002, arrows, rows, exit: 1 });
    expect(record).toEqual({
      schema: 'formal-coverage/v1', at: '2026-11-24T10:00:00.000Z', wallMs: 10400, graphStates: 44002,
      arrows: 4, covered: 2, notTested: 1, unmapped: 1, casesUsed: ['TC-01', 'TC-02'], exit: 1,
    });
    expect(Object.isFrozen(record)).toBe(true);
    expect(validateCoverage(record)).toEqual([]);
  });

  it('rejects counts that do not add up and a bad schema', () => {
    const record = buildCoverage({ at: '2026-11-24T10:00:00.000Z', wallMs: 1, graphStates: 1, arrows, rows, exit: 0 });
    expect(validateCoverage({ ...record, covered: 3 })).toEqual(['covered, notTested and unmapped must add up to arrows']);
    expect(validateCoverage({ ...record, schema: 'v0' })).toEqual(['schema must be formal-coverage/v1']);
    expect(validateCoverage({ ...record, casesUsed: ['TC-1; rm'] })).toEqual(['casesUsed must list TC-n ids']);
  });
});
