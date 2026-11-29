// Cost · time · model on the Automation review tab (SPEC areview-tab-disclosure D3). Pure HTML. The totals strip,
// then one By pipeline table (records, spend and the cost, attempt and retry metrics per pipeline), the records
// behind it as attempt rows (filter by pipeline, day, stage or attempt; 10 a page), then Per skill and Turnaround.
import { duration, esc, plural, usd } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { copyButton } from './evidenceItems.js';
import { skillTable, totalsStrip, turnaroundList } from './fnCost.js';
import { pipelineColumns } from './fnPipelineColumns.js';
import { ALL_PIPELINES, COLUMN_LABELS, PIPELINE_COST_COLUMNS } from './fnPipelineConfig.js';
import { resultCell } from './result.js';
import { recordAttemptRows, recordsByPipeline } from './areviewRecords.js';

export const RECORDS_TABLE = 'areview-records';
const ALL = '*';

const spendText = (g) => (!g || g.usd === null ? '<span class="note">not reported</span>' : `${esc(usd(g.usd))}${g.k < g.records ? ` <small>${g.k} of ${g.records}</small>` : ''}`);
const metricCell = (columns, id, pipeline) => {
  const r = pipeline === ALL ? (columns.results ?? []).find((x) => x.metricId === id) : (columns.groups?.[id] ?? []).find((g) => g.key === pipeline)?.result;
  return r ? resultCell(r) : '<span class="note">—</span>';
};
const showButton = (pipeline) => (pipeline === ALL ? ''
  : ` <button type="button" class="link-button" data-set-filter="${RECORDS_TABLE}" data-column="pipeline" data-value="${esc(pipeline)}" data-open-fold="records">Records</button>`);

const pipelineRow = (columns, groups, total) => (pipeline) => {
  const g = pipeline === ALL ? total : groups.get(pipeline);
  return `<tr${pipeline === ALL ? ' class="row-all"' : ''}>
    <th scope="row">${esc(pipeline === ALL ? ALL_PIPELINES : pipeline)}${showButton(pipeline)}</th>
    <td class="num">${g ? g.records : 0}</td><td>${spendText(g)}</td>
    ${PIPELINE_COST_COLUMNS.map((id) => `<td class="cell-wide">${columns ? metricCell(columns, id, pipeline) : '<span class="note">loading…</span>'}</td>`).join('')}</tr>`;
};

const totalOf = (groups) => [...groups.values()].reduce((a, g) => ({
  records: a.records + g.records, k: a.k + g.k, usd: g.usd === null ? a.usd : (a.usd ?? 0) + g.usd,
}), { records: 0, k: 0, usd: null });

const byPipelineTable = (fn, columns) => {
  const groups = recordsByPipeline(fn.records);
  const pipelines = pipelineColumns(columns?.pipelines ?? [], Object.fromEntries([['records', [...groups.keys()].map((key) => ({ key }))]]))
    .filter((p) => groups.has(p) || (columns?.pipelines ?? []).includes(p));
  const extra = groups.has('—') ? ['—'] : [];
  return `<h3 class="sub-head" id="h-areview-cost-pipelines">By pipeline</h3>
    <div class="table-scroll"><table class="cost-table pipeline-cost-table" aria-labelledby="h-areview-cost-pipelines">
      <caption class="note">Records and Spend come from the task-metric records; the other columns are the cost, attempt and retry metrics narrowed to each pipeline. Records opens that pipeline's records below.</caption>
      <thead><tr><th scope="col">Pipeline</th><th scope="col">Records</th><th scope="col">Spend</th>${PIPELINE_COST_COLUMNS.map((id) => `<th scope="col">${esc(COLUMN_LABELS[id] ?? id)}</th>`).join('')}</tr></thead>
      <tbody>${[ALL, ...pipelines, ...extra].map(pipelineRow(columns, groups, totalOf(groups))).join('')}</tbody></table></div>`;
};

