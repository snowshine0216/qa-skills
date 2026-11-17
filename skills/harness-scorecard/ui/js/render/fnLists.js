// Function-tab lists (SPEC-by-function §2, §6): pipeline drill, AI-verified defects, the
// "no TC in the ticket" to-do, and the by-feature table. Pure HTML from /api/* bodies.
import { esc } from '../format.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';
import { resultCell } from './result.js';

// ── Automation review: pipeline → job → TC ────────────────────────────────────
const DRILL = [['review.coverage', 'Triaged'], ['review.prod-precision', 'Prod precision'], ['hand.conclusive', 'Hand conclusive'], ['fallback', 'Fallback']];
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

// ── RTT verify: AI-verified defects ───────────────────────────────────────────
const OUTCOMES = {
  held: ['Held 30 days', 'ok'], reopened: ['Reopened within 30 days', 'fail'], 'window-open': ['Holding · 30-day window open', 'pending'],
  'still-reproduces': ['Still reproduces', 'fail'], 'fell-back': ['Fell back to a person', 'block'],
};
const RESULTS = { pass: ['AI verify pass', 'ok'], fail: ['AI verify failed', 'fail'], block: ['AI verify blocked', 'block'] };
const verifiedRow = (d) => {
  const [text, tone] = OUTCOMES[d.outcome] ?? [d.outcome, 'pending'];
  const [result, resultTone] = RESULTS[d.result] ?? [d.result, 'pending'];
  return `<tr><th scope="row">${jiraLink(d.key)}</th><td class="mono">${esc(d.resolved ?? '—')}</td><td class="mono">${esc(d.verified ?? '—')}</td>
    <td>${chip(result, resultTone)}</td><td>${chip(text, tone)}</td></tr>`;
};

export const verifiedSection = (body) => `
  <section class="section" aria-labelledby="h-rtt-verified">
    <div class="section-head"><h2 id="h-rtt-verified">AI-verified defects <span class="muted">(${body.defects.length})</span></h2>
      <p>Every defect the AI verified in this span. A pass counts toward precision once it is 30 days old; a block is a fallback.</p></div>
    ${body.defects.length ? `<div class="table-scroll"><table class="verified-table">
      <thead><tr><th scope="col">Defect</th><th scope="col">Resolved</th><th scope="col">AI verified</th><th scope="col">AI result</th><th scope="col">Outcome</th></tr></thead>
      <tbody>${body.defects.map(verifiedRow).join('')}</tbody></table></div>` : '<p class="empty">No AI-verified defect in this span.</p>'}
  </section>`;

// ── Automation review → Defect filing: tickets that name no pipeline TC ──────
const untaggedRow = (d) => `<tr><th scope="row">${jiraLink(d.key)}</th><td class="mono">${esc(d.created)}</td>
    <td>${esc(d.status ?? '')}${d.resolution ? ` <span class="note">· ${esc(d.resolution)}</span>` : ''}</td>
    <td>${d.tcNotFound.length ? chip(`TC not found: ${d.tcNotFound.join(', ')}`, 'pending') : chip('No TC named', 'block')}</td></tr>`;

export const untaggedList = (body) => `
  <div class="untagged">
    <h3 id="h-untagged">AI defects with no TC in the ticket <span class="muted">(${body.defects.length})</span></h3>
    <p class="note">Write the TC id (e.g. <span class="mono">BCIN-9416_12</span> or <span class="mono">TC85100_3</span>) in the ticket's summary or description; the next collect links it. Only TC ids are read from the ticket, never its text.</p>
    ${body.defects.length ? `<div class="table-scroll"><table class="untagged-table" aria-labelledby="h-untagged">
      <thead><tr><th scope="col">Defect</th><th scope="col">Created</th><th scope="col">Status</th><th scope="col">TC link</th></tr></thead>
      <tbody>${body.defects.map(untaggedRow).join('')}</tbody></table></div>` : '<p class="empty">Every AI defect in this span is linked.</p>'}
  </div>`;

// ── New feature test: by feature ─────────────────────────────────────────────
const FEATURE_COLS = [
  ['plan.coverage.recall', 'Plan recall'], ['run.detection.precision', 'Run precision'], ['author.merged', 'Author merged'],
  ['author.contract-coverage', 'Contract coverage'], ['escape.rate', 'Escapes'], ['cost.total:new-feature-test', 'Spend'], ['time.active-total:new-feature-test', 'Active time'],
];
const featureRow = (f) => `<tr class="${f.key.startsWith('(') ? 'no-key' : ''}">
    <th scope="row" class="mono">${esc(f.key)}${f.key.startsWith('(') ? '' : `<br><button type="button" class="link-button" data-filter-dim="feature" data-filter-value="${esc(f.key)}">Filter to this</button>`}</th>
    ${FEATURE_COLS.map(([id]) => `<td>${resultCell(f.metrics[id])}</td>`).join('')}
    <td>${f.models.length ? f.models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join(' ') : '<span class="note">—</span>'}</td></tr>`;

export const featureSection = (body) => `
  <section class="section" aria-labelledby="h-by-feature">
    <div class="section-head"><h2 id="h-by-feature">By feature</h2>
      <p>Feature = the Jira key (plan, run and author key; defect feature links). “Filter to this” applies it to every tab.</p></div>
    ${body.features.length ? `<div class="table-scroll"><table class="feature-table">
      <thead><tr><th scope="col">Feature</th>${FEATURE_COLS.map(([, label]) => `<th scope="col">${esc(label)}</th>`).join('')}<th scope="col">Models</th></tr></thead>
      <tbody>${body.features.map(featureRow).join('')}</tbody></table></div>` : '<p class="empty">No new-feature work in this span.</p>'}
  </section>`;
