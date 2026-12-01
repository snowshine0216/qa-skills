// Entry point: the only module touching the DOM, URL and network. One immutable state object;
// every interaction derives a new state, writes the URL and re-renders from the server's data.
import { answer, fetchAccess, loadAll, loadBreakdown, loadByModel, refresh, answerAll } from './api.js';
import { esc } from './format.js';
import { readOnlyNote } from './render/readOnly.js';
import { activeDimFilters, DIM_FILTERS, filterFromState, PRESETS, stateFromSearch, urlFor, withPageReset } from './state.js';
import { renderScorecard, GUARDRAILS } from './render/scorecard.js';
import { renderTiles } from './render/tiles.js';
import { renderPipeline } from './render/pipeline.js';
import { renderFix } from './render/fix.js';
import { DIM_LABELS, metricOptions, renderBreakdown } from './render/breakdown.js';
import { modelMetricIds, modelRows, renderByModel, skillOptions, validSkill } from './render/byModel.js';
import { renderSharedSessions, sharedSessions } from './render/cost.js';
import { filterTcs, renderCoverage, renderDrilldown } from './render/drilldown.js';
import { renderChips, renderFreshness } from './render/controls.js';
import { renderQueue } from './render/queue.js';
import { initTheme } from './theme.js';
import { createRefreshProgress } from './refreshProgressController.js';
import { renderFunctionView, repaintFunctionPanel } from './fnView.js';
import { clearPatch, filterPatch, pagePatch, sortPatch, tablesOf } from './tableState.js';
import { bindEvidence } from './evidenceController.js';
import { bindRunCost } from './runCostController.js';
import { bindDefectVerifyFilter } from './defectVerifyFilterController.js';
import { bindUnits } from './unitsController.js';
import { bindDeliveryReleases } from './deliveryReleasesController.js';
import { bindDeliverySample } from './deliverySampleController.js';

const $ = (id) => document.getElementById(id);
let current = stateFromSearch(location.search); // the single mutable reference, owned here
let cache = null;
let functionsView = null; // the loaded function tab: { body, tab, extras }

const setStatus = (text, isError = false) => {
  $('load-status').textContent = text;
  $('load-status').classList.toggle('range-error', isError);
};

const renderBreakdownSection = (breakdown) => {
  const metrics = cache.results.results.map((r) => r.metricId);
  $('bd-metric').innerHTML = metricOptions(metrics);
  $('bd-dim').innerHTML = Object.entries(DIM_LABELS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('bd-metric').value = current.bdMetric;
  $('bd-dim').value = current.bdDim;
  $('breakdown').innerHTML = renderBreakdown(breakdown);
};

const renderByModelSection = (groups) => {
  const skill = validSkill(current.bmSkill);
  $('bm-skill').value = skill;
  $('by-model').innerHTML = renderByModel(skill, modelRows(groups));
};

const renderAll = (filter) => {
  const { results, tcs, coverage, breakdown, queue, byModel } = cache;
  $('queue').innerHTML = renderQueue(queue.items);
  $('queue-count').textContent = queue.items.length ? `(${queue.items.length})` : '';
  const summary = coverage.sources.find((s) => s.sourceId === 'areview-summary');
  $('freshness').innerHTML = renderFreshness(coverage.freshness);
  $('platform-versions').innerHTML = (results.meta?.knownPlatformVersions ?? []).map((v) => `<option value="${esc(v)}"></option>`).join('');
  $('scorecard').innerHTML = renderScorecard(results.results);
  $('tiles').innerHTML = renderTiles(GUARDRAILS, results.results);
  $('pipeline').innerHTML = renderPipeline(tcs.tcs, summary?.dayCounts ?? [], filter);
  $('fix').innerHTML = renderFix(tcs.tcs);
  $('drilldown').innerHTML = renderDrilldown(filterTcs(tcs.tcs, current.ddQuery));
  $('coverage').innerHTML = renderCoverage(coverage) + renderSharedSessions(sharedSessions(results.results));
  renderBreakdownSection(breakdown);
  renderByModelSection(byModel);
  const violations = results.violations ?? [];
  $('violations').hidden = violations.length === 0;
  $('violations').textContent = violations.length ? `Check failed: ${violations.map((v) => v.name).join(', ')} — affected tiles show “Couldn’t calculate”.` : '';
};

const syncControls = (filter, error) => {
  document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === current.range)));
  $('range-from').value = filter.from ?? current.from ?? '';
  $('range-to').value = filter.to ?? current.to ?? '';
  $('range-error').textContent = error;
  $('platform-version').value = current.platformVersion;
  $('chips').innerHTML = renderChips(filter, activeDimFilters(current));
};

