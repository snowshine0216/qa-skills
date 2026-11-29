// Function tabs: loads /api/functions (Overview cards and every tab) plus the active tab's own
// lists, and renders them. DOM and network only here; the HTML builders are pure.
import { loadFunctionExtras, loadFunctions } from './api.js';
import { functionPanel, overviewCards, renderTabs, tabFromHash } from './render/fnPanel.js';
import { paintKeepingFolds } from './folds.js';

const $ = (id) => document.getElementById(id);

const showTab = (active) => {
  $('tabs').innerHTML = renderTabs(active);
  document.body.dataset.tab = active; // the Feature delivery tab hides the time span (styles/delivery.css)
  $('overview-panel').hidden = active !== 'overview';
  $('fn-panel').hidden = active === 'overview';
  $('fn-panel').setAttribute('aria-labelledby', `tab-${active}`);
};

// loaded: the previous { body } (reused when only the tab changes); tables: per-table filters and sorts.
// → { body, tab, extras }: what was loaded, so a filter or sort change repaints without a fetch.
export const renderFunctionView = async (filter, loaded = null, tables = {}) => {
  const active = tabFromHash(location.hash);
  showTab(active);
  const body = loaded?.body ?? await loadFunctions(filter);
  $('fn-cards').innerHTML = overviewCards(body.functions);
  if (active === 'overview') return { body, tab: active, extras: {} };
  const fn = body.functions.find((f) => f.id === active);
  $('fn-panel').innerHTML = functionPanel(fn, {}, tables);
  const extras = await loadFunctionExtras(active, filter);
  if (tabFromHash(location.hash) === active) paintKeepingFolds($('fn-panel'), functionPanel(fn, extras, tables)); // still the open tab
  return { body, tab: active, extras };
};

// A table filter or sort changed: repaint the open tab from what is loaded (no network); open folds stay open.
// openFolds: folds to open as well (a By pipeline Records button opens the records).
export const repaintFunctionPanel = (loaded, tables, openFolds = []) => {
  if (!loaded || loaded.tab === 'overview' || loaded.tab !== tabFromHash(location.hash)) return;
  const fn = loaded.body.functions.find((f) => f.id === loaded.tab);
  paintKeepingFolds($('fn-panel'), functionPanel(fn, loaded.extras, tables), openFolds);
};
