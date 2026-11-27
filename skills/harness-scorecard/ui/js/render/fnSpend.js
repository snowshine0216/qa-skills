// The Spend tile of a function tab (SPEC-verify-areview-cost §4.8 "USD", D1; SPEC-records-only). Pure HTML from
// /api/functions. The total is the sum of the function's task-metric records (records carry no priced-session
// split, so the T37-era "N priced" note is gone, T41). Beside it: the usage it leaves out, when a total names any.
import { esc, plural, usd } from '../format.js';
import { resultCell } from './result.js';

const OUTSIDE_TITLE = 'Usage of a split session outside every one of its runs\' windows (other work in the same session): never spend.';
const SHARED_TITLE = 'Sessions that also ran another function\'s skills: no function counts them.';

const detail = (cls, title, html) => `<span class="stat-detail ${cls}" title="${esc(title)}">${html}</span>`;

const leftOut = (cls, title, part, where) => (part?.sessions
  ? detail(cls, title, esc(`+ ${usd(part.costUsd ?? 0)} ${where} in ${plural(part.sessions, 'session')}, not counted`)) : '');

// fn: a /api/functions function → the Spend stat.
export const spendStat = (fn) => {
  const cost = fn.totals.cost;
  return `<div class="stat"><span class="stat-label">Spend</span><span class="stat-value">${resultCell(cost)}</span>${
    leftOut('spend-outside', OUTSIDE_TITLE, cost.notes?.outsideRunWindows, 'outside run windows')}${
    leftOut('spend-shared', SHARED_TITLE, cost.sharedAcross, 'shared with another function')}</div>`;
};
