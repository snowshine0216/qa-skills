// Automation fix → the fix episodes (SPEC-verify-areview-cost §4.3, D7). Pure HTML from /api/functions →
// fixes: one row per fix episode of either origin with its ending, PR (and whether it was matched on
// GitHub rather than recorded by the run), outcome and, for a proposal-only fix, the owner's reason.
import { esc } from '../format.js';
import { chip } from './primitives.js';
import { dataTable, tableView } from './dataTable.js';

export const ORIGIN_WORDS = Object.freeze({ direct: 'qa-wdio-fix-jobs', areview: 'automation-review' });
const ENDING_WORDS = Object.freeze({ 'draft-pr': 'draft PR', failed: 'failed', 'proposal-only': 'proposal only', open: 'in progress' });
const OUTCOME_WORDS = Object.freeze({
  green: 'stayed green 14 days', refailed: 'failed again', abandoned: 'abandoned', 'pending-window': 'merged, in the 14-day window', open: 'open',
  'proposal-only': 'proposal only (out of fix success)',
});
// proposal-only is neither a hit nor pending (owner D7: out of fix.success): a neutral chip.
const OUTCOME_TONE = Object.freeze({ green: 'ok', refailed: 'fail', abandoned: 'fail', 'pending-window': 'pending', open: 'pending', 'proposal-only': 'model' });

const words = (map, value) => (value == null ? '—' : map[value] ?? value);

const prCell = (f) => {
  if (!f.pr) return '—';
  const matched = f.prSource === 'github-match' ? ` ${chip('matched by GitHub', 'pending')}` : '';
  return `<span class="mono">${esc(f.pr)}</span>${matched}`;
};

const reasonCell = (f) => {
  if (f.ending !== 'proposal-only') return '';
  return f.proposalReason ? esc(f.proposalReason) : '<span class="note">asked under Needs your input</span>';
};

const fixRow = (f) => `<tr><th scope="row" class="mono">${esc(f.tc)}</th><td>${esc(words(ORIGIN_WORDS, f.origin))}</td>
    <td class="mono">${esc(f.date)}</td><td>${esc(words(ENDING_WORDS, f.ending))}</td><td>${prCell(f)}</td>
    <td>${f.outcome ? chip(words(OUTCOME_WORDS, f.outcome), OUTCOME_TONE[f.outcome] ?? 'pending') : '—'}</td><td class="fix-reason">${reasonCell(f)}</td></tr>`;

const COLUMNS = [
  { key: 'tc', label: 'TC' }, { key: 'origin', label: 'Origin', sort: (f) => words(ORIGIN_WORDS, f.origin) }, { key: 'date', label: 'Started' },
  { key: 'ending', label: 'Ending', sort: (f) => words(ENDING_WORDS, f.ending) }, { key: 'pr', label: 'PR' },
  { key: 'outcome', label: 'Outcome', sort: (f) => words(OUTCOME_WORDS, f.outcome) }, { key: 'proposalReason', label: 'Why only a proposal' },
];
const FILTERS = [['origin', 'Origin'], ['ending', 'Ending'], ['outcome', 'Outcome']];

// fixes: the automation-fix block's episode list (newest first from the server); tables: page table state.
export const fixSection = (fixes, tables) => (fixes ? `<h3 class="sub-head" id="h-fix-list">Fix episodes <span class="muted">(${fixes.length})</span></h3>
  ${dataTable({
    id: 'fixes', labelledBy: 'h-fix-list', tableClass: 'fix-table', columns: COLUMNS, filterColumns: FILTERS,
    rows: fixes, view: tableView(tables, 'fixes'), rowHtml: fixRow, empty: 'No fix episodes in this span.',
  })}` : '');
