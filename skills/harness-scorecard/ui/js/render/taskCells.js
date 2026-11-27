// Cells of the task-metric metrics (SPEC D6): attempts, retry share and human minutes; and the qa-test-explore
// totals (X7b): Bombadil-only findings and live minutes. Pure HTML.
// Their kinds are "ratio" / "total", but the amounts are not USD, so resultCell must not price them.
import { esc, pct, usd, plural } from '../format.js';

export const TASK_METRICS = new Set(['areview.attempts-mean', 'areview.retry-cost-share', 'areview.human-minutes', 'explore.bombadil-only', 'explore.live-minutes']);

const attempts = (r) => `<b>${esc(r.value.toFixed(2))}</b> <span class="note">attempts per case · ${esc(plural(r.runs ?? 0, 'case'))}</span>`;
const retryShare = (r) => `<b>${esc(pct(r.value))}</b> <span class="note">${esc(usd(r.retryUsd ?? 0))} of ${esc(usd(r.totalUsd ?? 0))} on retries · ${esc(plural(r.runs ?? 0, 'case'))}</span>`;
const minutes = (r) => `<b>${esc(Math.round(r.value).toLocaleString('en-US'))} min</b> <span class="note">${esc(plural(r.n ?? 0, 'record'))}</span>`;
const findings = (r) => `<b>${esc(plural(r.value, 'finding'))}</b> <span class="note">${esc(r.k ?? 0)} of ${esc(plural(r.n ?? 0, 'run'))} triaged</span>`;
const liveMinutes = (r) => `<b>${esc(Math.round(r.value).toLocaleString('en-US'))} min</b> <span class="note">${esc(plural(r.n ?? 0, 'explore run'))}</span>`;
const BY_METRIC = {
  'areview.attempts-mean': attempts, 'areview.retry-cost-share': retryShare, 'areview.human-minutes': minutes,
  'explore.bombadil-only': findings, 'explore.live-minutes': liveMinutes,
};

export const taskCell = (r) => BY_METRIC[r.metricId](r);
