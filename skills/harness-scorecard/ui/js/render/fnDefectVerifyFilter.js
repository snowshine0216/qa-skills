// Defect verify table filters (in the browser, no refetch): the verdict chips above the table toggle a verdict filter,
// From / To filter by each defect's last verified day. Pure: the row test, the per-verdict counts and the filter bar
// HTML. defectVerifyFilterController.js reads the rows' data-verdict / data-date and applies these.
import { esc } from '../format.js';

const inDays = (date, { from, to }) => {
  if (!from && !to) return true;
  if (!date) return false;
  return (!from || date >= from) && (!to || date <= to);
};

/** row { verdict, date }, filter { verdicts?, from?, to? } → true when the row shows. */
export const matchesDefect = (row, filter) => {
  const verdicts = filter.verdicts ?? [];
  return (!verdicts.length || verdicts.includes(row.verdict)) && inDays(row.date, filter);
};

/** rows → { [verdict]: n }. */
export const countByVerdict = (rows) => rows.reduce((acc, r) => ({ ...acc, [r.verdict]: (acc[r.verdict] ?? 0) + 1 }), {});

/** n shown of total → the status line ('' when nothing is filtered). */
export const statusText = (shown, total, filtered) => (filtered ? `${shown} of ${total} ${total === 1 ? 'defect' : 'defects'} shown` : '');

const dateField = (name, label) => `<label class="dv-date">${esc(label)} <input type="date" data-dv-date="${name}" aria-label="Last verified ${esc(label.toLowerCase())}"></label>`;

/** The From / To / Clear bar under the verdict chips, with the status line. */
export const filterBar = () => `<div class="dv-filter-bar" role="group" aria-label="Filter defects by last verified date">
    <span class="dv-filter-label">Last verified</span>${dateField('from', 'From')}${dateField('to', 'To')}
    <button type="button" class="ghost-button dv-clear" data-dv-clear>Clear filters</button>
    <span class="note dv-status" data-dv-status aria-live="polite"></span></div>`;

export const EMPTY_FILTERED = '<p class="note dv-empty" data-dv-empty hidden>No defect matches these filters.</p>';
