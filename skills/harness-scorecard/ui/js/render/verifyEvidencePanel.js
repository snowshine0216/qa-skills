// Evidence for one Defect verify (SPEC-unit-details §2.7). Pure: the verify bundle from
// GET /api/evidence-bundle → the #evidence-dialog content. Header (Jira state, label, why), then
// each strategy-test run folder: its results headline, results file, screenshots and the session
// with its reported cost. Every string is escaped; files open in the viewer.
import { esc } from '../format.js';
import { fileItem, list, nameOf, sessionList } from './evidenceItems.js';
import { jiraLink } from './jira.js';

const LABEL_DATE = Object.freeze({ resolutiondate: ' (resolution date stand-in)' });

const facts = (h) => [
  h.status && esc(h.status), h.resolution && esc(h.resolution), h.resolved && `resolved ${esc(h.resolved)}`,
  h.labelName && `${esc(h.labelName)}${h.labelDay ? ` on ${esc(h.labelDay)}${LABEL_DATE[h.labelDateBasis] ?? ''}` : ''}`,
  h.reopened && 'reopened after the label', h.eligible && 'eligible (you QA-own it)',
  (h.features ?? []).length && `feature ${esc(h.features.join(', '))}`,
].filter(Boolean).join(' · ');

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence · Defect verify</p>
      <h2 id="evidence-title">${jiraLink(h.key)} ${esc(h.title ?? '')}</h2>
      <p class="note">${facts(h)}</p>
      ${h.why ? `<p class="evidence-why">${esc(h.why)}</p>` : ''}</div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const runBlock = (r) => `<details class="evidence-run" open>
    <summary><span class="mono">${esc(r.run)}</span> ${r.headline ? `<span class="note">${esc(r.headline)}</span>` : '<span class="note">no results.md</span>'}</summary>
    ${list([fileItem(r.results, 'Results (results.md)'), ...(r.shots ?? []).map((s) => fileItem(s, `Screenshot ${nameOf(s)}`))])}
    <h4>Session</h4>
    ${sessionList(r.sessions, null)}
  </details>`;

const runsSection = (b) => `<section class="evidence-section" aria-label="Verify runs"><h3>strategy-test runs</h3>
    ${(b.runs ?? []).length ? b.runs.map(runBlock).join('')
    : `<p class="note">No strategy-test run folder under output/defect-verify/${esc(b.header.key)}/: the verify left no stamped run, so it has no files or session here.</p>`}
  </section>`;

export const verifyPanel = (bundle) => `${header(bundle.header)}${runsSection(bundle)}`;
