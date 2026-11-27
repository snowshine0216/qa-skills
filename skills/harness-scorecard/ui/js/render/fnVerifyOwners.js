// Defect verify → Verify section: coverage by QA owner (SPEC defect-verify-auto-mode B2, B3). Pure HTML from
// /api/functions defect-verify → verifyCoverage { scope, owners } (verifyOwners.mjs). The scope names whose QA
// ownership makes a defect eligible; the drilldown has one row per QA owner, "no QA owner recorded" last (the API
// order), sortable and filterable like the other tables. Verified keys are bold.
import { esc, pct } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { jiraLink } from './jira.js';

const TABLE_ID = 'verify-owners';

const memberItem = (m) => `<li><span${m.owner === m.accountId ? ' class="mono"' : ''}>${esc(m.owner)}</span> <span class="note">${esc(m.eligible)} eligible · ${esc(m.verified)} verified</span></li>`;

/** fn → the scope line under the coverage tile ('' when Jira was never read); a team scope expands into its QA owners. */
export const verifyScopeNote = (fn) => {
  const scope = fn.verifyCoverage?.scope;
  if (!scope) return '';
  const label = `Scope: ${esc(scope.label)}`;
  if (!scope.members?.length) return `<p class="note verify-scope">${label}</p>`;
  return `<details class="verify-scope"><summary>${label}</summary><ul class="verify-scope-members">${scope.members.map(memberItem).join('')}</ul></details>`;
};

const COLUMNS = [
  { key: 'owner', label: 'QA owner' }, { key: 'eligible', label: 'Eligible', cls: 'num' }, { key: 'verified', label: 'Verified', cls: 'num' },
  { key: 'coverage', label: 'Coverage', cls: 'num' }, { key: 'keys', label: 'Defects', sortable: false },
];

const keyHtml = (verified) => (key) => (verified.has(key) ? `<b>${jiraLink(key)}</b>` : jiraLink(key));
const keysCell = (o) => o.keys.map(keyHtml(new Set(o.verifiedKeys))).join(' ');

const ownerRow = (o) => `<tr><th scope="row">${o.accountId ? esc(o.owner) : `<span class="note">${esc(o.owner)}</span>`}</th>
    <td class="num">${esc(o.eligible)}</td><td class="num">${esc(o.verified)}</td><td class="num">${esc(pct(o.coverage))}</td>
    <td class="verify-owner-keys">${keysCell(o)}</td></tr>`;

/** fn: a /api/functions function; tables: the page's table state → the drilldown ('' with no verifyCoverage). */
export const verifyOwnersTable = (fn, tables) => {
  const owners = fn.verifyCoverage?.owners;
  if (!owners) return '';
  const table = dataTable({
    id: TABLE_ID, labelledBy: 'h-verify-owners', tableClass: 'verify-owners-table', columns: COLUMNS, filterColumns: [['owner', 'QA owner']],
    rows: owners, view: tableView(tables, TABLE_ID), rowHtml: ownerRow, empty: 'No eligible defect in this span.',
  });
  return `<details class="verify-owners" id="h-verify-owners"><summary>Coverage by QA owner (${owners.length})</summary>
    <p class="note">Eligible defects (resolved Done, on a QA owner's defect or feature) per QA owner: the defect's own QA Owner, else its feature's. A row stored before owners were kept reads "no QA owner recorded" until the next collect. Verified defects are bold.</p>
    ${table}</details>`;
};
