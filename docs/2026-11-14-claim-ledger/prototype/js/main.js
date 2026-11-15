// Entry point: the only module touching the DOM, URL and storage. It holds one immutable
// state object; every interaction derives a new state, writes the URL and re-renders.
import { buildSampleLedger } from './data/ledger.js';
import { COVERAGE, REFRESH, SNAPSHOT_DATE } from './data/catalog.js';
import { METRICS, metricById } from './model/registry.js';
import { breakdown, DIM_LABELS, statOf } from './model/aggregate.js';
import { modelMix } from './model/panels.js';
import { activeDimFilters, DIM_FILTERS, filterLedger, resolveRange, searchFromState, stateFromSearch } from './model/filters.js';
import { renderTiles } from './render/tiles.js';
import { tileFacts } from './render/tile-facts.js';
import { renderPipeline } from './render/pipeline.js';
import { renderFix } from './render/fix.js';
import { renderModels, renderSkills, SKILL_ROWS } from './render/skills.js';
import { renderBreakdown } from './render/breakdown.js';
import { drillRows, renderCoverage, renderDrilldown } from './render/drilldown.js';
import { renderChips, renderFreshness } from './render/controls.js';
import { initTheme } from './theme.js';

const LEDGER = buildSampleLedger();
const TILE_GROUPS = { pipeline: ['Grok pipeline', 'Script fix'], skill: ['Skill calls', 'Script fix'] };
const $ = (id) => document.getElementById(id);
const unitsOf = (metric, filtered) => metric.units(filtered, SNAPSHOT_DATE);

const headlineTiles = (state, filtered) =>
  METRICS.filter((m) => m.headline && (state.tab === 'all' || TILE_GROUPS[state.tab].includes(m.group))).map((metric) => ({
    metric,
    stat: statOf(metric, unitsOf(metric, filtered)),
    facts: tileFacts(metric.id, filtered),
  }));

const skillRows = (filtered) =>
  SKILL_ROWS.map((row) => {
    const metric = metricById(row.metric);
    const units = unitsOf(metric, filtered);
    return { ...row, metric, units, stat: statOf(metric, units) };
  });

const syncBreakdownControls = (metric, dim) => {
  [...$('bd-dim').options].forEach((option) => {
    option.disabled = !metric.dims.includes(option.value);
  });
  $('bd-metric').value = metric.id;
  $('bd-dim').value = dim;
};

const renderBreakdownSection = (state, filtered) => {
  const metric = metricById(state.bdMetric);
  const dim = metric.dims.includes(state.bdDim) ? state.bdDim : metric.dims[0];
  syncBreakdownControls(metric, dim);
  $('breakdown').innerHTML = renderBreakdown(metric, dim, breakdown(metric, unitsOf(metric, filtered), dim));
};

const syncControls = (state, range) => {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === state.tab)));
  document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === state.range)));
  $('range-from').value = range.from;
  $('range-to').value = range.to;
  $('range-error').textContent = range.error;
  $('chips').innerHTML = renderChips(range, activeDimFilters(state));
  document.querySelectorAll('[data-workflow]').forEach((s) => {
    s.hidden = state.tab !== 'all' && s.dataset.workflow !== state.tab && s.dataset.workflow !== 'both';
  });
};

const render = (state) => {
  const range = resolveRange(state);
  const filtered = filterLedger(LEDGER, state, range);
  syncControls(state, range);
  $('tiles').innerHTML = renderTiles(headlineTiles(state, filtered));
  $('pipeline').innerHTML = renderPipeline(filtered);
  $('fix').innerHTML = renderFix(filtered);
  $('skills').innerHTML = renderSkills(skillRows(filtered));
  $('models').innerHTML = renderModels(modelMix(filtered));
  renderBreakdownSection(state, filtered);
  $('drilldown').innerHTML = renderDrilldown(drillRows(filtered.tcs, { tone: state.ddTone, query: state.ddQuery }));
};

const createApp = () => {
  let current = stateFromSearch(location.search); // the single mutable reference, owned here
  const update = (patch) => {
    current = Object.freeze({ ...current, ...patch });
    history.replaceState(null, '', `${location.pathname}${searchFromState(current)}`);
    render(current);
  };
  return { update, get: () => current };
};

const fillStaticControls = () => {
  $('bd-metric').innerHTML = METRICS.map((m) => `<option value="${m.id}">${m.title}${m.kind === 'count' ? ' (count)' : ''}</option>`).join('');
  $('bd-dim').innerHTML = Object.entries(DIM_LABELS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('freshness').innerHTML = renderFreshness(REFRESH);
  $('coverage').innerHTML = renderCoverage(COVERAGE);
};

const bindEvents = (app) => {
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => app.update({ tab: b.dataset.tab })));
  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => app.update({ range: b.dataset.range })));
  $('range-from').addEventListener('change', (e) => app.update({ range: 'custom', from: e.target.value, to: $('range-to').value }));
  $('range-to').addEventListener('change', (e) => app.update({ range: 'custom', from: $('range-from').value, to: e.target.value }));
  $('bd-metric').addEventListener('change', (e) => app.update({ bdMetric: e.target.value }));
  $('bd-dim').addEventListener('change', (e) => app.update({ bdDim: e.target.value }));
  $('dd-tone').addEventListener('change', (e) => app.update({ ddTone: e.target.value }));
  $('dd-query').addEventListener('input', (e) => app.update({ ddQuery: e.target.value }));
  document.body.addEventListener('click', (e) => {
    const add = e.target.closest('[data-filter-dim]');
    const clear = e.target.closest('[data-clear-dim]');
    if (add) app.update({ [add.dataset.filterDim]: add.dataset.filterValue });
    if (clear) app.update(clear.dataset.clearDim === '*' ? Object.fromEntries(DIM_FILTERS.map((d) => [d, ''])) : { [clear.dataset.clearDim]: '' });
  });
};

try {
  initTheme($('theme-toggle'));
  fillStaticControls();
  const app = createApp();
  bindEvents(app);
  $('dd-tone').value = app.get().ddTone;
  render(app.get());
} catch (error) {
  $('load-error').hidden = false;
  $('load-error').textContent = `The dashboard could not render: ${error.message}`;
}
