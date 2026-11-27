// Evidence for one plan (SPEC-unit-details §2.7, N1). Pure: the plan bundle from
// GET /api/evidence-bundle → the #evidence-dialog content. Header (feature, folder, status, case
// count), coverage of the plan, the plan's files, sessions and task-metric records, and each run of the feature. Every
// string is escaped; files open in the viewer.
import { esc } from '../format.js';
import { fileItem, list, nameOf, receiptItem, recordList, sessionList, unreadLabel } from './evidenceItems.js';
import { coverageSection } from './planEvidencePanel.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';

const facts = (h) => [
  h.folder && `folder ${esc(h.folder)}`, h.status && `plan ${esc(h.status)}${h.statusRaw && h.statusRaw !== h.status ? ` (${esc(h.statusRaw)})` : ''}`,
  typeof h.caseCount === 'number' && `${esc(h.caseCount)} cases`, h.date && `dated ${esc(h.date)}`,
  h.hasFrozenDraft === false && 'no frozen AI draft', h.freezeProvenance && `freeze: ${esc(h.freezeProvenance)}`,
].filter(Boolean).join(' · ');

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence · plan</p>
      <h2 id="evidence-title">${h.key ? jiraLink(h.key) : ''} ${esc(h.title ?? '')}</h2>
      <p class="note">${facts(h)}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const provenance = (p) => [p?.kind, p?.frozenAt].filter(Boolean).join(', ');
const caseFiles = (files) => (files.length ? `<li><details class="evidence-files"><summary>${files.length} case file${files.length === 1 ? '' : 's'}</summary>
    ${list(files.map((f) => fileItem(f, nameOf(f))))}</details></li>` : '');

const filesSection = (p, folder) => `<section class="evidence-section" aria-label="Plan files"><h3>Plan files</h3>
    ${p.folder ? list([
      fileItem(p.planFile, 'Approved plan (test-plan.md)'),
      p.frozen ? fileItem(p.frozen.path, `Frozen AI draft (${provenance(p.frozen.provenance) || 'frozen'})`) : '',
      fileItem(p.briefing, 'Briefing (the sources the plan was written from)'),
      caseFiles(p.caseFiles ?? []),
    ]) : `<p class="note">No plan folder under output/qa-test-plan/${esc(folder ?? '')}/ on this machine.</p>`}
    <h4>Plan sessions</h4>
    ${p.sessions?.length ? list(p.sessions.map(receiptItem)) : '<p class="note">No plan session was recorded for this plan: no receipt in the plan folder.</p>'}
    <h4>Task-metric records</h4>
    ${recordList(p.records)}
  </section>`;

const runChip = (r) => (r.unread ? chip(unreadLabel(r), 'pending') : chip(r.state ?? 'read', 'ok'));

const runBlock = (r) => `<details class="evidence-run">
    <summary><span class="mono">${esc(r.run)}</span> <span class="note">${[r.folder, r.date].filter(Boolean).map(esc).join(' · ')}</span> ${runChip(r)}</summary>
    ${list([fileItem(r.results, 'Run report (test-results.md)')])}
    <h4>Session</h4>
    ${sessionList(r.session?.receipts, r.session?.laneBrief)}
    <h4>Task-metric records</h4>
    ${recordList(r.records)}
  </details>`;

const runsSection = (feature, runs) => `<section class="evidence-section" aria-label="Runs"><h3>Runs of ${esc(feature ?? '')}</h3>
    ${runs.length ? runs.map(runBlock).join('') : `<p class="note">No run of ${esc(feature ?? 'this feature')} was found under output/qa-test-run/.</p>`}
  </section>`;

// bundle: { id, kind: 'plan', header, coverage, plan, runs }.
export const planPanel = (bundle) => `${header(bundle.header)}
  ${coverageSection(bundle.coverage)}
  ${filesSection(bundle.plan ?? {}, bundle.header.folder)}
  ${runsSection(bundle.header.key, bundle.runs ?? [])}`;
