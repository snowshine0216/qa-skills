// Feature delivery → the feature table (SPEC-feature-delivery §6). Pure HTML from /api/delivery
// `features`: one row per feature of the release, sortable, with dropdown filters (kind, AI tested,
// project, status). A span that is not measured shows a dash; every span cell carries its reason as
// a tooltip, so a pending or left-out feature says why. Defects (T3): joined defects (a button that opens
// the units panel of rework.count for that feature), rework (Done) and R1 as k / n. PRs (T4): median
// rework days, a compact fixer split (full split in its title) and wasted MOSS PRs as k / n. Attribution (T6):
// R2 regressions (a dash until delivered) and customer defects, each opening that feature's units.
import { days, esc } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { fixersCell } from './deliveryRework.js';
import { jiraLink } from './jira.js';
import { chip } from './primitives.js';

export const DELIVERY_TABLE = 'delivery-features';
const KIND_TEXT = Object.freeze({ feature: 'Feature', 'er-story': 'ER story' });
const SPANS = Object.freeze([['lead', 'Lead time'], ['dev', 'Dev'], ['wait', 'Waiting for QA'], ['validation', 'Validation']]);

const COLUMNS = Object.freeze([
  { key: 'key', label: 'Feature' }, { key: 'kind', label: 'Kind' }, { key: 'status', label: 'Status' },
  { key: 'inProgress', label: 'In Progress' }, { key: 'done', label: 'Done / Validated' },
  ...SPANS.map(([key, label]) => ({ key, label, cls: 'num' })),
  { key: 'loopBacks', label: 'Loop-backs', cls: 'num' },
  { key: 'defects', label: 'Defects', cls: 'num' }, { key: 'rework', label: 'Rework', cls: 'num' },
  { key: 'reworkDays', label: 'Rework days', cls: 'num' },
  { key: 'fixers', label: 'Fixed by', sort: (f) => (f.fixers ?? []).find((c) => c.code === 'moss')?.count ?? 0 },
  { key: 'wasted', label: 'Wasted MOSS PRs', cls: 'num', sort: (f) => [f.wasted?.k ?? 0, f.wasted?.n ?? 0] },
  { key: 'r1', label: 'R1', cls: 'num', sort: (f) => [f.r1?.k ?? 0, f.r1?.n ?? 0] },
  { key: 'r2', label: 'R2', cls: 'num', sort: (f) => f.r2 ?? -1 },
  { key: 'customers', label: 'Customer', cls: 'num' },
  { key: 'ai', label: 'AI tested' },
]);
const FILTERS = Object.freeze([['kind', 'Kind'], ['ai', 'AI tested'], ['project', 'Project'], ['status', 'Status']]);

// The server's feature line → the table's row: words for kind and AI tested (filters use them).
const tableRow = (f) => ({ ...f, kind: KIND_TEXT[f.kind] ?? f.kind, ai: f.aiTested ? 'yes' : 'no' });

const dash = '<span class="muted">—</span>';
const spanCell = (f) => ([key]) => `<td class="num" title="${esc(f.why?.[key] ?? '')}">${f[key] === null || f[key] === undefined ? dash : esc(days(f[key]))}</td>`;
const textCell = (value, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${value ? esc(value) : dash}</td>`;
const keyCell = (f) => `<th scope="row" class="delivery-key">${jiraLink(f.key)}${f.summary ? `<span class="note delivery-summary" title="${esc(f.summary)}">${esc(f.summary)}</span>` : ''}</th>`;

const defectsCell = (f) => (f.defects
  ? `<td class="num"><button type="button" class="link-button" data-units="rework.count" data-units-for="${esc(f.key)}" aria-label="Show the ${esc(f.defects)} defects of ${esc(f.key)}">${esc(f.defects)}</button></td>`
  : `<td class="num">${dash}</td>`);
const r1Cell = (f) => `<td class="num">${f.r1?.n ? `${esc(f.r1.k)} / ${esc(f.r1.n)}` : dash}</td>`;
const reworkDaysCell = (f) => `<td class="num">${f.reworkDays === null || f.reworkDays === undefined ? dash : esc(days(f.reworkDays))}</td>`;
const wastedCell = (f) => `<td class="num">${f.wasted?.n ? `${esc(f.wasted.k)} / ${esc(f.wasted.n)}` : dash}</td>`;
// T6: a count that opens that feature's units (each defect with its method); 0 is plain, unknown a dash.
const unitsCountCell = (f, value, metric, what) => {
  if (value === null || value === undefined) return `<td class="num">${dash}</td>`;
  if (!value) return '<td class="num">0</td>';
  return `<td class="num"><button type="button" class="link-button" data-units="${metric}" data-units-for="${esc(f.key)}" aria-label="Show the ${esc(value)} ${what} of ${esc(f.key)}">${esc(value)}</button></td>`;
};
const r2Cell = (f) => unitsCountCell(f, f.r2, 'regression.after-delivery', 'regressions after delivery');
const customerCell = (f) => unitsCountCell(f, f.customers, 'customer.by-feature', 'customer defects');

const rowHtml = (f) => `<tr>${keyCell(f)}${textCell(f.kind)}${textCell(f.status)}
    ${textCell(f.inProgress, 'mono')}${textCell(f.done, 'mono')}${SPANS.map(spanCell(f)).join('')}
    <td class="num">${f.loopBacks === null ? dash : esc(f.loopBacks)}</td>
    ${defectsCell(f)}<td class="num">${esc(f.rework ?? 0)}</td>${reworkDaysCell(f)}${fixersCell(f.fixers, dash)}${wastedCell(f)}${r1Cell(f)}${r2Cell(f)}${customerCell(f)}
    <td>${f.aiTested ? chip('AI tested', 'ok') : dash}</td></tr>`;

const byKey = (a, b) => String(a.key).localeCompare(String(b.key), 'en', { numeric: true });

export const deliveryTableSection = (body, tables) => `
  <section class="section" aria-labelledby="h-delivery-features">
    <div class="section-head"><h2 id="h-delivery-features">Features in ${esc(body.release)}</h2>
      <p>Days from the first entry to each status in the Jira history. A dash is pending or left out: point at it for the reason. Defects opens that feature's defects.</p></div>
    ${dataTable({
    id: DELIVERY_TABLE, labelledBy: 'h-delivery-features', tableClass: 'delivery-table', columns: COLUMNS, filterColumns: FILTERS,
    rows: body.features.map(tableRow), view: tableView(tables, DELIVERY_TABLE), rowHtml, empty: 'No feature in this release.', defaultSort: byKey,
  })}
  </section>`;
