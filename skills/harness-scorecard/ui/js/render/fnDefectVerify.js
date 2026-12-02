// Defect verify → Cost by defect → run → stage (SPEC-verify-metrics verify-view UI). Pure HTML from the
// /api/functions defectVerify block (defectVerify.mjs): one row per defect, in the API order, then the Batch overhead
// row last (its own row, never spread over the defects). Ticking a row's checkbox expands it into its runs and
// stages (fnDefectVerifyRuns.js); defectVerify.css shows the ticked rows and the chosen measure, no script. Then the
// across-defects stage table and the nextAction mix (fnDefectVerifySummary.js). Unknown reads "not recorded", never 0.
// The verdict and settle chips, the mix strip above the table and the legend under it: fnDefectVerifyVerdicts.js
// (SPEC defect-verify-verdicts V1.1-V1.3). Build inclusion is the latest run's inclusion nextAction. Last verified and
// the clipped Next step cell: fnDefectVerifyCells.js; the verdict / date filter bar: fnDefectVerifyFilter.js.
import { esc, usd } from '../format.js';
import { NOT_RECORDED, figure, isNum, legend } from './formalSvg.js';
import { batchDetail, defectDetail, mins } from './fnDefectVerifyRuns.js';
import { MEASURES, PHASES, headCells, secs } from './fnDefectVerifyStages.js';
import { acrossDefects } from './fnDefectVerifySummary.js';
import { settleChip, verdictChip, verdictLegend, verdictMixStrip } from './fnDefectVerifyVerdicts.js';
import { EMPTY_FILTERED, filterBar } from './fnDefectVerifyFilter.js';
import { clipCell, lastVerified } from './fnDefectVerifyCells.js';
import { jiraLink } from './jira.js';

const HEADERS = ['Defect', 'Latest verdict', 'Last verified', 'Jira settle', 'Runs', 'USD', 'AI time', 'Owner minutes', 'Build inclusion', 'Next step'];
const NUMERIC = new Set(['Runs', 'USD', 'AI time', 'Owner minutes']);
const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);
const text = (v) => (v === null || v === undefined ? `<span class="note">${NOT_RECORDED}</span>` : esc(v));
const DASH = '<span class="note">—</span>';

const nextStep = (step) => (step ? clipCell(step) : '<td><span class="note">none</span></td>');

// The key is a Jira link beside the expand checkbox (not inside its label, so a click opens Jira, not the row).
const pickCell = (id, label, name, link = esc(name)) => `<th scope="row" class="mono"><span class="fr-key dv-key"><input type="checkbox" class="fr-pick dv-pick" id="dv-pick-${id}" aria-controls="dv-detail-${id}" aria-label="${esc(label)}"> ${link}</span></th>`;
// The detail sits in a sticky wrapper (defectVerify.css) so it stays inside the scroll viewport on a narrow screen.
const detailRow = (id, html) => `<tr class="dv-detail" id="dv-detail-${id}"><td colspan="${HEADERS.length}"><div class="dv-detail-inner">${html}</div></td></tr>`;

const defectBody = (d, i) => `<tbody class="dv-defect" data-defect="${esc(d.key ?? '')}" data-verdict="${esc(d.verdictBucket ?? 'other')}" data-date="${esc(d.latestDate ?? '')}">
    <tr class="dv-row">${pickCell(i, `Show the runs and stages of ${d.key ?? 'no key'}`, d.key ?? 'No key', d.key ? jiraLink(d.key) : undefined)}<td>${verdictChip(d.latestVerdict)}</td>${lastVerified(d)}<td>${settleChip(d.jiraSettle)}</td>
      <td class="num">${esc(d.totals.runs)}</td><td class="num">${shown(d.totals.usd, usd)}</td><td class="num">${shown(d.totals.aiSeconds, secs)}</td>
      <td class="num">${shown(d.totals.ownerMinutes, mins)}</td><td class="mono">${text(d.nextAction)}</td>${nextStep(d.nextStep)}</tr>
    ${detailRow(i, defectDetail(d))}</tbody>`;

const ownerSum = (runs) => (runs.every((r) => isNum(r.ownerMinutes)) ? runs.reduce((a, r) => a + r.ownerMinutes, 0) : null);

const batchBody = (batch) => (batch?.runs?.length ? `<tbody class="dv-defect dv-batch" data-defect="">
    <tr class="dv-row">${pickCell('batch', 'Show the batch overhead records', 'Batch overhead')}<td>${DASH}</td><td>${DASH}</td><td>${DASH}</td>
      <td class="num">${batch.runs.length}</td><td class="num">${shown(batch.usd, usd)}</td><td class="num">${shown(batch.aiSeconds, secs)}</td>
      <td class="num">${shown(ownerSum(batch.runs), mins)}</td><td>${DASH}</td><td>${DASH}</td></tr>
    ${detailRow('batch', batchDetail(batch))}</tbody>` : '');

const defectTable = (block) => `<div class="table-scroll"><table class="data-table fr-table dv-table" aria-labelledby="h-defect-drilldown">
    <thead><tr>${headCells(HEADERS, NUMERIC)}</tr></thead>
    ${block.defects.map(defectBody).join('')}${batchBody(block.batchOverhead)}</table></div>${EMPTY_FILTERED}`;

const toggle = () => `<fieldset class="fv-toggle dv-toggle"><legend>Measure</legend>
    ${MEASURES.map((m, i) => `<label><input type="radio" name="dv-measure" value="${m.key}"${i ? '' : ' checked'}> ${esc(m.label)}</label>`).join('')}
  </fieldset>`;

const LEGEND = [
  ...PHASES.map((p, i) => ({ cls: `dv-phase-${i + 1}`, label: p })), { cls: 'fr-muted', label: '(between steps)' },
  { cls: 'fr-swatch-unavailable', label: 'cost unavailable' }, { cls: 'dv-swatch-failed', label: 'failed or skipped stage (outlined)' },
];

const sectionHead = (desc, tag = 'h2') => `<div class="section-head"><${tag} id="h-defect-drilldown">Cost by defect → run → stage</${tag}>${desc ? `<p>${esc(desc)}</p>` : ''}</div>`;
const DESC = 'defect-verify runs from their task-metric records, grouped by the Jira key; batch session overhead is its own row. Pick verdicts or a date range to filter; tick a defect to see its runs and stages.';

const EMPTY = '<p class="empty">No defect-verify run recorded in this span.</p>';
const visual = (block) => `${verdictMixStrip(block.verdictMix)}${filterBar()}
    ${figure('dv-visual', 'Cost by defect, then by run and stage', `${toggle()}${legend(LEGEND, 'Stage bar colours')}${defectTable(block)}${verdictLegend()}`, '', 'Bars of one measure share a scale within a defect. Wall time includes owner waits.')}
    ${acrossDefects(block)}`;

// block: /api/functions defect-verify defectVerify.
export const defectVerifySection = (block) => {
  if (!block?.defects?.length) return `<section class="section" aria-labelledby="h-defect-drilldown">${sectionHead('')}${EMPTY}</section>`;
  return `<section class="section dv-section" aria-labelledby="h-defect-drilldown">${sectionHead(DESC)}
    ${visual(block)}</section>`;
};

// The same table without its own section, for "Tickets behind this" in the cost block (SPEC defect-verify-auto-mode C4).
export const defectVerifyBody = (block) => (block?.defects?.length
  ? `<div class="dv-section">${sectionHead(DESC, 'h3')}${visual(block)}</div>` : EMPTY);
