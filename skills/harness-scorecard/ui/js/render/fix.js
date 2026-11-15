// Fix funnel from the settled fix facts attached to each TC (/api/tcs): Fix Bot and direct
// qa-wdio-fix-jobs episodes, through merge (GitHub) to "stayed green 14 days" (later daily runs).
import { pct, share } from '../format.js';
import { barList, panel } from './primitives.js';

const STEPS = [['handed', 'Handed to a fixer'], ['plan', 'Plan written'], ['approved', 'Plan approved'], ['implemented', 'Implemented'], ['local-green', 'Local 3/3 green'], ['pr', 'In an opened PR'], ['merged', 'Merged']];
const rank = (step) => STEPS.findIndex(([s]) => s === step);

export const renderFix = (tcs) => {
  const fixes = [...new Map(tcs.filter((t) => t.fix).map((t) => [t.fix.tc, t.fix])).values()];
  if (!fixes.length) return '<p class="empty" role="status">No fix episodes in this range.</p>';
  const stepRows = STEPS.map(([step, label], i) => ({ label, n: fixes.filter((f) => rank(f.step) >= i).length, tone: 'accent' }));
  const rows = [...stepRows, { label: 'Stayed green 14 days', n: fixes.filter((f) => f.outcome === 'green').length, tone: 'accent' }]
    .map((row, i, all) => ({ ...row, stepRate: i === 0 ? null : share(row.n, all[i - 1].n) }));
  const bounced = fixes.filter((f) => f.bounced).length;
  const refailed = fixes.filter((f) => f.outcome === 'refailed').length;
  return `<div class="two-col">${panel(
    `Fix funnel (${fixes.length} TCs, latest episode each)`,
    barList(rows, { max: Math.max(1, rows[0].n), detail: (r) => (r.stepRate === null ? '' : `${pct(r.stepRate)} of prev`), label: 'Fix funnel steps' }),
    `${refailed} merged fix(es) failed again within 14 days or were fixed again; ${bounced} episode(s) bounced back as product issues.`,
  )}</div>`;
};
