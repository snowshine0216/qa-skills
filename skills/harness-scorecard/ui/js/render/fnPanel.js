// One function tab, and the Overview cards (SPEC-by-function §1). Pure HTML from /api/functions.
import { esc, pct } from '../format.js';
import { costBlock, functionModels } from './fnCost.js';
import { costStepsSection } from './fnCostSteps.js';
import { countStrip } from './fnCounts.js';
import { deliveryCard, deliveryPanel } from './deliveryTab.js';
import { aiDefectList, aiDefectSection } from './fnDefects.js';
import { escapeSection } from './fnEscapes.js';
import { HEADLINE, INTRO, LABELS, NOTES, SECTIONS, SUBTITLES, TABS, TURNAROUND_LABELS, canonicalTabId, layoutOf, workflowLabel, RECORD_GROUPS } from './fnConfig.js';
import { featureSection } from './fnFeatures.js';
import { fixSection } from './fnFixes.js';
import { formalCard } from './formalCard.js';
import { formalBaseVisual } from './formalBase.js';
import { formalCostVisual } from './formalCost.js';
import { formalPbtVisual } from './formalPbt.js';
import { formalTlaVisual } from './formalTla.js';
import { formalHeatmapVisual } from './formalHeatmap.js';
import { formalRuleBoardVisual } from './formalRuleBoard.js';
import { formalStoryVisual } from './formalStory.js';
import { formalWalkListVisual } from './formalWalkList.js';
import { pipelineSection, untaggedList, verifiedSection } from './fnLists.js';
import { resultCell, unitsLink } from './result.js';
import { COST_COLUMN_METRICS, REVIEW_COLUMN_METRICS } from './fnPipelineConfig.js';
import { pipelineColumnsTable } from './fnPipelineColumns.js';
import { tcFailSection } from './fnTcFail.js';
import { verifyOwnersTable, verifyScopeNote } from './fnVerifyOwners.js';

const labelOf = (r) => workflowLabel(r) ?? LABELS[r.metricId] ?? r.metricId;
const LOWER_IS_BETTER = new Set(['fix.false-fix', 'fix.unauthorized', 'verify.fallback', 'escape.rate',
  'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback', 'areviewhand.blocked-by-scope', 'explore.live-minutes']);

// formal.base.backlog-open: the open count per surface (SPEC-scorecard-formal-tab §2).
const surfaceSplit = (bySurface) => Object.entries(bySurface).map(([surface, n]) => `${surface} ${n}`).join(' · ');

// A tile's extra line from its function (the coverage tile's scope, SPEC defect-verify-auto-mode B2).
const TILE_EXTRAS = Object.freeze({ 'verify.coverage': verifyScopeNote });
const tileExtra = (fn, r) => (TILE_EXTRAS[r.metricId] ? TILE_EXTRAS[r.metricId](fn) : '');

const tile = (fn) => (r) => `<article class="tile">
    <div class="tile-head"><span>${esc(r.metricId)}</span><span>${LOWER_IS_BETTER.has(r.metricId) ? '↓ lower is better' : ''}</span></div>
    <h3>${esc(labelOf(r))}</h3>
    ${SUBTITLES[r.metricId] ? `<p class="tile-sub">${esc(SUBTITLES[r.metricId])}</p>` : ''}
    <div class="tile-value">${resultCell(r)}</div>
    ${r.bySurface ? `<p class="note">${esc(surfaceSplit(r.bySurface))}</p>` : ''}
    ${NOTES[r.metricId] ? `<p class="note">${esc(NOTES[r.metricId])}</p>` : ''}
    ${tileExtra(fn, r)}
    ${r.kind === 'rate' && ['ok', 'partial'].includes(r.state) ? unitsLink(r) : ''}
  </article>`;

// A list under a section: escapes come with /api/functions; the rest once the tab's own lists load.
const sectionList = (fn, list, extras, tables) => {
  if (list === 'escapes') return escapeSection(fn.escapes, tables);
  if (list === 'fixes') return fixSection(fn.fixes, tables);
  if (list === 'verifyOwners') return verifyOwnersTable(fn, tables);
  if (list === 'untagged') return extras.untagged ? untaggedList(extras.untagged, tables) : '';
  return extras.aiDefects ? aiDefectList(list, extras.aiDefects, tables) : '';
};

// Formal verification: one visual per section (SPEC-scorecard-formal-tab §3, §4), or several (`visuals`, SPEC
// formal-integration S3).
const VISUALS = {
  tla: formalTlaVisual, pbt: formalPbtVisual, cost: formalCostVisual, base: formalBaseVisual,
  heatmap: formalHeatmapVisual, walks: formalWalkListVisual, rules: formalRuleBoardVisual, story: formalStoryVisual,
};
const visualOf = (fn, s) => (fn.formal ? (s.visuals ?? (s.visual ? [s.visual] : [])).map((v) => VISUALS[v](fn.formal)).join('') : '');
const tileGrid = (fn, s, byId) => (s.ids.length ? `<div class="tile-grid">${s.ids.map((id) => byId.get(id)).filter(Boolean).map(tile(fn)).join('')}</div>` : '');

