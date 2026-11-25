import { describe, expect, it } from 'vitest';
import { decisionsRecord } from '../../lib/model/decisions.mjs';
import { decisionsMarkdown } from '../../lib/model/decisionsMarkdown.mjs';

const SWITCHES = [
  { id: 'Q4', name: 'A', question: 'Is it an edit?', inference: 'Save commits it', alternative: 'not dirty' },
  { id: 'Q5', name: 'B', question: 'Offered | paused?', inference: 'offered paused', alternative: 'not offered paused' },
];
const result = (assignment, breaks, deadlock = null) => ({ assignment, breaks, deadlock, tlcRuns: 2, distinctStates: 10, wallMs: 1500 });
const record = decisionsRecord({
  at: '2026-11-25T00:00:00.000Z', module: 'Feat', cfg: 'Feat.cfg', switches: SWITCHES, defaults: { A: true, B: true },
  only: ['Q5'], invariants: ['TypeOK', 'INV_GONE', 'REACH_A'], baseRules: ['TypeOK'], sweepDir: null,
  results: [
    result({ A: true, B: true }, [{ name: 'REACH_A', steps: 2 }, { name: 'INV_GONE', steps: 3 }]),
    result({ A: true, B: false }, [{ name: 'TypeOK', steps: 1 }], 4),
    result({ A: false, B: true }, [{ name: 'REACH_A', steps: 3 }, { name: 'INV_GONE', steps: 3 }]),
  ],
});
const text = decisionsMarkdown(record);
const lines = text.split('\n');

describe('decisionsMarkdown', () => {
  it('heads the file with the module and what was swept', () => {
    expect(lines[0]).toBe('# Assumption decisions: Feat');
    expect(text).toContain('Swept Q5 (Q4 stays at its cfg value) in 3 combinations');
  });

  it('lists the switches with their question, inference and alternative, escaping pipes', () => {
    expect(text).toContain('| Q | Constant | Question | TRUE (inference) | FALSE (alternative) | cfg | Swept |');
    expect(text).toContain('| Q5 | `B` | Offered \\| paused? | offered paused | not offered paused | TRUE | yes |');
  });

  it('writes one decision row per combination, the answers in plain words', () => {
    expect(text).toContain('| # | Answers | Feature rules broken | Base rules broken | Reach targets unreachable | Change from the default |');
    expect(text).toContain('| 1 (default) | Q4: Save commits it<br>Q5: offered paused | INV_GONE (3 steps) | none | none | none |');
    expect(text).toContain('| 2 | Q4: Save commits it<br>Q5: **not offered paused** | none | TypeOK (1 step), deadlock (4 steps) | REACH_A | '
      + 'newly broken: TypeOK, deadlock; no longer broken: INV_GONE; newly unreachable: REACH_A |');
  });

  it('names a path that changed length', () => {
    expect(text).toContain('| INV_GONE (3 steps) | none | none | path: REACH_A 2 → 3 steps |');
  });

  it('ends with a newline', () => {
    expect(text.endsWith('\n')).toBe(true);
  });
});

describe('decisionsMarkdown: switches no rule tells apart', () => {
  it('names a swept switch whose answer alone changes no rule result', () => {
    const flat = decisionsRecord({
      at: 'x', module: 'Feat', cfg: 'Feat.cfg', switches: SWITCHES, defaults: { A: true, B: true }, only: null,
      invariants: ['TypeOK'], baseRules: ['TypeOK'], sweepDir: null,
      results: [
        result({ A: true, B: true }, []), result({ A: false, B: true }, [{ name: 'TypeOK', steps: 1 }]),
        result({ A: true, B: false }, []), result({ A: false, B: false }, [{ name: 'TypeOK', steps: 1 }]),
      ],
    });
    expect(decisionsMarkdown(flat)).toContain('**No rule tells the answers apart:** Q5. Flipping it alone (the others at the inference) changes no rule result');
    expect(text).not.toContain('No rule tells the answers apart');
  });
});