const reload = async () => {
  const { filter, error } = filterFromState(current);
  syncControls(filter, error);
  setStatus('Loading…');
  try {
    const [all, byModel] = await Promise.all([
      loadAll(filter, { metric: current.bdMetric, dim: current.bdDim }),
      loadByModel(filter, modelMetricIds(validSkill(current.bmSkill))),
    ]);
    cache = { ...all, byModel };
    renderAll(filter);
    functionsView = await renderFunctionView(filter, null, tablesOf(current));
    setStatus('');
  } catch (e) {
    setStatus(`Could not load data: ${e.message}`, true);
  }
};

const update = (patch, { refetch = true } = {}) => {
  current = Object.freeze({ ...current, ...withPageReset(current, patch) });
  // The hash is the open tab: a filter or span change keeps it (SPEC-by-function §1).
  history.replaceState(null, '', urlFor(location.pathname, current, location.hash));
  return refetch ? reload() : null;
};

const onBreakdownChange = async (patch) => {
  update(patch, { refetch: false });
  try {
    $('breakdown').innerHTML = renderBreakdown(await loadBreakdown(filterFromState(current).filter, { metric: current.bdMetric, dim: current.bdDim }));
  } catch (e) { setStatus(`Could not load the breakdown: ${e.message}`, true); }
};

const onByModelChange = async (skill, { scroll = false } = {}) => {
  update({ bmSkill: validSkill(skill) }, { refetch: false });
  if (scroll) $('h-by-model').scrollIntoView({ block: 'start' });
  try {
    renderByModelSection(await loadByModel(filterFromState(current).filter, modelMetricIds(current.bmSkill)));
  } catch (e) { setStatus(`Could not load the model comparison: ${e.message}`, true); }
};

// A table filter, sort, clear or page (SPEC-nft-authentic §4.8, SPEC-data-accuracy §4.6): URL state,
// repaint, focus back on the control (the first selector that matches). The patches reset the page.
const onTableChange = (patch, focusSelectors, openFolds = []) => {
  update(patch, { refetch: false });
  repaintFunctionPanel(functionsView, tablesOf(current), openFolds);
  [focusSelectors].flat().map((s) => document.querySelector(s)).find(Boolean)?.focus();
};

// The Feature delivery release picker (SPEC-feature-delivery §6): URL state, then the tab's own data again.
const onReleaseChange = async (select) => {
  update({ release: select.value }, { refetch: false });
  try {
    functionsView = await renderFunctionView(filterFromState(current).filter, functionsView, tablesOf(current));
    document.querySelector('select[data-delivery-release]')?.focus();
  } catch (e) { setStatus(`Could not load the release: ${e.message}`, true); }
};

// Prev / Next: focus stays on the same button, or the other one once it is disabled.
const pageClick = (button) => {
  const { pageTable, page, pageDir } = button.dataset;
  const table = `[data-page-table="${CSS.escape(pageTable)}"]`;
  onTableChange(pagePatch(current, pageTable, Number(page)), [`${table}[data-page-dir="${CSS.escape(pageDir)}"]:not([disabled])`, `${table}:not([disabled])`]);
};

