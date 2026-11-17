// Per-skill scorecard (METRICS-CATALOG §2): Success / Precision / Recall per skill and Grok bot,
// plus the Stage 2 cost columns for every skill but defect filing and verify.
import { esc } from '../format.js';
import { resultCell } from './result.js';
import { COST_HEADERS, costRow, renderCostCells, renderCostInline } from './cost.js';

const ROWS = Object.freeze([
  { skill: 'Grok Review Bot', role: 'triage', success: 'review.coverage', precision: 'review.prod-precision', recall: 'review.prod-recall-observed', cost: 'review' },
  { skill: 'Grok Test Bot', role: 'hand repro', success: 'hand.conclusive', precision: 'hand.product-precision', recall: 'hand.product-recall-observed', cost: 'hand' },
  { skill: 'Defect filing', role: 'any workflow', success: { note: 'filing is the claim' }, precision: 'defect.precision', recall: { note: '— covered by New feature test and Automation review recall' } },
  { skill: 'Grok Fix Bot', role: 'script fixes', success: 'fix.success', precision: 'fix.precision', recall: { note: 'success covers it' }, cost: 'fix' },
  { skill: 'qa-wdio-fix-jobs', role: 'direct calls', success: 'fixdirect.success', precision: 'fixdirect.precision', recall: { note: 'success covers it' }, cost: 'fixdirect' },
  { skill: 'qa-test-plan', role: 'plans', success: 'plan.approved', precision: 'plan.coverage.precision', recall: 'plan.coverage.recall', cost: 'plan' },
  { skill: 'qa-test-run', role: 'execution', success: { note: '—' }, precision: 'run.detection.precision', recall: 'run.detection.recall-observed', cost: 'run' },
  { skill: 'qa-wdio-author', role: 'automation PRs', success: 'author.merged', precision: 'author.first-ci-green', recall: 'author.contract-coverage', cost: 'author' },
  { skill: 'Verify (RTT)', role: 'ai-verify-*', success: 'verify.decided', precision: 'verify.precision', recall: 'verify.coverage' },
]);

const cell = (spec, byId) => (typeof spec === 'string' ? resultCell(byId.get(spec)) : `<span class="note">${esc(spec.note)}</span>`);

const skillHeader = (row, cost) => `<th scope="row">${esc(row.skill)}<br><span class="note">${esc(row.role)}</span>${
  cost ? `<br><button type="button" class="row-action" data-by-model="${esc(row.cost)}">By model</button>${renderCostInline(cost)}` : ''}</th>`;

export const renderScorecard = (results) => {
  const byId = new Map(results.map((r) => [r.metricId, r]));
  const body = ROWS.map((row) => {
    const cost = row.cost ? costRow(byId, row.cost) : null;
    return `<tr>
      ${skillHeader(row, cost)}
      <td class="cell-wide">${cell(row.success, byId)}</td>
      <td class="cell-wide">${cell(row.precision, byId)}</td>
      <td class="cell-wide">${cell(row.recall, byId)}</td>
      ${renderCostCells(cost)}
    </tr>`;
  }).join('');
  return `<div class="table-scroll"><table class="scorecard">
    <caption>Rates count settled items only. “Observed” recall counts only misses that surfaced later, so it is an upper bound; true recall needs Stage 3 golden sets. Cost columns count settled runs since session receipts began; hover a cost cell for spend, successes, runs and sessions.</caption>
    <thead><tr><th scope="col">Skill</th><th scope="col">Success</th><th scope="col">Precision</th><th scope="col">Recall</th>${COST_HEADERS}</tr></thead>
    <tbody>${body}</tbody></table></div>`;
};

export const GUARDRAILS = Object.freeze(['misclassified', 'fallback', 'review.unchecked-prod', 'fix.false-fix', 'fix.unauthorized', 'escape.rate', 'defect.count']);
