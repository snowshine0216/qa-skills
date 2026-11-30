// Renders one metric Result in any of its states. Missing data is never shown as 0%.
// Rates show value, k/n and a CI; cost ratios (kind "ratio") are sums, so they show no CI and no k/n.
import { ciLabel, compactCount, days, duration, esc, pct, plural, usd, whole } from '../format.js';
import { ciStrip } from './primitives.js';
import { TASK_METRICS, taskCell } from './taskCells.js';

const SOURCE_NAMES = {
  jira: 'Jira', github: 'GitHub', 'qa-test-plan': 'qa-test-plan runs', 'qa-test-run': 'qa-test-run runs',
  'qa-wdio-fix-jobs': 'qa-wdio-fix-jobs runs', 'qa-wdio-author': 'qa-wdio-author runs',
  usage: 'Agent session usage', taskmetrics: 'skill task metrics',
};

const sourceOf = (reason) => (reason ?? '').split(':')[1] ?? '';

export const errorText = (r) => {
  if ((r.reason ?? '').startsWith('SOURCE_NOT_COLLECTED')) {
    const source = sourceOf(r.reason);
    return `Not collected yet: ${SOURCE_NAMES[source] ?? source}`;
  }
  return `Couldn’t calculate: ${r.reason ?? 'unknown reason'}`;
};

// An expected gap (source not collected yet) is neutral; a real calculation failure is red.
export const errorChip = (r) =>
  `<span class="chip ${(r.reason ?? '').startsWith('SOURCE_NOT_COLLECTED') ? 'chip-pending' : 'chip-fail'}">${esc(errorText(r))}</span>`;

// Plain-English reasons for the "partial" tooltip; details live in Data coverage.
const reasonText = (reason) => {
  const [code, value] = String(reason).split(':');
  if (code === 'SOURCE_PARTIAL') return `Some ${SOURCE_NAMES[value] ?? value} could not be fully read`;
  if (code === 'QUARANTINED') return `${value} unreadable item(s) set aside`;
  if (code === 'OPTIONAL_SOURCE_NOT_COLLECTED') return `${SOURCE_NAMES[value] ?? value} not collected yet`;
  if (code === 'COST_COVERAGE') return `Cost reported for ${value.replace('/', ' of ')} records`;
  if (code === 'TIME_COVERAGE') return `AI time reported for ${value.replace('/', ' of ')} records`;
  if (code === 'TOKEN_COVERAGE') return `Tokens reported for ${value.replace('/', ' of ')} records`;
  return reason;
};

export const partialTitle = (r) => [...(r.reasons ?? []).map(reasonText), 'See Data coverage for the files.'].join('\n');

export const partialBadge = (r) =>
  r.state === 'partial' ? `<span class="chip chip-block" title="${esc(partialTitle(r))}">partial</span>` : '';

const UNAVAILABLE_TEXT = {
  NO_COVERED_SUCCESS: 'no success among covered runs',
  NO_SKILL_KEYS: 'no skill of its own, so no records to sum', COST_NOT_REPORTED: 'no record reports its cost', TIME_NOT_REPORTED: 'no record reports AI time',
  TOKENS_NOT_REPORTED: 'no record reports tokens',
  NO_TASK_METRICS: 'No task metrics yet: the skill has not written metrics files for this period',
  NOT_TRIAGED: 'no explore run triaged yet', LIVE_MINUTES_NOT_REPORTED: 'live minutes not reported',
};
export const unavailableText = (r) => UNAVAILABLE_TEXT[r.reason] ?? 'nothing to measure';

export const isTokens = (r) => String(r.metricId ?? '').startsWith('tokens.');
export const isTime = (r) => String(r.metricId ?? '').startsWith('time.');

// A time result's wall time (the records' elapsed seconds, waiting included), shown beside AI time (T43B).
export const wallText = (r) => (isTime(r) && Number.isFinite(r.wallMs) ? `Wall time ${duration(r.wallMs)}` : '');
// A duration in milliseconds (duration.per-run:areview) shows p50 / p90; a turnaround in days, median / p75.
const isMs = (r) => r.kind === 'duration' && r.unit === 'ms';

// The headline number of an ok/partial result: %, USD or compact tokens.
export const valueText = (r) => {
  if (isMs(r)) return duration(r.value);
  if (r.kind === 'duration') return days(r.value);
  if (r.kind !== 'ratio' && r.kind !== 'total') return pct(r.value);
  if (isTime(r)) return duration(r.value);
  return isTokens(r) ? compactCount(r.value) : usd(r.value);
};

// "$9.00 spent · 2 successes · 3 runs" (or "6,000 tokens · …", "2.0 h AI time · Wall time 10.0 h · …"). A per-run
// result has no success count (successes null), so it leaves that part out rather than reading "0 successes".
const amountFact = (r) => {
  if (isTime(r)) return [`${duration(r.activeMs ?? 0)} AI time`, wallText(r)].filter(Boolean).join(' · ');
  return isTokens(r) ? `${whole(r.tokens ?? 0)} tokens` : `${usd(r.spendUsd ?? 0)} spent`;
};