const section = (fn, byId, extras, tables) => (s, i) => `
  <section class="section" aria-labelledby="h-${fn.id}-${i}">
    <div class="section-head"><h2 id="h-${fn.id}-${i}">${esc(s.title)}</h2><p>${esc(s.who)}</p></div>
    ${tileGrid(fn, s, byId)}
    ${visualOf(fn, s)}
    ${(s.lists ?? []).map((list) => sectionList(fn, list, extras, tables)).join('')}
  </section>`;

const BREAKDOWN = {
  'automation-review': (extras, tables) => [
    pipelineColumnsTable({ id: 'h-review-pipelines', title: 'Review metrics by pipeline', caption: 'The All pipelines value, then one column per pipeline, under the page filters.', ids: REVIEW_COLUMN_METRICS, data: extras.columns }),
    pipelineColumnsTable({ id: 'h-cost-pipelines', title: 'Cost, attempts and retries by pipeline', caption: 'Attempts per triaged case and the share of triage cost spent on retries come from the skill\'s task metrics.', ids: COST_COLUMN_METRICS, data: extras.columns }),
    tcFailSection(extras.tcFail, tables),
    extras.pipelines ? pipelineSection(extras.pipelines) : '',
  ].join(''),
  'automation-fix': () => '',
  // The AI-verified defects list last; Cost by defect → run → stage is "Tickets behind this" in the cost block
  // (SPEC defect-verify-auto-mode C4, C8).
  'defect-verify': (extras, tables) => (extras.verified ? verifiedSection(extras.verified, tables) : ''),
  // The by-feature table with each feature's rounds under its row (SPEC-nft-tab-layout L4) from /api/functions.
  'new-feature-test': (extras, tables, fn) => (extras.features ? featureSection(extras.features, tables, fn.featureRounds) : ''),
  'formal-verification': () => '',
};

// Formal verification shows its own cost (the "Where the extra goes" section), not the per-skill block.
const ownCost = (fn) => Boolean(fn.formal);

// The blocks a tab layout names (fnConfig.js layoutOf); ctx: { fn, byId, extras, tables }.
const BLOCKS = {
  sections: ({ fn, byId, extras, tables }) => SECTIONS[fn.id].map(section(fn, byId, extras, tables)).join(''),
  cost: ({ fn }) => (ownCost(fn) ? '' : costBlock(fn, { recordGroups: RECORD_GROUPS[fn.id] ?? null })),
  costSteps: ({ fn, tables }) => (fn.costSteps && !ownCost(fn) ? costStepsSection(fn, tables) : ''),
  breakdown: ({ fn, extras, tables }) => BREAKDOWN[fn.id](extras, tables, fn),
  newFeatureDefects: ({ extras, tables }) => (extras.aiDefects ? aiDefectSection('newFeature', extras.aiDefects, tables) : ''),
};
const oneSection = ({ fn, byId, extras, tables }, title) => {
  const i = SECTIONS[fn.id].findIndex((s) => s.title === title);
  return section(fn, byId, extras, tables)(SECTIONS[fn.id][i], i);
};
const block = (ctx) => (b) => (typeof b === 'string' ? BLOCKS[b](ctx) : oneSection(ctx, b.section));

// extras: the tab's own lists (pipelines + untagged | verified | features), loaded per tab.
// tables: { filters, sorts } per table id (SPEC-nft-authentic §4.8), from the page URL.
export const functionPanel = (fn, extras = {}, tables = {}) => {
  if (fn.id === 'feature-delivery') return deliveryPanel(fn, extras, tables); // SPEC-feature-delivery §6
  const ctx = { fn, byId: new Map(fn.metrics.map((r) => [r.metricId, r])), extras, tables };
  return `
  <section class="section intro"><p class="lead">${esc(INTRO[fn.id] ?? '')}</p>
    <p class="note">Rates count settled outcomes only; pending items are shown beside them, never as right or wrong.</p>
    ${countStrip(fn)}</section>
  ${layoutOf(fn.id).map(block(ctx)).join('\n  ')}`;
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

// Formal verification has its own card; a release-scoped function (Feature delivery) has no totals, so its own card without spend.
export const overviewCards = (functions) => `<div class="fn-grid">${functions.map((fn) => (fn.formal ? formalCard(fn) : fn.totals ? card(fn) : deliveryCard(fn))).join('')}</div>`;

export const renderTabs = (active) => TABS.map((t) =>
  `<a role="tab" href="#${t.id}" id="tab-${t.id}" aria-selected="${t.id === active}" aria-controls="fn-panel" class="tab">${esc(t.name)}</a>`).join('');

// An old tab id in the hash (a saved #rtt-verify link) opens its renamed tab (fnConfig.js TAB_ALIASES).
export const tabFromHash = (hash) => {
  const id = typeof hash === 'string' && hash.startsWith('#') ? canonicalTabId(hash.slice(1)) : '';
  return TABS.some((t) => t.id === id) ? id : 'overview';
};
