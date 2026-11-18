// Evidence for one authored PR (SPEC-unit-details §2.7). Pure: the author bundle from
// GET /api/evidence-bundle → the #evidence-dialog content. Header (PR link, feature, merge and first
// CI, why), the run (status, stages, HANDOFF.md, reports, halt notes, sessions) and the contract TCs
// with their spec files. Every string is escaped; files open in the viewer.
import { esc } from '../format.js';
import { fileItem, list, nameOf, sessionList } from './evidenceItems.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';

const MERGE = Object.freeze({ true: ['merged', 'ok'], false: ['closed without merging', 'fail'], null: ['open', 'pending'] });
const CI = Object.freeze({ true: 'first CI green', false: 'first CI red', null: 'first CI not finished' });
const state = (v) => (v === true || v === false ? String(v) : 'null');

const prLink = (h) => (h.url
  ? `<a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer" class="mono">${esc(h.pr)}</a>`
  : `<span class="mono">${esc(h.pr ?? '—')}</span>`);

const facts = (h) => {
  const [label, tone] = MERGE[state(h.merged)];
  return [chip(h.merged && h.mergedAt ? `${label} ${h.mergedAt}` : label, tone), esc(CI[state(h.firstCiGreen)]), h.key && `feature ${jiraLink(h.key)}`]
    .filter(Boolean).join(' · ');
};

const header = (h) => `<header class="dialog-head">
    <div><p class="eyebrow">Evidence · authored PR</p>
      <h2 id="evidence-title">${prLink(h)} ${esc(h.title ?? '')}</h2>
      <p class="note">${facts(h)}</p>
      ${h.why ? `<p class="evidence-why">${esc(h.why)}</p>` : ''}</div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const stagesLine = (stages) => (stages.length ? `<p class="note">${stages.map(([name, s]) => `${esc(name)} ${esc(s)}`).join(' · ')}</p>` : '');

const runSection = (r) => `<section class="evidence-section" aria-label="Author run"><h3>qa-wdio-author run</h3>
    ${r ? `<p><span class="mono">${esc(r.runId)}</span> <span class="note">${[r.status && `run ${r.status}`, r.authorStage && `author ${r.authorStage}`, r.prStage && `PR stage ${r.prStage}`].filter(Boolean).map(esc).join(' · ')}</span></p>
    ${stagesLine(r.stages ?? [])}
    ${r.ref ? list([
      fileItem(r.handoff, 'Handoff (HANDOFF.md)'),
      ...(r.reports ?? []).map((f) => fileItem(f, `Report ${nameOf(f)}`)),
      ...(r.halts ?? []).map((f) => fileItem(f, `Halt note ${nameOf(f)}`)),
    ]) : '<p class="note">The run folder is not on this machine.</p>'}
    <h4>Sessions</h4>
    ${r.sessions?.length ? sessionList(r.sessions, null) : '<p class="note">No session in the cost ledger paid for this run.</p>'}`
    : '<p class="note">No qa-wdio-author run recorded this PR: it was found as the first PR naming the feature.</p>'}
  </section>`;

const tcItem = (c) => `<li><b class="mono">${esc(c.tc)}</b> ${esc(c.purpose ?? '')}
    ${chip(c.covered ? 'authored' : 'not authored', c.covered ? 'ok' : 'fail')}
    <span class="note">${c.specPath ? `<span class="mono">${esc(c.specPath)}</span> ${c.covered ? `changed by ${esc(c.coveredBy)}` : 'not changed by a merged PR of the feature'}` : 'no spec file in the contract'}</span></li>`;

const contractSection = (contract) => `<section class="evidence-section" aria-label="Contract"><h3>Automation contract</h3>
    ${contract.length ? list(contract.map(tcItem)) : '<p class="note">No approved automation contract for this row.</p>'}
  </section>`;

// bundle: { id, kind: 'author', header, run, contract }.
export const authorPanel = (bundle) => `${header(bundle.header)}
  ${runSection(bundle.run)}
  ${contractSection(bundle.contract ?? [])}`;
