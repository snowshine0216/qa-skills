// Function-tab lists (SPEC-by-function §2, §6): pipeline drill, AI-verified defects and the
// "no TC in the ticket" to-do (by feature: fnFeatures.js). Pure HTML from /api/* bodies.
import { esc } from '../format.js';
import { evidenceButton } from './evidencePanel.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { dataTable, newestUpdateFirst, tableView } from './dataTable.js';
import { DEFECT_FILTERS, JIRA_COLUMNS, defectStatus, jiraCells, withFeature } from './tableCells.js';

// ── Automation review: pipeline → job → TC ────────────────────────────────────
const DRILL = [['areview.coverage', 'Triaged'], ['areview.prod-precision', 'Prod precision'], ['areviewhand.conclusive', 'Hand conclusive'], ['areview.fallback', 'Fallback']];
const short = (r) => (r && (r.state === 'ok' || r.state === 'partial') && r.value !== null ? `${Math.round(r.value * 100)}% <small>${r.k}/${r.n}</small>` : '—');
const numbers = (level) => `<span class="num">${level.tcCount}</span>${DRILL.map(([id]) => `<span class="num">${short(level.metrics[id])}</span>`).join('')}`;

const fixText = (fix) => (fix ? `${fix.outcome ?? fix.step ?? 'fix'}${fix.pr ? ` · ${fix.pr}` : ''}` : '');
const tcRow = (t) => `<tr>
    <th scope="row" class="mono">${esc(t.tc)}</th><td class="mono">${esc(t.date)}</td><td>${esc(t.triage ?? '')}</td>
    <td>${esc(t.hand ?? '')}${t.handAt ? ` <span class="note">${esc(t.handAt)}</span>` : ''}</td>
    <td class="mono">${[...(t.jiraKeys ?? []).map(jiraLink), esc(fixText(t.fix))].filter(Boolean).join(' · ')}</td></tr>`;

const tcTable = (tcs) => `<div class="table-scroll"><table class="tc-table">
    <thead><tr><th scope="col">TC</th><th scope="col">Review day</th><th scope="col">First call</th><th scope="col">Hand verdict</th><th scope="col">Jira / fix</th></tr></thead>
    <tbody>${tcs.map(tcRow).join('')}</tbody></table></div>`;

const jobRow = (job) => `<details class="drill drill-job"><summary><span class="drill-name mono">${esc(job.key)}</span>${numbers(job)}</summary>${tcTable(job.tcs)}</details>`;
const pipelineRow = (p) => `<details class="drill drill-pipeline"><summary><span class="drill-name">${esc(p.key)}</span>${numbers(p)}</summary><div>${p.jobs.map(jobRow).join('')}</div></details>`;

export const pipelineSection = (body) => `
  <section class="section" aria-labelledby="h-by-pipeline">
    <div class="section-head"><h2 id="h-by-pipeline">By pipeline</h2>
      <p>${body.total} failed TCs in this span. Each pipeline opens into its Jenkins jobs, and each job into its TCs; the levels add up.</p></div>
    ${body.pipelines.length ? `<div class="drill-table">
      <div class="drill-head" aria-hidden="true"><span>Pipeline · job · TC</span><span class="num">Failed TCs</span>${DRILL.map(([, label]) => `<span class="num">${esc(label)}</span>`).join('')}</div>
      ${body.pipelines.map(pipelineRow).join('')}</div>` : '<p class="empty">No failed TCs in this span.</p>'}
  </section>`;

// ── Defect verify: AI-verified defects ─────────────────────────────────────────
const OUTCOMES = {
  held: ['Held 30 days', 'ok'], reopened: ['Reopened within 30 days', 'fail'], 'window-open': ['Holding · 30-day window open', 'pending'],
  'still-reproduces': ['Still reproduces', 'fail'], 'fell-back': ['Fell back to a person', 'block'],
};
const RESULTS = { pass: ['AI verify pass', 'ok'], fail: ['AI verify failed', 'fail'], block: ['AI verify blocked', 'block'] };
const wordsOf = (table, id) => (table[id] ?? [id])[0];
const featureCell = (d) => `<td class="mono">${esc(d.featureKeys.join(', ') || '—')}</td>`;