const tableClick = (target) => {
  const page = target.closest('[data-page-table]');
  if (page) { pageClick(page); return true; }
  const sort = target.closest('[data-sort-table]');
  if (sort) {
    const { sortTable, sortColumn } = sort.dataset;
    onTableChange(sortPatch(current, sortTable, sortColumn), `[data-sort-table="${CSS.escape(sortTable)}"][data-sort-column="${CSS.escape(sortColumn)}"]`);
    return true;
  }
  // A By pipeline "Records" button: filter the records table to its pipeline and open the records fold.
  const set = target.closest('[data-set-filter]');
  if (set) {
    const { setFilter, column, value, openFold } = set.dataset;
    onTableChange(filterPatch(current, setFilter, column, value), `select[data-table="${CSS.escape(setFilter)}"][data-column="${CSS.escape(column)}"]`, [openFold].filter(Boolean));
    return true;
  }
  const clear = target.closest('[data-clear-table]');
  if (!clear) return false;
  onTableChange(clearPatch(current, clear.dataset.clearTable), `[data-clear-table="${CSS.escape(clear.dataset.clearTable)}"]`);
  return true;
};

// The panel under Refresh: a collect started here, by the schedule or in a terminal is shown while it runs.
// When one this page watched but did not start ends, the page reloads its data (an error or stale end stays
// in the panel, and the rows it did write are reloaded too).
const progress = createRefreshProgress($('refresh-progress'), {
  onFinished: async (last) => {
    if (last.state === 'done') setStatus(`Refreshed in ${Math.round(last.seconds ?? 0)}s.`);
    await reload();
  },
});

const onRefresh = async () => {
  const button = $('refresh');
  button.disabled = true;
  button.textContent = 'Refreshing…';
  progress.start(true);
  try {
    const { status, body } = await refresh();
    if (status === 409) { setStatus('A refresh is already running — showing its progress.'); progress.start(false); return; }
    progress.stop();
    progress.clear();
    if (status !== 200) setStatus(`Refresh failed: ${body.error ?? status}`, true);
    else await reload();
  } finally {
    button.disabled = false;
    button.textContent = 'Refresh now';
  }
};

const onAnswer = async (button) => {
  const itemId = button.dataset.item;
  const box = document.querySelector(`[data-reason-for="${CSS.escape(itemId)}"]`);
  const reason = box?.value.trim() ?? '';
  // A card without a reason box records nothing (Retry), so it needs no reason.
  if (box && !reason) { $('queue-status').textContent = 'Add a reason first.'; box.focus(); return; }
  // "Another key" on a match card sends the typed key as `other:<KEY>`; the server validates it.
  const keyBox = button.dataset.answerInput ? document.querySelector(`[data-key-for="${CSS.escape(button.dataset.answerInput)}"]`) : null;
  const typedKey = keyBox?.value.trim().toUpperCase() ?? '';
  if (keyBox && !typedKey) { $('queue-status').textContent = 'Type a Jira key first.'; keyBox.focus(); return; }
  button.disabled = true;
  const { status, body } = await answer(itemId, keyBox ? `other:${typedKey}` : button.dataset.answer, reason);
  $('queue-status').textContent = status === 200 ? 'Saved as a correction.' : `Could not save: ${body.error ?? status}`;
  if (status === 200) await reload(); else button.disabled = false;
};

const onAnswerAll = async (button) => {
  const group = button.dataset.bulkGroup;
  const box = document.querySelector(`[data-reason-for="group:${CSS.escape(group)}"]`);
  const reason = box?.value.trim() ?? '';
  if (!reason) { $('queue-status').textContent = 'Add a reason for the whole day first.'; box?.focus(); return; }
  const itemIds = [...document.querySelectorAll(`[data-group="${CSS.escape(group)}"] [data-item-id]`)].map((li) => li.dataset.itemId);
  button.disabled = true;
  const { status, body } = await answerAll(itemIds, button.dataset.bulkAnswer, reason);
  $('queue-status').textContent = status === 200 ? `Saved ${itemIds.length} answers as corrections.` : `Could not save: ${body.error ?? status}`;
  if (status === 200) await reload(); else button.disabled = false;
};

