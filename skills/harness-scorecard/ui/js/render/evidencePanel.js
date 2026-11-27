// Evidence panel (SPEC-data-accuracy §4.7). Pure: the GET /api/evidence-bundle body → the
// #evidence-dialog content. Header, plan, runs (one <details> each) and each run's session. Every
// section says "none" when it has nothing. Files are buttons (data-evidence-open) for the viewer;
// no transcript location is named (SPEC-records-only T39). Every string is escaped.
import { esc } from '../format.js';
import { fileItem, list, nameOf, openButton, sessionList, unreadLabel, unreadNote } from './evidenceItems.js';
import { jiraLink } from './jira.js';
import { planCasePanel } from './planEvidencePanel.js';
import { planPanel } from './planRowEvidencePanel.js';
import { authorPanel } from './authorEvidencePanel.js';
import { verifyPanel } from './verifyEvidencePanel.js';
import { areviewPanel } from './areviewEvidencePanel.js';
import { chip } from './primitives.js';

// The button that opens a row's evidence (defect rows: `defect:<KEY>`); the units panel reuses it.
export const evidenceButton = (rowId, name) =>
  `<button type="button" class="link-button evidence-open" data-evidence="${esc(rowId)}" aria-label="Evidence for ${esc(name)}">Evidence</button>`;

// --- header --------------------------------------------------------------------------------
const titleOf = (h) => [h.key ? jiraLink(h.key) : '', h.findingId ? `<span class="mono">${esc(h.findingId)}</span>` : '', esc(h.title ?? '')]
  .filter(Boolean).join(' ');

const facts = (h) => [
  h.feature && `feature ${esc(h.feature)}`, h.run && `run ${esc(h.run)}`, h.issueKind && esc(h.issueKind),
  h.status && esc(h.status), h.resolution && esc(h.resolution), h.escapeState && `escape ${esc(h.escapeState)}`,
  h.missedAt && `missed at ${esc(h.missedAt)}`,
].filter(Boolean).join(' · ');

const answer = (a) => `${esc(a.field)} → <b>${esc(a.to)}</b>${a.reason ? ` (“${esc(a.reason)}”)` : ''}`;
const answers = (list) => (list?.length ? `<p class="note">Your answers: ${list.map(answer).join('; ')}</p>` : '');

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence</p><h2 id="evidence-title">${titleOf(h)}</h2>
      <p class="note">${facts(h)}${h.counted === false ? ` ${chip('Won’t Fix, not counted', 'pending')}` : ''}</p>
      ${answers(h.answers)}</div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const reportedIssue = (runs) => runs.flatMap((r) => r.linked ?? []).find((l) => l.issueId || l.findingId);

// Shown only when the bundle says the queue's re-step card is live (header.restep, built on the
// server); worded with the defect's actual missed-at and the issues that reported it.
const reportedAs = (issues) => issues.map((i) => `${esc(i.issueId)}${i.run ? ` (${esc(i.run)})` : ''}`).join(', ');

const callout = (h) => {
  if (!h.restep?.live) return '';
  return `<p class="evidence-callout">The run reported this as ${reportedAs(h.restep.issues ?? [])}, but your answer says missed at ${esc(h.missedAt)}. A card in Needs your input asks whether to change missed-at to <b>filing</b>.</p>`;
};

// --- plan ----------------------------------------------------------------------------------
const provenance = (p) => [p?.kind, p?.frozenAt].filter(Boolean).join(', ');
const caseItem = (c) => `<li>Case that should cover it (${esc(c.source ?? 'linked issue')}): <b class="mono">${esc(c.tc)}</b> ${esc(c.title ?? '')}</li>`;
const closestPlanItem = (c) => `<li><b class="mono">${esc(c.tc)}</b> ${esc(c.title ?? '')} <span class="note">${esc(c.label)} · score ${esc(c.score)}</span>${c.file ? ` ${openButton(c.file, nameOf(c.file))}` : ''}</li>`;

const currentPlan = (current) => (current ? `<li>${esc(current.label)}: <details class="evidence-files"><summary>${current.files.length} case files</summary>
    ${list(current.files.map((f) => fileItem(f, nameOf(f))))}</details></li>` : '');