const verifiedRow = (d) => {
  const [text, tone] = OUTCOMES[d.outcome] ?? [d.outcome, 'pending'];
  const [result, resultTone] = RESULTS[d.result] ?? [d.result, 'pending'];
  return `<tr><th scope="row">${jiraLink(d.key)} ${evidenceButton(`verify:${d.key}`, d.key)}</th>${jiraCells(d)}<td class="mono">${esc(d.resolved ?? '—')}</td><td class="mono">${esc(d.verified ?? '—')}</td><td class="mono">${esc(d.updated ?? '—')}</td>
    <td>${chip(result, resultTone)}</td><td>${chip(text, tone)}</td>${featureCell(d)}</tr>`;
};

const VERIFIED_COLUMNS = [
  { key: 'key', label: 'Defect' }, ...JIRA_COLUMNS, { key: 'resolved', label: 'Resolved' }, { key: 'verified', label: 'AI verified' }, { key: 'updated', label: 'Updated' },
  { key: 'result', label: 'AI result', sort: (d) => wordsOf(RESULTS, d.result) }, { key: 'outcome', label: 'Outcome', sort: (d) => wordsOf(OUTCOMES, d.outcome) },
  { key: 'feature', label: 'Feature' },
];

export const verifiedSection = (body, tables) => `
  <section class="section" aria-labelledby="h-defect-verified">
    <div class="section-head"><h2 id="h-defect-verified">AI-verified defects <span class="muted">(${body.defects.length})</span></h2>
      <p>Every defect the AI verified in this span. A pass counts toward precision once it is 30 days old; a block is a fallback.</p></div>
    ${dataTable({ id: 'verified', labelledBy: 'h-defect-verified', tableClass: 'verified-table', columns: VERIFIED_COLUMNS, filterColumns: DEFECT_FILTERS, rows: body.defects.map(withFeature('featureKeys')), view: tableView(tables, 'verified'), rowHtml: verifiedRow, empty: 'No AI-verified defect in this span.', defaultSort: newestUpdateFirst })}
  </section>`;

// ── Automation review → Defect filing: tickets that name no pipeline TC ──────
const tcLinkText = (d) => (d.tcNotFound.length ? `TC not found: ${d.tcNotFound.join(', ')}` : 'No TC named');
const untaggedRow = (d) => `<tr><th scope="row">${jiraLink(d.key)}</th>${jiraCells(d, defectStatus(d))}<td class="mono">${esc(d.created)}</td><td class="mono">${esc(d.updated ?? '—')}</td>
    <td>${chip(tcLinkText(d), d.tcNotFound.length ? 'pending' : 'block')}</td>${featureCell(d)}</tr>`;

const UNTAGGED_COLUMNS = [
  { key: 'key', label: 'Defect' }, ...JIRA_COLUMNS, { key: 'created', label: 'Created' }, { key: 'updated', label: 'Updated' }, { key: 'tcLink', label: 'TC link', sort: tcLinkText },
  { key: 'feature', label: 'Feature' },
];

export const untaggedList = (body, tables) => `
  <div class="untagged">
    <h3 id="h-untagged">AI defects with no TC in the ticket <span class="muted">(${body.defects.length})</span></h3>
    <p class="note">Write the TC id (e.g. <span class="mono">BCIN-9416_12</span> or <span class="mono">TC85100_3</span>) in the ticket's summary or description; the next collect links it. Only TC ids are read from the ticket, never its text.</p>
    ${dataTable({ id: 'untagged', labelledBy: 'h-untagged', tableClass: 'untagged-table', columns: UNTAGGED_COLUMNS, filterColumns: DEFECT_FILTERS, rows: body.defects.map(withFeature('featureKeys')), view: tableView(tables, 'untagged'), rowHtml: untaggedRow, empty: 'Every AI defect in this span is linked.', defaultSort: newestUpdateFirst })}
  </div>`;
