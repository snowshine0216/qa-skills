// Thinking effort cells (SPEC-nft-tab-layout L5). Pure HTML. A summary is /api/functions → effort
// ({ levels, k, n }: the distinct levels and k of n records carrying one); an attempt view carries
// thinkingEffort ('high' or 'high/xhigh', null when the record has none). Unknown reads "not recorded".
import { esc } from '../format.js';

const NOT_RECORDED = 'not recorded';

const chips = (levels) => `<span class="fn-efforts">${levels.map((l) => `<span class="chip chip-effort">${esc(l)}</span>`).join('')}</span>`;

/** summary → 'k of n records', or '' with no summary. */
export const effortCoverage = (e) => (e && Number.isFinite(e.n) ? `${e.k} of ${e.n} records` : '');

/** summary → the chips, or a "not recorded" note when no record carries an effort. */
export const effortValue = (e) => (e?.levels?.length ? chips(e.levels) : `<span class="note">${NOT_RECORDED}</span>`);

/** summary → a table cell body: the chips (or not recorded) and the coverage under them; no record at all reads —. */
export const effortCell = (e) => {
  if (e?.n === 0) return '<span class="muted">—</span>';
  const coverage = effortCoverage(e);
  return `${effortValue(e)}${coverage ? `<br><span class="note">${esc(coverage)}</span>` : ''}`;
};

/** attempt views → their distinct levels joined by '/', in first-seen order, or "not recorded". */
export const attemptsEffort = (attempts) => {
  const levels = [...new Set((attempts ?? []).flatMap((a) => (typeof a?.thinkingEffort === 'string' ? a.thinkingEffort.split('/') : [])))];
  return levels.length ? levels.join('/') : NOT_RECORDED;
};

/** One attempt view → its effort, or "not recorded". */
export const attemptEffort = (a) => attemptsEffort([a]);
