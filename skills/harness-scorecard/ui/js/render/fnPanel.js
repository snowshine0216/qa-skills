// One function tab, and the Overview cards (SPEC-by-function §1). Pure HTML from /api/functions.
import { esc, pct } from '../format.js';
import { costBlock, functionModels } from './fnCost.js';
import { countStrip } from './fnCounts.js';
import { aiDefectList } from './fnDefects.js';
import { escapeSection } from './fnEscapes.js';
import { HEADLINE, INTRO, LABELS, NOTES, SECTIONS, SUBTITLES, TABS, TURNAROUND_LABELS, workflowLabel } from './fnConfig.js';
import { featureSection, pipelineSection, untaggedList, verifiedSection } from './fnLists.js';
import { resultCell } from './result.js';

const labelOf = (r) => workflowLabel(r) ?? LABELS[r.metricId] ?? r.metricId;
const LOWER_IS_BETTER = new Set(['misclassified', 'review.unchecked-prod', 'fallback', 'fix.false-fix', 'fix.unauthorized', 'verify.fallback', 'escape.rate']);

const tile = (r) => `<article class="tile">
    <div class="tile-head"><span>${esc(r.metricId)}</span><span>${LOWER_IS_BETTER.has(r.metricId) ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(labelOf(r))}</h3>
    ${SUBTITLES[r.metricId] ? `<p class="tile-sub">${esc(SUBTITLES[r.metricId])}</p>` : ''}
    <div class="tile-value">${resultCell(r)}</div>
    ${NOTES[r.metricId] ? `<p class="note">${esc(NOTES[r.metricId])}</p>` : ''}
  </article>`;

// A list under a section: escapes come with /api/functions; the rest once the tab's own lists load.
const sectionList = (fn, list, extras) => {
  if (list === 'escapes') return escapeSection(fn.escapes);
  if (list === 'untagged') return extras.untagged ? untaggedList(extras.untagged) : '';
  return extras.aiDefects ? aiDefectList(list, extras.aiDefects) : '';
};

const section = (fn, byId, extras) => (s, i) => `
  <section class="section" aria-labelledby="h-${fn.id}-${i}">
    <div class="section-head"><h2 id="h-${fn.id}-${i}">${esc(s.title)}</h2><p>${esc(s.who)}</p></div>
    <div class="tile-grid">${s.ids.map((id) => byId.get(id)).filter(Boolean).map(tile).join('')}</div>
    ${(s.lists ?? []).map((list) => sectionList(fn, list, extras)).join('')}
  </section>`;

const BREAKDOWN = {
  'automation-review': (extras) => (extras.pipelines ? pipelineSection(extras.pipelines) : ''),
  'rtt-verify': (extras) => (extras.verified ? verifiedSection(extras.verified) : ''),
  'new-feature-test': (extras) => (extras.features ? featureSection(extras.features) : ''),
};

// extras: the tab's own lists (pipelines + untagged | verified | features), loaded per tab.
export const functionPanel = (fn, extras = {}) => {
  const byId = new Map(fn.metrics.map((r) => [r.metricId, r]))
  return `
  <section class="section intro"><p class="lead">${esc(INTRO[fn.id] ?? '')}</p>
    <p class="note">Rates count settled outcomes only; pending items are shown beside them, never as right or wrong.</p>
    ${countStrip(fn)}</section>
  ${SECTIONS[fn.id].map(section(fn, byId, extras)).join('')}
  ${costBlock(fn)}
  ${BREAKDOWN[fn.id](extras)}`;
};

// A card line: the rate and its k/n only; any other state keeps the full cell's wording.
const compact = (r) => (r.kind === 'rate' && (r.state === 'ok' || r.state === 'partial') && r.value !== null
  ? `<b>${esc(pct(r.value))} <small>${r.k}/${r.n}${r.state === 'partial' ? ' · partial' : ''}</small></b>`
  : resultCell(r));

const headline = (fn) => {
  const byId = new Map(fn.metrics.map((r) => [r.metricId, r]));
  return HEADLINE[fn.id].map((id) => byId.get(id)).filter(Boolean)
    .map((r) => `<li><span>${esc(labelOf(r))}</span>${compact(r)}</li>`).join('');
};

const card = (fn) => `<article class="fn-card">
    <header><h3>${esc(fn.name)}</h3><a class="fn-link" href="#${fn.id}">Open tab →</a></header>
    ${countStrip(fn)}
    <ul class="fn-headline">${headline(fn)}</ul>
    <dl class="fn-facts">
      <div><dt>Spend</dt><dd>${resultCell(fn.totals.cost)}</dd></div>
      <div><dt>AI active time</dt><dd>${resultCell(fn.totals.time)}</dd></div>
      <div><dt>${esc(TURNAROUND_LABELS[fn.turnaround[0]?.metricId] ?? 'Turnaround')}</dt><dd>${fn.turnaround[0] ? resultCell(fn.turnaround[0]) : '—'}</dd></div>
    </dl>
    <p class="fn-models">${functionModels(fn).map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join('') || '<span class="note">no model recorded</span>'}</p>
  </article>`;

export const overviewCards = (functions) => `<div class="fn-grid">${functions.map(card).join('')}</div>`;

export const renderTabs = (active) => TABS.map((t) =>
  `<a role="tab" href="#${t.id}" id="tab-${t.id}" aria-selected="${t.id === active}" aria-controls="fn-panel" class="tab">${esc(t.name)}</a>`).join('');

export const tabFromHash = (hash) => (TABS.some((t) => `#${t.id}` === hash) ? hash.slice(1) : 'overview');
