// The Spend tile of a function tab (SPEC-verify-areview-cost §4.8 "USD", D1; SPEC-records-only). Pure HTML from
// /api/functions. The total is the sum of the function's task-metric records. Records have no run windows and no
// session shared across functions, so nothing is left out beside it (the session-era notes are gone, T41).
import { resultCell } from './result.js';

// fn: a /api/functions function; detail: an optional line under the value (Defect verify: its tickets, C3) → the Spend stat.
export const spendStat = (fn, detail = '') =>
  `<div class="stat"><span class="stat-label">Spend</span><span class="stat-value">${resultCell(fn.totals.cost)}</span>${detail}</div>`;
