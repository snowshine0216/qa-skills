// Pure panel data for the pipeline and fix sections, computed from filtered TC rows.
import { FIX_STEPS, NOT_ASSESSED, RECORDED_MODELS, RISKY_FLAGS, TRIAGE, VIEWS } from '../data/catalog.js';
import { rate } from '../format.js';

const count = (rows, predicate) => rows.filter(predicate).length;

export const triageCounts = (tcs) => TRIAGE.map(([cls]) => ({ cls, n: count(tcs, (t) => t.triage === cls) }));

const FLIP_ROWS = [
  { triage: 'Possible prod', agreeCol: 0 },
  { triage: 'Script', agreeCol: 1 },
  { triage: 'Env / infra', agreeCol: 2 },
];
const FLIP_COLS = ['Product', 'Hand pass (script)', 'Fallback'];

export const flipMatrix = (tcs) => ({
  cols: FLIP_COLS,
  rows: FLIP_ROWS.map((row) => ({
    ...row,
    cells: FLIP_COLS.map((col) => count(tcs, (t) => t.triage === row.triage && t.hand === col)),
  })),
});

export const handFlipRate = (matrix) => {
  const conclusive = matrix.rows.flatMap((row) => row.cells.slice(0, 2).map((n, col) => ({ n, agree: col === row.agreeCol })));
  const total = conclusive.reduce((sum, c) => sum + c.n, 0);
  return rate(conclusive.filter((c) => !c.agree).reduce((sum, c) => sum + c.n, 0), total);
};

export const defectOutcomes = (tcs) => {
  const defects = tcs.filter((t) => t.defect).map((t) => t.defect.outcome);
  return {
    filed: defects.length,
    confirmed: count(defects, (o) => o === 'confirmed'),
    wontFix: count(defects, (o) => o === 'wontFix'),
    rejected: count(defects, (o) => o === 'rejected'),
    pending: count(defects, (o) => o === 'pending'),
  };
};

export const fallbackReasons = (tcs) => {
  const reasons = [...new Set(tcs.map((t) => t.fallbackReason).filter(Boolean))];
  const ordered = [...reasons.filter((r) => r !== NOT_ASSESSED).sort(), ...reasons.filter((r) => r === NOT_ASSESSED)];
  return ordered.map((reason) => ({ reason, n: count(tcs, (t) => t.fallbackReason === reason) })).sort((a, b) => b.n - a.n);
};

export const fixFunnel = (tcs) => {
  const fixes = tcs.filter((t) => t.fix).map((t) => t.fix);
  return FIX_STEPS.map((step, index) => ({ step, n: count(fixes, (f) => f.step >= index) }));
};

export const localVsGreen = (tcs) => {
  const fixes = tcs.filter((t) => t.fix).map((t) => t.fix);
  return { implemented: count(fixes, (f) => f.step >= 3), localGreen: count(fixes, (f) => f.step >= 4) };
};

export const riskyFlags = (tcs) => {
  const prs = tcs.filter((t) => t.fix && t.fix.step >= 5).map((t) => t.fix);
  return {
    prs: prs.length,
    flags: RISKY_FLAGS.map(([flag]) => ({
      flag,
      n: count(prs, (f) => f.risky?.flag === flag && !f.risky.approved),
      approved: count(prs, (f) => f.risky?.flag === flag && f.risky.approved),
    })),
  };
};

export const viewHealth = (health) =>
  VIEWS.map(({ view }) => {
    const rows = health.filter((h) => h.view === view);
    return { view, jobs: rows.reduce((s, h) => s + h.jobs, 0), passed: rows.reduce((s, h) => s + h.passed, 0) };
  }).filter((v) => v.jobs > 0);

export const modelMix = (filtered) => {
  const models = [...filtered.tcs, ...Object.values(filtered.lanes).flat()].map((row) => row.model);
  const counts = models.reduce((acc, m) => ({ ...acc, [m]: (acc[m] ?? 0) + 1 }), {});
  return Object.entries(counts)
    .map(([model, runs]) => ({ model, runs, recorded: RECORDED_MODELS.has(model) }))
    .sort((a, b) => b.runs - a.runs);
};
