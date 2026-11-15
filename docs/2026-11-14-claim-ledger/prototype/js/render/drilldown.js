// TC drill-down rows and the data-coverage table. Row derivation and filtering are pure.
import { esc } from '../format.js';
import { FIX_STEPS } from '../data/catalog.js';
import { chip } from './primitives.js';

const PAGE = 30;
const TONE_TEXT = { ok: 'good', fail: 'problem', block: 'blocked', pending: 'pending' };

const defectOutcome = (d) =>
  ({
    confirmed: ['ok', `${d.key} confirmed real`],
    wontFix: ['ok', `${d.key} Won’t Fix (real)`],
    rejected: ['fail', `${d.key} rejected`],
    pending: ['pending', `${d.key} filed · pending`],
  })[d.outcome];

const fixOutcome = (f) => {
  if (f.bounced) return ['fail', 'Fix Bot bounced: product, not script'];
  if (f.after === 'green') return ['ok', `${f.pr} merged · stays green`];
  if (f.after === 'refailed') return ['fail', `${f.pr} merged · re-failed (false fix)`];
  if (f.after === 'pending') return ['pending', `${f.pr} merged · inside 14-day window`];
  return ['block', `Fix stopped before “${FIX_STEPS[f.step + 1]}”`];
};

export const outcomeOf = (t) => {
  if (t.defect) return defectOutcome(t.defect);
  if (t.fix) return fixOutcome(t.fix);
  if (t.fallbackReason) return ['block', t.fallbackReason];
  return ['pending', 'No follow-up recorded'];
};

export const drillRows = (tcs, { tone, query }) => {
  const q = query.trim().toLowerCase();
  return tcs
    .map((t) => ({ ...t, outcome: outcomeOf(t) }))
    .filter((t) => tone === 'all' || t.outcome[0] === tone)
    .filter((t) => !q || `${t.id} ${t.job} ${t.project} ${t.outcome[1]}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
};

const row = (t) => `<tr>
  <td class="mono">${esc(t.date)}</td>
  <th scope="row" class="mono">${esc(t.id)}</th>
  <td>${esc(t.project)}</td>
  <td>${esc(t.job)}</td>
  <td>${esc(t.triage)}</td>
  <td>${esc(t.hand ?? '—')}</td>
  <td>${chip(TONE_TEXT[t.outcome[0]], t.outcome[0])} ${esc(t.outcome[1])}</td>
</tr>`;

export const renderDrilldown = (rows) =>
  rows.length
    ? `<div class="table-scroll"><table>
        <caption>Showing ${Math.min(PAGE, rows.length)} of ${rows.length} TCs · newest first. The real build links each row to Jenkins, evidence, Jira and the PR.</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">TC</th><th scope="col">Project</th><th scope="col">Job</th><th scope="col">Triage</th><th scope="col">Hand verdict</th><th scope="col">Outcome</th></tr></thead>
        <tbody>${rows.slice(0, PAGE).map(row).join('')}</tbody></table></div>`
    : '<p class="empty" role="status">No TCs match these filters.</p>';

export const renderCoverage = (coverage) => `<div class="table-scroll"><table>
    <thead><tr><th scope="col">Source</th><th scope="col">Found</th><th scope="col">Note</th></tr></thead>
    <tbody>${coverage.map((c) => `<tr><th scope="row">${esc(c.source)}</th><td>${esc(c.found)}</td><td>${esc(c.note)}</td></tr>`).join('')}</tbody>
  </table></div>`;
