// The Spend tile of a function tab (SPEC-verify-areview-cost §4.8 "USD", D1, D9; §3 rule 2). Pure
// HTML from /api/functions. The total is reported session cost plus sessions priced from their
// transcript (no reported total, or a reported total that covered only the last process of a resumed
// session), so the tile names how many were priced and why. Beside it: the usage it leaves out,
// outside every run window of a split session and shared with another function.
import { esc, plural, usd } from '../format.js';
import { resultCell } from './result.js';

const PRICED_TITLE = 'Priced from the session transcript at the repo rate table: the runtime reported no whole-session total. '
  + 'A session that never ended writes no cost record; a reported total that covered only the last process of a resumed session is replaced by the priced total of the whole session.';
const OUTSIDE_TITLE = 'Usage of a split session outside every one of its runs\' windows (other work in the same session): never spend.';
const SHARED_TITLE = 'Sessions that also ran another function\'s skills: no function counts them.';

const detail = (cls, title, html) => `<span class="stat-detail ${cls}" title="${esc(title)}">${html}</span>`;

const isPriced = (s) => s.costSource === 'priced' && s.costUsd !== null && s.costUsd !== undefined;
const hasPartial = (s) => Number.isFinite(s.reportedPartialUsd);

// members: the sessions behind the Spend → the reasons they were priced, in words.
const pricedReasons = (members) => {
  const priced = members.filter(isPriced);
  const partial = priced.filter(hasPartial);
  const none = priced.length - partial.length;
  const partialUsd = partial.reduce((total, s) => total + s.reportedPartialUsd, 0);
  return [
    none ? `${none} with no reported total` : '',
    partial.length ? `${partial.length} reported ${usd(partialUsd)} for ${partial.length === 1 ? 'its' : 'their'} last process only` : '',
  ].filter(Boolean);
};

const pricedNote = (cost, sessions) => {
  const priced = cost.pricedSessions ?? { sessions: 0 };
  if (!priced.sessions) return '';
  const reasons = pricedReasons(sessions?.members ?? []);
  const head = `${priced.sessions} priced (${usd(priced.costUsd ?? 0)})`;
  return detail('spend-priced', PRICED_TITLE, esc(reasons.length ? `${head}: ${reasons.join(' · ')}` : head));
};

const leftOut = (cls, title, part, where) => (part?.sessions
  ? detail(cls, title, esc(`+ ${usd(part.costUsd ?? 0)} ${where} in ${plural(part.sessions, 'session')}, not counted`)) : '');

// fn: a /api/functions function → the Spend stat.
export const spendStat = (fn) => {
  const cost = fn.totals.cost;
  return `<div class="stat"><span class="stat-label">Spend</span><span class="stat-value">${resultCell(cost)}</span>${pricedNote(cost, fn.sessions)}${
    leftOut('spend-outside', OUTSIDE_TITLE, cost.notes?.outsideRunWindows, 'outside run windows')}${
    leftOut('spend-shared', SHARED_TITLE, cost.sharedAcross, 'shared with another function')}</div>`;
};
