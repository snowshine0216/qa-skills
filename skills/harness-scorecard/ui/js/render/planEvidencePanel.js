// Evidence for one plan case (SPEC-data-accuracy §4.9). Pure: the scenario bundle from
// GET /api/evidence-bundle → the #evidence-dialog content. Header (standing in both plan rates),
// coverage of the plan, the case's text in the frozen AI draft and the approved plan, the plan
// sessions and task-metric records, and every run of the feature (did it execute the case, its records). Every string is escaped; case
// text is escaped into a <pre>.
import { esc } from '../format.js';
import { fileItem, list, nameOf, receiptItem, recordList, sessionList, unreadLabel, unreadNote } from './evidenceItems.js';
import { chip } from './primitives.js';

const ids = (values) => `<span class="mono">${esc(values.join(', '))}</span>`;
const b = (n) => `<b>${esc(n)}</b>`;

// --- header --------------------------------------------------------------------------------
const OUTSIDE = Object.freeze({
  precision: 'not counted: not in the frozen AI draft',
  recall: 'not counted: not in an approved plan',
});
const standing = (label, field) => (s) => {
  const value = s[field];
  const body = value
    ? `${chip(value.hit ? 'hit' : value.hit === false ? 'miss' : 'pending', value.hit ? 'ok' : value.hit === false ? 'fail' : 'pending')} ${esc(value.reason?.text ?? '')}`
    : `<span class="note">${OUTSIDE[field]}</span>`;
  return `<li><b>${label}</b> ${body}</li>`;
};

const facts = (h) => [
  h.feature && `feature ${esc(h.feature)}`, h.planStatus && `plan ${esc(h.planStatus)}`,
  h.matchedBy && `matched by ${esc(h.matchedBy)}`, h.matchUnclear && 'match unclear',
].filter(Boolean).join(' · ');

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence · plan case</p>
      <h2 id="evidence-title"><span class="mono">${esc(h.key)}</span> ${esc(h.title ?? '')}</h2>
      <p class="note">${facts(h)}</p>
      <ul class="evidence-list evidence-standing">${standing('Plan recall', 'recall')(h)}${standing('Plan precision', 'precision')(h)}</ul></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

// --- coverage ------------------------------------------------------------------------------
const notCovered = (c) => (c.notCovered.length ? `<b>${c.notCovered.length}</b> were not: ${ids(c.notCovered)}` : 'all of them were');
const dropped = (c) => `${b(c.drafted)} drafted · ${b(c.dropped.length)} dropped from the approved plan${c.dropped.length ? `: ${ids(c.dropped)}` : ''}${c.pending ? ` · ${b(c.pending)} waiting for approval` : ''}`;
const executed = (c) => (c.runsRead
  ? `${b(c.executed)} of ${b(c.approved)} approved cases have a case audit in ${esc(c.runsRead)} read run${c.runsRead === 1 ? '' : 's'}${c.notExecuted.length ? `; not executed: ${ids(c.notExecuted)}` : ''}`
  : 'No run of this feature was read, so execution is unknown.');

export const coverageSection = (c) => `<section class="evidence-section" aria-label="Coverage"><h3>Coverage of the ${esc(c.feature ?? '')} plan</h3>
    ${list([
      `<li>${b(c.covered)} of ${b(c.approved)} approved cases were in the frozen AI draft; ${notCovered(c)}</li>`,
      `<li>${dropped(c)}</li>`,
      `<li>${executed(c)}</li>`,
    ])}
  </section>`;

// --- the case in the plan ------------------------------------------------------------------
const side = (title, found, absent) => `<div class="evidence-side"><h4>${title}</h4>${found
  ? `<pre class="evidence-text evidence-excerpt">${esc(found.excerpt)}</pre>${list([fileItem(found.file, nameOf(found.file))])}`
  : `<p class="note">${absent}</p>`}</div>`;

const provenance = (p) => [p?.kind, p?.frozenAt].filter(Boolean).join(', ');

const caseSection = (p) => `<section class="evidence-section" aria-label="The case in the plan"><h3>The case in the plan</h3>
    <div class="evidence-compare">
      ${side('Frozen AI draft', p.draftCase, 'Not in the frozen AI draft.')}
      ${side('Approved plan', p.approvedCase, 'Not in the approved plan.')}
    </div>
    ${list([
      p.frozen ? fileItem(p.frozen.path, `Frozen AI draft (${provenance(p.frozen.provenance) || 'frozen'})`) : '',
      fileItem(p.briefing, 'Briefing (the sources the plan was written from)'),
    ])}
    <h4>Plan sessions</h4>
    ${p.sessions?.length ? list(p.sessions.map(receiptItem)) : '<p class="note">No plan session was recorded for this plan: no receipt in the plan folder.</p>'}
    <h4>Task-metric records</h4>
    ${recordList(p.records)}
  </section>`;

// --- runs ----------------------------------------------------------------------------------
// The run's chip: executed with the case audit's own result, else why not.
const RESULT_TONE = Object.freeze({ pass: 'ok', fail: 'fail' });
const executedChip = (result) => (result && result !== 'other'
  ? chip(`executed: ${result}`, RESULT_TONE[result] ?? 'pending')
  : chip('executed, see the case audit', 'pending'));
const runChip = (r) => {
  if (r.unread) return chip(unreadLabel(r), 'pending');
  if (r.executed) return executedChip(r.audit?.result);
  return chip(r.audit ? 'case audit says not run' : 'not executed', 'fail');
};
const runSummary = (r) => `<summary><span class="mono">${esc(r.run)}</span> <span class="note">${[r.folder, r.date, r.state].filter(Boolean).map(esc).join(' · ')}</span> ${runChip(r)}</summary>`;
const issueItems = (i) => [`<li>Named in <b class="mono">${esc(i.issueId)}</b> ${esc(i.title ?? '')}</li>`, fileItem(i.file, `Issue file ${i.issueId}`)];

const runBlock = (r) => `<details class="evidence-run"${r.executed ? ' open' : ''}>
    ${runSummary(r)}
    ${r.unread ? unreadNote(r) : ''}
    ${list([
      fileItem(r.results, 'Run report (test-results.md)'),
      r.audit ? fileItem(r.audit.file, `Case audit ${nameOf(r.audit.file).replace(/\.md$/, '')}`) : '',
      ...(r.issues ?? []).flatMap(issueItems),
      ...(r.shots ?? []).map((s) => fileItem(s, `Screenshot ${nameOf(s)}`)),
    ])}
    <h4>Session</h4>
    ${sessionList(r.session?.receipts, r.session?.laneBrief)}
    <h4>Task-metric records</h4>
    ${recordList(r.records)}
  </details>`;

const runsSection = (feature, runs) => `<section class="evidence-section" aria-label="Runs"><h3>Runs of ${esc(feature ?? '')}</h3>
    ${runs.length ? runs.map(runBlock).join('') : list([])}
  </section>`;

// bundle: { id, kind: 'scenario', header, coverage, plan, runs }.
export const planCasePanel = (bundle) => `${header(bundle.header)}
  ${coverageSection(bundle.coverage)}
  ${caseSection(bundle.plan ?? {})}
  ${runsSection(bundle.header.feature, bundle.runs ?? [])}`;