const note = (text) => `<span class="note">${esc(text)}</span>`;
const COLUMNS = [
  { key: 'pipeline', label: 'Pipeline' }, { key: 'date', label: 'Day' }, { key: 'subject', label: 'TC / run' }, { key: 'stage', label: 'Stage' },
  { key: 'attempt', label: 'Attempt', sort: (r) => `${r.attempt} ${r.n}` }, { key: 'model', label: 'Model' },
  { key: 'costUsd', label: 'USD', cls: 'num', sort: (r) => r.costUsd ?? -1 }, { key: 'elapsedSeconds', label: 'Time', cls: 'num', sort: (r) => r.elapsedSeconds ?? -1 },
  { key: 'path', label: 'Record', sortable: false },
];
const FILTERS = [['pipeline', 'Pipeline'], ['date', 'Day'], ['stage', 'Stage'], ['attempt', 'Attempt']];

const attemptRow = (r) => `<tr>
    <td>${esc(r.pipeline)}</td><td class="mono">${esc(r.date)}</td><th scope="row" class="mono">${esc(r.subject)}${r.run ? `<br>${note(r.run)}` : ''}${r.rerunOf ? `<br>${note(`re-run of ${r.rerunOf}`)}` : ''}</th><td>${esc(r.stage)}</td>
    <td>${esc(r.attempt)} <span class="note">#${esc(r.n)} ${esc(r.kind)}${r.outcome ? ` → ${esc(r.outcome)}` : ''}</span></td>
    <td class="mono">${esc(r.model ?? '—')}${r.effort ? `<br>${note(`effort ${r.effort}`)}` : ''}</td>
    <td class="num">${Number.isFinite(r.costUsd) ? esc(usd(r.costUsd)) : note('not reported')}</td>
    <td class="num">${Number.isFinite(r.elapsedSeconds) ? esc(duration(r.elapsedSeconds * 1000)) : note('—')}</td>
    <td>${r.path ? copyButton(r.path, 'Copy path') : '—'}</td></tr>`;

const recordsFold = (fn, tables) => {
  const rows = recordAttemptRows(fn.records);
  return `<details class="cost-sessions" data-fold="records">
    <summary>Records behind this (${fn.records?.length ?? 0} records · ${plural(rows.length, 'attempt')})</summary>
    <p class="note" id="h-${RECORDS_TABLE}">One row per attempt of each record: its stage (analyze, hand check, file, by the attempt kind) and whether it retried an earlier attempt of the same stage. A same-day re-run (a <code>-N</code> run) keeps its rows, marked re-run, and its attempts retry the base run's attempts of the same TC. Filter by pipeline, day, stage or attempt.</p>
    ${dataTable({ id: RECORDS_TABLE, labelledBy: `h-${RECORDS_TABLE}`, tableClass: 'cost-table areview-records-table', columns: COLUMNS, filterColumns: FILTERS, rows, view: tableView(tables, RECORDS_TABLE), rowHtml: attemptRow, empty: 'No record in this span.' })}
  </details>`;
};

/** fn: the automation-review function; extras: { columns } (api.js loadPipelineColumns); tables: page table state. */
export const areviewCostBlock = (fn, extras = {}, tables = {}) => `
  <section class="section" aria-labelledby="h-${fn.id}-cost">
    <div class="section-head"><h2 id="h-${fn.id}-cost">Cost · time · model</h2>
      <p>From the task-metric records each skill writes (the cost and time of each attempt); never estimated. A record with no cost lowers coverage, never adds 0.</p></div>
    ${totalsStrip(fn)}
    ${byPipelineTable(fn, extras.columns)}
    ${recordsFold(fn, tables)}
    <h3 class="sub-head">Per skill</h3>
    ${skillTable(fn)}
    <h3 class="sub-head">Turnaround</h3>
    ${turnaroundList(fn)}
  </section>`;
