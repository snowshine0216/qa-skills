// The three run rates from the generated data, as they read after the spec's changes. Pure.
const CONFIRMED_PLAN = 'confirmed escape · missed at plan';

// Escape recall counts confirmed escapes at any step as misses; run recall leaves plan misses out.
const escapeUnits = (recall) => ({
  hits: recall.hits,
  misses: [...recall.misses, ...recall.leftOut.filter((u) => u.reason.startsWith(CONFIRMED_PLAN)).map((u) => ({ ...u, reason: 'confirmed escape · missed at plan' }))],
  pending: recall.pending,
  leftOut: recall.leftOut.filter((u) => !u.reason.startsWith(CONFIRMED_PLAN)),
});

const precisionUnits = (issues) => ({
  hits: issues.filter((i) => i.verdict === 'real'),
  misses: issues.filter((i) => i.verdict === 'false alarm'),
  pending: issues.filter((i) => !i.verdict),
});

const summary = (units) => ({
  k: units.hits.length, n: units.hits.length + units.misses.length, pending: units.pending.length,
  corrected: [...units.hits, ...units.misses].filter((u) => u.corrected).length,
  total: units.hits.length + units.misses.length + units.pending.length + (units.leftOut?.length ?? 0),
});

export const buildMetrics = ({ recallUnits, issues }) => {
  const precision = precisionUnits(issues);
  const escape = escapeUnits(recallUnits);
  return [
    { id: 'run.detection.precision', kind: 'finding', label: 'Reported findings confirmed real', units: precision, ...summary(precision),
      formula: 'Every product issue the run reported (I-xx). Real when your answer, the run, or its Jira defect says so; pending while it has no key and no answer.',
      change: 'Counts all 36 reported issues, not just the 11 filed ones.', before: '8 / 8 · 3 pending' },
    { id: 'run.detection.recall-observed', kind: 'defect', label: 'Defects the run caught (of those it could catch)', units: recallUnits, ...summary(recallUnits),
      formula: 'Defects on tested features: found = ai-discovered and real; missed = confirmed escape at run or misclassified. Plan, filing and out-of-reach escapes, Won\'t Fix and rejected answers are left out.',
      change: 'BCIN-10464 (Won\'t Fix) left out; "corrected" counts only answers that changed a result.', before: '23 / 24 · 10 corrected' },
    { id: 'escape.recall', kind: 'defect', label: 'Escape recall', units: escape, ...summary(escape),
      formula: 'AI-found real ÷ (AI-found real + confirmed escapes at any step). Won\'t Fix and rejected answers are left out.',
      change: 'BCIN-10464 (Won\'t Fix) left out.', before: '23 / 29' },
  ];
};
