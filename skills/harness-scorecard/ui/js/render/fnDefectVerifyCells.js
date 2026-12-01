// Defect verify table cells. Pure HTML.
// Last verified: the latest run's start (latestAt, from the run id), shown in Asia/Shanghai like the run days the
// rows are dated by; the run day alone when the id has no time.
// clipCell: long text ends in "…" (CSS, .dv-clip) and the full text is the cell's tooltip, focusable for keyboard
// users. A reason defect-verify already cut when it recorded the run (it ends in "…") says so in the tooltip.
import { esc } from '../format.js';
import { NOT_RECORDED } from './formalSvg.js';

const SHANGHAI = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const parts = (date) => Object.fromEntries(SHANGHAI.formatToParts(date).map((p) => [p.type, p.value]));

/** ISO time → "2026-11-25 09:00" (Asia/Shanghai). */
export const shanghaiTime = (iso) => {
  const p = parts(new Date(iso));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};

/** defect → its Last verified <td>. */
export const lastVerified = ({ latestAt, latestDate }) => {
  if (latestAt) return `<td class="mono dv-when"><time datetime="${esc(latestAt)}" title="Latest run started ${esc(latestAt)}">${esc(shanghaiTime(latestAt))}</time></td>`;
  if (latestDate) return `<td class="mono dv-when"><time datetime="${esc(latestDate)}" title="Run day; the run id carries no time">${esc(latestDate)}</time></td>`;
  return `<td><span class="note">${NOT_RECORDED}</span></td>`;
};

const CUT_NOTE = ' (cut when the run was recorded; the full text is in the run folder)';
const tooltipOf = (text) => (text.endsWith('…') ? `${text}${CUT_NOTE}` : text);

/** text → a <td> that clips to one line with "…" and shows the full text on hover or focus. */
export const clipCell = (text) => `<td class="dv-clip" title="${esc(tooltipOf(text))}" tabindex="0">${esc(text)}</td>`;
