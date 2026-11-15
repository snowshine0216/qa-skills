// Renders one metric Result in any of its states. Missing data is never shown as 0%.
import { ciLabel, esc, pct } from '../format.js';
import { ciStrip } from './primitives.js';

const SOURCE_NAMES = {
  jira: 'Jira', github: 'GitHub', 'qa-test-plan': 'qa-test-plan runs', 'qa-test-run': 'qa-test-run runs',
  'qa-wdio-fix-jobs': 'qa-wdio-fix-jobs runs', 'qa-wdio-author': 'qa-wdio-author runs',
  'grok-summary-json': 'Review Bot summaries', 'grok-hand-report': 'hand reports', 'grok-fix-artifacts': 'Fix Bot artifacts',
};

const sourceOf = (reason) => (reason ?? '').split(':')[1] ?? '';

const errorText = (r) => {
  if ((r.reason ?? '').startsWith('SOURCE_NOT_COLLECTED')) {
    const source = sourceOf(r.reason);
    return `Not collected yet: ${SOURCE_NAMES[source] ?? source}`;
  }
  return `Couldn’t calculate: ${r.reason ?? 'unknown reason'}`;
};

// Plain-English reasons for the "partial" tooltip; details live in Data coverage.
const reasonText = (reason) => {
  const [code, value] = String(reason).split(':');
  if (code === 'SOURCE_PARTIAL') return `Some ${SOURCE_NAMES[value] ?? value} could not be fully read`;
  if (code === 'QUARANTINED') return `${value} unreadable item(s) set aside`;
  if (code === 'OPTIONAL_SOURCE_NOT_COLLECTED') return `${SOURCE_NAMES[value] ?? value} not collected yet`;
  return reason;
};

const partialBadge = (r) =>
  r.state === 'partial'
    ? `<span class="chip chip-block" title="${esc([...(r.reasons ?? []).map(reasonText), 'See Data coverage for the files.'].join('\n'))}">partial</span>`
    : '';

// Compact form for tables: value, k/n, CI strip and badges.
export const resultCell = (r) => {
  if (!r) return '<span class="note">—</span>';
  if (r.state === 'later-stage') return `<span class="stage-tag">${esc(r.reason === 'STAGE_3' ? 'Stage 3' : r.reason)}</span>`;
  // An expected gap (source not collected yet) is neutral; a real calculation failure is red.
  if (r.state === 'error') return `<span class="chip ${(r.reason ?? '').startsWith('SOURCE_NOT_COLLECTED') ? 'chip-pending' : 'chip-fail'}">${esc(errorText(r))}</span>`;
  if (r.state === 'unavailable') return '<span class="note">— nothing to measure</span>';
  if (r.kind === 'count') return `<b>${r.count}</b> ${partialBadge(r)}`;
  const pending = r.pending ? ` · ${r.pending} pending` : '';
  const corrected = r.corrected ? ` · ${r.corrected} corrected` : '';
  return `<b>${pct(r.value)}</b> <span class="note">${r.k} / ${r.n}${pending}${corrected}</span> ${partialBadge(r)}
    ${ciStrip(r.ci && { value: r.value, lower: r.ci.lower, upper: r.ci.upper })}<span class="note">${ciLabel(r.ci)}</span>`;
};

export const isNumeric = (r) => r && (r.state === 'ok' || r.state === 'partial') && (r.kind === 'count' || r.value !== null);