export const ratioFacts = (r) => [
  amountFact(r), r.successes === null ? '' : plural(r.successes ?? 0, 'success', 'successes'), plural(r.runs ?? 0, 'run'),
].filter(Boolean).join(' · ');

const unavailableCell = (r) => {
  const wall = wallText(r);
  return `<span class="note">— ${esc(unavailableText(r))}${wall ? ` · ${esc(wall)}` : ''}</span>`;
};

// "Show the N behind this" (SPEC-data-accuracy §4.5): N = hits + misses + pending; the left-out
// count is known only once /api/rows answers. A workflow-scoped rate (defect.precision on a function
// tab) gets none: /api/rows does not scope by workflow, so its groups would not add up to the tile.
// Only the function-tab tile (fnPanel.js) places it: a per-feature or per-group cell would open a
// dialog filtered by the page alone, so its groups would not add up to that cell.
// A hits-only rate (SPEC-unit-details §2.2, the server's unitsDisplay.mjs) lists only its hits, so
// N is k there, 0 included.
const HITS_ONLY = new Set(['verify.fallback', 'verify.not-testable', 'escape.rate']);
export const unitsLink = (r) => {
  const total = (r.n ?? 0) + (r.pending ?? 0);
  if (!r.metricId || r.workflow || !total) return '';
  const shown = HITS_ONLY.has(r.metricId) ? r.k ?? 0 : total;
  return `<button type="button" class="link-button units-link" data-units="${esc(r.metricId)}">Show the ${whole(shown)} behind this</button>`;
};

// "k / n · 2 pending · 1 suspended · 1 proposal only · 3 corrected" for a rate.
export const rateNote = (r) => {
  const pending = r.pending ? ` · ${r.pending} pending` : '';
  const suspended = r.suspended ? ` · ${r.suspended} suspended` : '';
  const proposals = r.proposalOnly ? ` · ${r.proposalOnly} proposal only` : '';
  const corrected = r.corrected ? ` · ${r.corrected} corrected` : '';
  return `${r.k} / ${r.n}${pending}${suspended}${proposals}${corrected}`;
};

const rateCell = (r) => {
  return `<b>${pct(r.value)}</b> <span class="note">${rateNote(r)}</span> ${partialBadge(r)}
    ${ciStrip(r.ci && { value: r.value, lower: r.ci.lower, upper: r.ci.upper })}<span class="note">${ciLabel(r.ci)}</span>`;
};

const tooFew = (r) => (r.tooFew ? ' · too few to compare' : '');
const msDurationCell = (r) => {
  const pending = r.pending ? ` · ${r.pending} pending` : '';
  return `<b>${esc(duration(r.p50))}</b> <span class="note">p50 · p90 ${esc(duration(r.p90))} · n ${r.n}${pending}${tooFew(r)}</span> ${partialBadge(r)}`;
};
const dayDurationCell = (r) => `<b>${esc(days(r.median))}</b> <span class="note">median · p75 ${esc(days(r.p75))} · n ${r.n}${tooFew(r)}</span> ${partialBadge(r)}`;

// A share of sums (formal.cost.model-share): the share and both USD sums, no k / n and no interval.
const shareCell = (r) => `<b>${pct(r.value)}</b> <span class="note">${esc(usd(r.share.part))} of ${esc(usd(r.share.whole))} · ${plural(r.n, 'run')}${r.pending ? ` · ${r.pending} pending` : ''}</span> ${partialBadge(r)}`;

// Compact form for tables: value, k/n, CI strip and badges.
export const resultCell = (r) => {
  if (!r) return '<span class="note">—</span>';
  if (r.state === 'later-stage') return `<span class="stage-tag">${esc(r.reason === 'STAGE_3' ? 'Stage 3' : r.reason)}</span>`;
  if (r.state === 'error') return errorChip(r);
  if (r.state === 'unavailable') return unavailableCell(r);
  if (TASK_METRICS.has(r.metricId) && r.value !== null) return `${taskCell(r)} ${partialBadge(r)}`;
  if (r.kind === 'count') return `<b>${r.count}</b> ${partialBadge(r)}`;
  if (r.kind === 'ratio') return `<b>${esc(valueText(r))}</b> <span class="note">${esc(ratioFacts(r))}</span> ${partialBadge(r)}`;
  if (r.kind === 'total') return `<b>${esc(valueText(r))}</b> <span class="note">${r.k} of ${plural(r.n, 'record')} reported</span> ${partialBadge(r)}`;
  if (r.kind === 'duration') return isMs(r) ? msDurationCell(r) : dayDurationCell(r);
  if (r.share && r.value !== null) return shareCell(r);
  return rateCell(r);
};

export const isNumeric = (r) => r && (r.state === 'ok' || r.state === 'partial') && (r.kind === 'count' || r.value !== null);
