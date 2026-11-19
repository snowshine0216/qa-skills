// Evidence for one automation-review call (SPEC-scorecard-areview §5, T22). Pure: the areview bundle
// from GET /api/evidence-bundle → the #evidence-dialog content. Header (TC, job, run, card and the
// call facts), the card in the run's report.html (a new tab through the evidence-file route; the
// server opens it for this machine only), and the case's public form as escaped JSON. The case file
// itself is never a link: cases/ is not a served path, so the server sends only toPublic(case).
import { esc } from '../format.js';
import { evidenceFileUrl } from './evidenceViewer.js';

const facts = (h) => [
  h.date && esc(h.date), h.card && `card ${esc(h.card)}`, h.triage && `first call ${esc(h.triage)}`,
  h.hand && `hand ${esc(h.hand)}${h.handBy ? ` (${esc(h.handBy)})` : ''}`, h.decidedBy && `decided by ${esc(h.decidedBy)}`,
  h.rule && `rule ${esc(h.rule)}`, (h.unresolvedFields ?? []).length && `unresolved: ${esc(h.unresolvedFields.join(', '))}`,
].filter(Boolean).join(' · ');

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence · automation-review</p>
      <h2 id="evidence-title"><span class="mono">${esc(h.tc)}</span> ${esc(h.job ?? '')}</h2>
      <p class="note">run <span class="mono">${esc(h.runId)}</span> · ${facts(h)}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const reportSection = (report) => `<section class="evidence-section" aria-label="Report card"><h3>Report</h3>
    <p><a class="link-button" href="${esc(evidenceFileUrl(report.path))}#${esc(report.anchor)}" target="_blank" rel="noopener noreferrer">Open card ${esc(report.anchor)} in report.html</a></p>
    <p class="note">Opens on this machine only: the report shows the spec login. <span class="mono evidence-path">${esc(report.path)}</span></p>
  </section>`;

const caseBody = (c) => (c.problem
  ? `<p class="note evidence-error">Case not shown: ${esc(c.problem.reason)}${c.problem.detail ? ` (${esc(c.problem.detail)})` : ''}</p>`
  : `<pre class="evidence-text">${esc(JSON.stringify(c.value, null, 2))}</pre>`);

const caseSection = (c) => `<section class="evidence-section" aria-label="Case"><h3>Case (public form)</h3>
    <p class="note">Secret fields show as { redacted: true }; the case file itself is never served. <span class="mono evidence-path">${esc(c.ref)}</span></p>
    ${caseBody(c)}
  </section>`;

const NO_REF = '<p class="note">This row names no run case file, so there is no case or report card to open.</p>';

export const areviewPanel = (bundle) => `${header(bundle.header)}${bundle.report ? reportSection(bundle.report) : ''}${bundle.case ? caseSection(bundle.case) : NO_REF}`;
