// The Refresh progress panel (plan D4): one collect snapshot from GET /api/refresh/progress → HTML. Pure.
import { esc } from '../format.js';

export const STEP_LABELS = {
  'pr-list': 'Listing PRs',
  'pr-files': 'Reading PR files',
  'first-ci': 'Reading first CI runs',
  'defect-search': 'Searching defect fix PRs',
  settle: 'Joining the rows',
  write: 'Writing the ledger',
};

export const duration = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

const elapsed = (progress, nowMs) => (nowMs - Date.parse(progress.startedAt)) / 1000;
const stepLabel = (step) => STEP_LABELS[step] ?? step;

const bar = (c) => (Number.isInteger(c?.total) && c.total > 0
  ? `<progress class="refresh-bar" value="${c.done}" max="${c.total}" aria-label="${esc(stepLabel(c.step))}"></progress>`
  : '<progress class="refresh-bar" aria-label="Refreshing"></progress>');

const where = (progress) => {
  const c = progress.current;
  if (!c) return 'Starting…';
  const source = c.source ? `Source ${c.index} of ${progress.sources.length}: <b>${esc(c.source)}</b>` : '';
  const counts = Number.isInteger(c.total) ? ` ${c.done} / ${c.total}` : '';
  const step = c.step ? `${esc(stepLabel(c.step))}${counts}` : '';
  return [source, step].filter(Boolean).join(' · ');
};

const finished = (progress) => (progress.completed?.length
  ? `<span class="refresh-done">Done: ${progress.completed.map((s) => `${esc(s.source)} ${duration(s.seconds)}`).join(', ')}</span>`
  : '');

export const renderRefreshProgress = (progress, nowMs = Date.now()) => {
  if (!progress || progress.state === 'idle') return '';
  if (progress.state === 'stale') return '<span class="refresh-where">The last refresh stopped before it finished (its process is gone).</span>';
  if (progress.state === 'error') return `<span class="refresh-where range-error">The last refresh ended with an error after ${duration(progress.seconds ?? 0)}: ${esc(progress.error ?? 'unknown')}</span>`;
  if (progress.state !== 'running') return '';
  return `${bar(progress.current)}<span class="refresh-where">${where(progress)}</span>`
    + `<span class="refresh-elapsed">${duration(elapsed(progress, nowMs))}</span>${finished(progress)}`;
};
