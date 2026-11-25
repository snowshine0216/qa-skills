import { describe, expect, it } from 'vitest';
import { classifyBreaks, decisionsRecord, decisionsSummary } from '../../lib/model/decisions.mjs';

const INVARIANTS = ['TypeOK', 'INV_NOLOSS', 'INV_GONE', 'REACH_A', 'REACH_B'];
const BASE = ['TypeOK', 'INV_NOLOSS'];
const SWITCHES = [
  { id: 'Q4', name: 'A', question: 'q4?', inference: 'Save commits it', alternative: 'not dirty' },
  { id: 'Q5', name: 'B', question: 'q5?', inference: 'offered paused', alternative: 'not offered paused' },
];

describe('classifyBreaks', () => {
  it('splits breaks into feature rules, base rules and reach targets, and lists the reach targets that held', () => {
    const breaks = [{ name: 'REACH_A', steps: 2 }, { name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_GONE', steps: 3 }];
    expect(classifyBreaks({ breaks, deadlock: null, invariants: INVARIANTS, baseRules: BASE })).toEqual({
      featureRulesBroken: [{ name: 'INV_GONE', steps: 3 }],
      baseRulesBroken: [{ name: 'INV_NOLOSS', steps: 3 }],
      reach: [{ name: 'REACH_A', steps: 2 }],
      reachUnreachable: ['REACH_B'],
      deadlock: null,
    });
  });

  it('keeps a deadlock and its path length', () => {
    expect(classifyBreaks({ breaks: [], deadlock: 4, invariants: [], baseRules: BASE }).deadlock).toEqual({ steps: 4 });
  });
});

const result = (assignment, breaks, extra = {}) => ({
  assignment, breaks, deadlock: null, tlcRuns: breaks.length + 1, distinctStates: 100, wallMs: 50, ...extra,
});

const record = decisionsRecord({
  at: '2026-11-25T00:00:00.000Z', module: 'Feat', cfg: 'Feat.cfg', switches: SWITCHES, defaults: { A: true, B: true },
  only: ['Q5'], invariants: INVARIANTS, baseRules: BASE, sweepDir: 'output/x/sweep',
  results: [
    result({ A: true, B: true }, [{ name: 'REACH_A', steps: 2 }, { name: 'INV_GONE', steps: 3 }]),
    result({ A: true, B: false }, [{ name: 'INV_NOLOSS', steps: 5 }]),
    result({ A: false, B: true }, [{ name: 'INV_GONE', steps: 4 }, { name: 'REACH_A', steps: 3 }]),
  ],
});

describe('decisionsRecord', () => {
  it('names the schema, the switches and which of them the sweep varied', () => {
    expect(record).toMatchObject({ schema: 'formal-decisions/v1', module: 'Feat', cfg: 'Feat.cfg', only: ['Q5'], sweepDir: 'output/x/sweep' });
    expect(record.switches).toEqual([
      { ...SWITCHES[0], default: true, swept: false },
      { ...SWITCHES[1], default: true, swept: true },
    ]);
  });

  it('gives each combination its answers by question id, its broken rules and its change from the default', () => {
    expect(record.combinations[0]).toMatchObject({
      answers: { Q4: true, Q5: true }, isDefault: true, featureRulesBroken: [{ name: 'INV_GONE', steps: 3 }],
      reach: [{ name: 'REACH_A', steps: 2 }], reachUnreachable: ['REACH_B'],
      vsDefault: { newlyBroken: [], noLongerBroken: [], newlyUnreachable: [], pathChanged: [] }, tlcRuns: 3, distinctStates: 100, wallMs: 50,
    });
    expect(record.combinations[1]).toMatchObject({
      answers: { Q4: true, Q5: false }, isDefault: false, baseRulesBroken: [{ name: 'INV_NOLOSS', steps: 5 }],
      vsDefault: { newlyBroken: ['INV_NOLOSS'], noLongerBroken: ['INV_GONE'], newlyUnreachable: ['REACH_A'], pathChanged: [] },
    });
  });

  it('lists the rules and reach targets whose shortest path changed length', () => {
    expect(record.combinations[2].vsDefault).toEqual({
      newlyBroken: [], noLongerBroken: [], newlyUnreachable: [],
      pathChanged: [{ name: 'INV_GONE', from: 3, to: 4 }, { name: 'REACH_A', from: 2, to: 3 }],
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(record)).toBe(true);
  });
});

describe('decisionsSummary', () => {
  it('counts the combinations and those that change a rule result', () => {
    expect(decisionsSummary(record, { wallMs: 9, files: ['a.md', 'b.json'] })).toEqual({
      ok: true, module: 'Feat', swept: ['Q5'], combinations: 3, changed: 2, wallMs: 9, files: ['a.md', 'b.json'],
    });
  });
});
