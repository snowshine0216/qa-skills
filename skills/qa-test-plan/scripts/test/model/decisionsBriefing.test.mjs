import { describe, expect, it } from 'vitest';
import { decisionsRecord } from '../../lib/model/decisions.mjs';
import { decisionsBriefing } from '../../lib/model/decisionsBriefing.mjs';

const SWITCHES = [
  { id: 'Q4', name: 'A', question: 'Is it an edit?', inference: 'Save commits it', alternative: 'not dirty' },
  { id: 'Q5', name: 'B', question: 'Offered paused?', inference: 'offered', alternative: 'not offered' },
  { id: 'Q6', name: 'C', question: 'Drag-out?', inference: 'both modes', alternative: 'grid mode only' },
];
const result = (assignment, breaks) => ({ assignment, breaks, deadlock: null, tlcRuns: 1, distinctStates: 1, wallMs: 1 });
const build = (only, results) => decisionsRecord({
  at: 'x', module: 'Feat', cfg: 'Feat.cfg', switches: SWITCHES, defaults: { A: true, B: true, C: true }, only,
  invariants: ['TypeOK', 'INV_ASK', 'INV_R', 'REACH_P'], baseRules: ['TypeOK', 'INV_ASK'], sweepDir: null, results,
});

const record = build(['Q4', 'Q5'], [
  result({ A: true, B: true, C: true }, [{ name: 'INV_ASK', steps: 3 }, { name: 'REACH_P', steps: 2 }]),
  result({ A: false, B: true, C: true }, [{ name: 'INV_ASK', steps: 3 }, { name: 'INV_R', steps: 2 }, { name: 'REACH_P', steps: 2 }]),
  result({ A: true, B: false, C: true }, [{ name: 'INV_ASK', steps: 3 }]),
  result({ A: false, B: false, C: true }, [{ name: 'INV_ASK', steps: 3 }, { name: 'INV_R', steps: 2 }]),
]);
const text = decisionsBriefing(record);

describe('decisionsBriefing', () => {
  it('gives each question a heading and the rows for its two answers, the others at the inference', () => {
    expect(text).toContain('### Q4: Is it an edit?');
    expect(text).toContain('| Answer (other questions at the inference) | Rules broken (shortest path) | Reach targets unreachable | Change from the inference |');
    expect(text).toContain('| TRUE (inference): Save commits it | INV_ASK (3 steps) | none | none |');
    expect(text).toContain('| FALSE: not dirty | INV_R (2 steps), INV_ASK (3 steps) | none | newly broken: INV_R |');
    expect(text).toContain('| FALSE: not offered | INV_ASK (3 steps) | REACH_P | newly unreachable: REACH_P |');
  });

  it('says when a question was not swept', () => {
    expect(text).toContain('### Q6: Drag-out?');
    expect(text).toContain('Not swept (--only); its cfg value is TRUE: both modes.');
  });

  it('says when no rule result tells the answers apart', () => {
    const flat = decisionsBriefing(build(['Q6'], [
      result({ A: true, B: true, C: true }, [{ name: 'INV_ASK', steps: 3 }]),
      result({ A: true, B: true, C: false }, [{ name: 'INV_ASK', steps: 3 }]),
    ]));
    expect(flat).toContain('No rule result tells the two answers apart: the model has no rule this answer can break.');
  });

  it('points at the full table and ends with a newline', () => {
    expect(text).toContain('model/decisions.md');
    expect(text.endsWith('\n')).toBe(true);
  });
});
