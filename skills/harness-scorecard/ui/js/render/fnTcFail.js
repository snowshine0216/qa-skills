// TC fail frequency (SPEC D6, T13): which TCs fail again and again, per pipeline. Pure HTML from /api/tc-fail-frequency.
// Default order: failed rounds, highest first. A pipeline filter chip row narrows it; the page filters already did.
import { esc, pct } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { jiraLink } from './jira.js';

const COLUMNS = [
  { key: 'pipeline', label: 'Pipeline' }, { key: 'tcId', label: 'TC' }, { key: 'failedRounds', label: 'Failed rounds', cls: 'num' },
  { key: 'roundsReviewed', label: 'Rounds reviewed', cls: 'num' }, { key: 'rate', label: 'Rate', cls: 'num' }, { key: 'lastFailedAt', label: 'Last failed' },
  { key: 'lastFailedPlatformVersion', label: 'Last failed version' }, { key: 'lastClass', label: 'Last class' }, { key: 'currentStreak', label: 'Streak', cls: 'num' },
  { key: 'jira', label: 'Jira' },
];
const FILTER_COLUMNS = [['pipeline', 'Pipeline'], ['lastClass', 'Last class']];

export const byFailedRounds = (a, b) => b.failedRounds - a.failedRounds || (b.rate ?? 0) - (a.rate ?? 0) || a.pipeline.localeCompare(b.pipeline) || a.tcId.localeCompare(b.tcId, 'en', { numeric: true });

// The TC id, and its test title on a muted second line when the record names one.
const tcCell = (e) => `<th scope="row" class="tc-cell"><span class="mono">${esc(e.tcId)}</span>${e.tcName ? `<span class="tc-name">${esc(e.tcName)}</span>` : ''}</th>`;

const rowHtml = (e) => `<tr>
    <td>${esc(e.pipeline)}</td>${tcCell(e)}<td class="num">${e.failedRounds}</td><td class="num">${e.roundsReviewed}</td>
    <td class="num">${e.rate === null ? '—' : esc(pct(e.rate))}</td><td class="mono">${esc(e.lastFailedAt ?? '—')}</td><td class="mono">${esc(e.lastFailedPlatformVersion ?? '—')}</td>
    <td>${esc(e.lastClass ?? '—')}</td><td class="num">${e.currentStreak}</td><td>${e.jira ? jiraLink(e.jira) : '—'}</td></tr>`;

export const tcFailSection = (body, tables) => {
  const entries = body?.entries;
  if (!entries) return '';
  return `<section class="section" aria-labelledby="h-tc-fail">
    <div class="section-head"><h2 id="h-tc-fail">TC fail frequency <span class="muted">(${entries.length})</span></h2>
      <p>How often each TC failed across the reviewed rounds of its pipeline. Rate = failed rounds ÷ rounds reviewed; streak = consecutive latest rounds it failed. Filtered by the page's span and platform version.</p></div>
    ${dataTable({ id: 'tcfail', labelledBy: 'h-tc-fail', tableClass: 'tc-fail-table', columns: COLUMNS, filterColumns: FILTER_COLUMNS, rows: entries, view: tableView(tables, 'tcfail'), rowHtml, empty: 'No failed TC in this span.', defaultSort: byFailedRounds })}
  </section>`;
};
