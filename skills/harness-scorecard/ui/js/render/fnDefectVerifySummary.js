// Defect verify drilldown, across defects (SPEC-verify-metrics verify-view): the per-stage table (mean cost, mean
// AI and wall time, failed and skipped rate over the runs that have the phase, n) and the inclusion nextAction mix
// as a small inline list. Pure HTML. Unknown reads "not recorded", never 0.
import { esc, pct, usd } from '../format.js';
import { NOT_RECORDED, isNum } from './formalSvg.js';
import { headCells, secs } from './fnDefectVerifyStages.js';

const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);
const HEADERS = ['Phase', 'Mean USD', 'Mean AI time', 'Mean wall time', 'Failed', 'Skipped', 'n'];
const NUMERIC = new Set(HEADERS.slice(1));

const summaryRow = (s) => `<tr><th scope="row">${esc(s.phase)}</th><td class="num">${shown(s.meanUsd, usd)}</td>
    <td class="num">${shown(s.meanAiSeconds, secs)}</td><td class="num">${shown(s.meanWallSeconds, secs)}</td>
    <td class="num">${shown(s.failedRate, pct)}</td><td class="num">${shown(s.skippedRate, pct)}</td><td class="num">${esc(s.n)}</td></tr>`;

const summaryTable = (rows) => (rows.length
  ? `<div class="table-scroll"><table class="data-table dv-summary" aria-labelledby="h-defect-stages">
    <thead><tr>${headCells(HEADERS, NUMERIC)}</tr></thead>
    <tbody>${rows.map(summaryRow).join('')}</tbody></table></div>`
  : '<p class="note">No run recorded its stages.</p>');

const mixList = (mix) => {
  const entries = Object.entries(mix ?? {});
  if (!entries.length) return '<p class="note">No inclusion next action recorded.</p>';
  return `<ul class="dv-mix" aria-label="Inclusion next action of each defect's latest run">${entries
    .map(([action, n]) => `<li><span class="mono">${esc(action)}</span> <b>${esc(n)}</b></li>`).join('')}</ul>`;
};

/** block → the across-defects stage table and the nextAction mix. */
export const acrossDefects = (block) => `<div class="dv-across">
    <h3 id="h-defect-stages">By stage, across defects <small>means skip unknown values; rates are over the runs that reached the stage</small></h3>
    ${summaryTable(block.stageSummary ?? [])}
    <h3 id="h-defect-mix">Inclusion next action <small>latest run per defect</small></h3>
    ${mixList(block.nextActionMix)}</div>`;