const bindEvents = () => {
  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => update({ range: b.dataset.range })));
  $('range-from').addEventListener('change', (e) => update({ range: 'custom', from: e.target.value, to: $('range-to').value }));
  $('range-to').addEventListener('change', (e) => update({ range: 'custom', from: $('range-from').value, to: e.target.value }));
  $('platform-version').addEventListener('change', (e) => update({ platformVersion: e.target.value.trim() }));
  $('bd-metric').addEventListener('change', (e) => onBreakdownChange({ bdMetric: e.target.value }));
  $('bd-dim').addEventListener('change', (e) => onBreakdownChange({ bdDim: e.target.value }));
  $('bm-skill').addEventListener('change', (e) => onByModelChange(e.target.value));
  $('dd-query').addEventListener('input', (e) => { update({ ddQuery: e.target.value }, { refetch: false }); if (cache) $('drilldown').innerHTML = renderDrilldown(filterTcs(cache.tcs.tcs, current.ddQuery)); });
  $('refresh').addEventListener('click', onRefresh);
  window.addEventListener('hashchange', async () => {
    try {
      functionsView = await renderFunctionView(filterFromState(current).filter, functionsView, tablesOf(current));
      window.scrollTo({ top: 0 });
    } catch (e) { setStatus(`Could not load the tab: ${e.message}`, true); }
  });
  document.body.addEventListener('change', (e) => {
    const release = e.target.closest('select[data-delivery-release]');
    if (release) { onReleaseChange(release); return; }
    const select = e.target.closest('select[data-table]');
    if (!select) return;
    const { table, column } = select.dataset;
    onTableChange(filterPatch(current, table, column, select.value), `select[data-table="${CSS.escape(table)}"][data-column="${CSS.escape(column)}"]`);
  });
  document.body.addEventListener('click', (e) => {
    if (tableClick(e.target)) return;
    const answerButton = e.target.closest('[data-answer]');
    if (answerButton) { onAnswer(answerButton); return; }
    const bulkButton = e.target.closest('[data-bulk-answer]');
    if (bulkButton) { onAnswerAll(bulkButton); return; }
    const byModel = e.target.closest('[data-by-model]');
    if (byModel) { onByModelChange(byModel.dataset.byModel, { scroll: true }); return; }
    const add = e.target.closest('[data-filter-dim]');
    const clear = e.target.closest('[data-clear-dim]');
    if (add) update({ [add.dataset.filterDim]: add.dataset.filterValue });
    if (clear) update(clear.dataset.clearDim === '*' ? Object.fromEntries(DIM_FILTERS.map((d) => [d, ''])) : { [clear.dataset.clearDim]: '' });
  });
};

// A LAN viewer of `serve --public` gets a read-only page; the server refuses its writes anyway.
const applyAccess = async () => {
  const note = readOnlyNote(await fetchAccess().catch(() => null));
  if (!note) return;
  document.body.dataset.readOnly = 'true';
  $('read-only-note').textContent = note;
  $('read-only-note').hidden = false;
};

initTheme($('theme-toggle'));
progress.check();
$('range-buttons').innerHTML = PRESETS.map((p) => `<button type="button" class="bar-button" data-range="${p.id}">${p.label}</button>`).join('');
$('bm-skill').innerHTML = skillOptions();
$('dd-query').value = current.ddQuery;
bindEvents();
bindEvidence();
bindRunCost();
bindDefectVerifyFilter();
bindUnits(() => filterFromState(current).filter);
// The Releases panel: after an add, remove or sync, the tab (and its Overview card) reload.
bindDeliveryReleases(async () => { functionsView = await renderFunctionView(filterFromState(current).filter, null, tablesOf(current)); });
// "Check a sample": a drawn sample reloads the whole page, so its cards appear in Needs your input.
bindDeliverySample(reload);
applyAccess();
reload();