const planSection = (p) => `<section class="evidence-section" aria-label="Plan"><h3>Plan</h3>
    ${list([
      p.frozen ? fileItem(p.frozen.path, `Frozen draft (${provenance(p.frozen.provenance) || 'frozen'})`) : '',
      currentPlan(p.current),
      ...(p.cases ?? []).map(caseItem),
      ...(p.closest ?? []).map(closestPlanItem),
    ])}
    ${p.receipts?.length ? `<h4>Plan session</h4>${sessionList(p.receipts, null)}` : ''}
  </section>`;

// --- runs ----------------------------------------------------------------------------------
const caseAudit = (c) => (c.audit ? fileItem(c.audit, `Case audit ${c.tc}`) : `<li class="note">Case ${esc(c.tc)}: no audit file</li>`);

const linkedItems = (l) => [
  `<li>Reported as <b class="mono">${esc(l.issueId ?? l.findingId)}</b> ${esc(l.title ?? '')}</li>`,
  fileItem(l.file, `Issue file ${l.issueId ?? l.findingId}`),
  fileItem(l.audit, `Issue audit ${l.issueId ?? l.findingId}`),
  ...(l.cases ?? []).map(caseAudit),
];

const closestRunItem = (c) => (c.audit ? `<li>${openButton(c.audit, `Case audit ${c.tc}`)} ${esc(c.title ?? '')} <span class="note">${esc(c.label)}</span></li>` : '');
const excludedItem = (x) => `<li><b class="mono">${esc(x.id)}</b> ${esc(x.title ?? '')} <span class="note">${esc(x.label)}</span>${x.file ? ` ${openButton(x.file, 'open')}` : ''}</li>`;
const shotItem = (s) => fileItem(s, `Screenshot ${nameOf(s)}`);

const summaryChip = (r) => {
  if (r.unread) return chip(unreadLabel(r), 'pending');
  const issue = reportedIssue([r]);
  return issue ? chip(`reported as ${issue.issueId ?? issue.findingId}`, 'ok') : chip('not reported', 'fail');
};

const runSummary = (r) => `<summary><span class="mono">${esc(r.run)}</span> <span class="note">${[r.folder, r.date, r.state].filter(Boolean).map(esc).join(' · ')}</span> ${summaryChip(r)}</summary>`;

const runItems = (r) => [
  fileItem(r.results, 'Run report (test-results.md)'),
  ...(r.linked ?? []).flatMap(linkedItems),
  ...(r.closestCases ?? []).map(closestRunItem),
  ...(r.excluded ?? []).map(excludedItem),
  ...(r.shots ?? []).map(shotItem),
];

const runBlock = (r) => `<details class="evidence-run"${reportedIssue([r]) ? ' open' : ''}>
    ${runSummary(r)}
    ${r.unread ? unreadNote(r) : ''}
    ${list(runItems(r))}
    <h4>Session</h4>
    ${sessionList(r.session?.receipts, r.session?.laneBrief)}
  </details>`;

const runsSection = (b) => `<section class="evidence-section" aria-label="Runs"><h3>Runs${b.header.feature ? ` of ${esc(b.header.feature)}` : ''}</h3>
    ${(b.runs ?? []).length ? b.runs.map(runBlock).join('') : list([])}
  </section>`;

// bundle: the /api/evidence-bundle body { id, kind, header, plan, runs }; a plan case (kind
// 'scenario', §4.9), a plan (kind 'plan'), an authored PR (kind 'author') and a verify (kind 'verify',
// SPEC-unit-details §2.7) and an automation-review call (kind 'areview', T22) have their own panels.
const OWN_PANELS = Object.freeze({ scenario: planCasePanel, plan: planPanel, verify: verifyPanel, author: authorPanel, areview: areviewPanel });
export const evidencePanel = (bundle) => (Object.hasOwn(OWN_PANELS, bundle.kind) ? OWN_PANELS[bundle.kind](bundle) : `${header(bundle.header)}
  ${callout(bundle.header)}
  ${planSection(bundle.plan ?? {})}
  ${runsSection(bundle)}`);
