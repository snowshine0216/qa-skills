// Per-skill scorecard (METRICS-CATALOG §2): Success / Precision / Recall per skill and Grok bot.
import { esc } from '../format.js';
import { resultCell } from './result.js';

const ROWS = Object.freeze([
  { skill: 'Grok Review Bot', role: 'triage', success: 'review.coverage', precision: 'review.prod-precision', recall: 'review.prod-recall-observed' },
  { skill: 'Grok Test Bot', role: 'hand repro', success: 'hand.conclusive', precision: 'hand.product-precision', recall: 'hand.product-recall-observed' },
  { skill: 'Defect filing', role: 'any workflow · recall = discovered on your features', success: { note: 'filing is the claim' }, precision: 'defect.precision', recall: 'defect.discovery-coverage' },
  { skill: 'Grok Fix Bot', role: 'script fixes', success: 'fix.success', precision: 'fix.precision', recall: { note: 'success covers it' } },
  { skill: 'qa-wdio-fix-jobs', role: 'direct calls', success: 'fixdirect.success', precision: 'fixdirect.precision', recall: { note: 'success covers it' } },
  { skill: 'qa-test-plan', role: 'plans', success: 'plan.approved', precision: 'plan.coverage.precision', recall: 'plan.coverage.recall' },
  { skill: 'qa-test-run', role: 'execution', success: { note: '—' }, precision: 'run.detection.precision', recall: 'run.detection.recall-observed' },
  { skill: 'qa-wdio-author', role: 'automation PRs', success: 'author.merged', precision: 'author.first-ci-green', recall: 'author.contract-coverage' },
  { skill: 'Verify (RTT)', role: 'ai-verify-*', success: 'verify.decided', precision: 'verify.precision', recall: 'verify.coverage' },
]);

const cell = (spec, byId) => (typeof spec === 'string' ? resultCell(byId.get(spec)) : `<span class="note">${esc(spec.note)}</span>`);

export const renderScorecard = (results) => {
  const byId = new Map(results.map((r) => [r.metricId, r]));
  const body = ROWS.map((row) => `<tr>
      <th scope="row">${esc(row.skill)}<br><span class="note">${esc(row.role)}</span></th>
      <td class="cell-wide">${cell(row.success, byId)}</td>
      <td class="cell-wide">${cell(row.precision, byId)}</td>
      <td class="cell-wide">${cell(row.recall, byId)}</td>
    </tr>`).join('');
  return `<div class="table-scroll"><table class="scorecard">
    <caption>Rates count settled items only. “Observed” recall counts only misses that surfaced later, so it is an upper bound; true recall needs Stage 3 golden sets.</caption>
    <thead><tr><th scope="col">Skill</th><th scope="col">Success</th><th scope="col">Precision</th><th scope="col">Recall</th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
};

export const GUARDRAILS = Object.freeze(['misclassified', 'fallback', 'review.unchecked-prod', 'fix.false-fix', 'fix.unauthorized', 'escape.rate', 'defect.count']);
