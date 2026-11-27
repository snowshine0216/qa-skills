// Defect verify drilldown, level 2 (SPEC-verify-metrics verify-view): one defect's runs, newest first, then the
// stage bars of every run (one per measure, the section toggle picks which shows) and each run's stage table.
// Also the Batch overhead detail: its own batch records, never spread over the defects. Pure HTML.
import { esc, usd, whole } from '../format.js';
import { NOT_RECORDED, isNum } from './formalSvg.js';
import { headCells, secs, stageBars, stageTable } from './fnDefectVerifyStages.js';

const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);
const text = (v) => (v === null || v === undefined ? `<span class="note">${NOT_RECORDED}</span>` : esc(v));
export const mins = (m) => `${whole(m)} min`;
const TRACE = { 1: 'complete', 0: 'incomplete' };
const trace = (v) => (Object.hasOwn(TRACE, v ?? '') ? TRACE[v] : `<span class="note">${NOT_RECORDED}</span>`);

const head = (cols, numeric) => `<thead><tr>${headCells(cols, numeric)}</tr></thead>`;

const RUN_HEADERS = ['Date', 'Run', 'Mode', 'Verdict', 'Cost source', 'USD', 'AI time', 'Owner minutes', 'Trace'];
const RUN_NUMERIC = new Set(['USD', 'AI time', 'Owner minutes']);
const runRow = (r) => `<tr><th scope="row" class="mono">${esc(r.date)}</th><td class="mono">${text(r.id)}</td><td>${esc(r.mode)}</td>
    <td>${text(r.verdict)}</td><td>${text(r.costSource)}</td><td class="num">${r.usd === null ? '<span class="note">cost unavailable</span>' : shown(r.usd, usd)}</td>
    <td class="num">${shown(r.aiSeconds, secs)}</td><td class="num">${shown(r.ownerMinutes, mins)}</td><td>${trace(r.traceComplete)}</td></tr>`;

const runsTable = (d) => `<div class="table-scroll"><table class="data-table dv-runs"><caption class="note">Runs of ${esc(d.key)}, newest first</caption>
    ${head(RUN_HEADERS, RUN_NUMERIC)}<tbody>${d.runs.map(runRow).join('')}</tbody></table></div>`;

/** defect → its detail: the runs table, the stage bars per run, then each run's stage table. */
export const defectDetail = (d) => `<h4>${esc(d.key)} <small>${d.runs.length} ${d.runs.length === 1 ? 'run' : 'runs'}</small></h4>
    ${runsTable(d)}
    <div class="dv-bars"><h4>Stages per run <small>one bar per run; segments in stage order</small></h4>${stageBars(d)}</div>
    ${d.runs.map((r) => stageTable(d.key, r)).join('')}`;

const BATCH_HEADERS = ['Run', 'Date', 'USD', 'Cost source', 'AI time', 'Owner minutes', 'Batch size', 'Defect runs'];
const BATCH_NUMERIC = new Set(['USD', 'AI time', 'Owner minutes', 'Batch size']);
const batchRow = (b) => `<tr><th scope="row" class="mono">${text(b.id)}</th><td class="mono">${esc(b.date)}</td><td class="num">${shown(b.usd, usd)}</td>
    <td>${text(b.costSource)}</td><td class="num">${shown(b.aiSeconds, secs)}</td><td class="num">${shown(b.ownerMinutes, mins)}</td>
    <td class="num">${shown(b.batchSize, whole)}</td><td class="mono">${esc(b.batchRuns.join(', ')) || '—'}</td></tr>`;

/** batchOverhead → its detail: one row per batch record (the session cost outside every defect's own work). */
export const batchDetail = (batch) => `<h4>Batch overhead <small>session cost outside every defect's own work; never spread over the defects</small></h4>
    <div class="table-scroll"><table class="data-table dv-batch-runs"><caption class="note">Batch records, newest first</caption>
    ${head(BATCH_HEADERS, BATCH_NUMERIC)}<tbody>${batch.runs.map(batchRow).join('')}</tbody></table></div>`;
