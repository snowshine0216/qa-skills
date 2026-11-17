// Function tabs: loads /api/functions (Overview cards and every tab) plus the active tab's own
// lists, and renders them. DOM and network only here; the HTML builders are pure.
import { loadFunctionExtras, loadFunctions } from './api.js';
import { functionPanel, overviewCards, renderTabs, tabFromHash } from './render/fnPanel.js';

const $ = (id) => document.getElementById(id);

const showTab = (active) => {
  $('tabs').innerHTML = renderTabs(active);
  $('overview-panel').hidden = active !== 'overview';
  $('fn-panel').hidden = active === 'overview';
  $('fn-panel').setAttribute('aria-labelledby', `tab-${active}`);
};

// → the loaded functions body, reused when only the tab changes.
export const renderFunctionView = async (filter, functionsBody = null) => {
  const active = tabFromHash(location.hash);
  showTab(active);
  const body = functionsBody ?? await loadFunctions(filter);
  $('fn-cards').innerHTML = overviewCards(body.functions);
  if (active === 'overview') return body;
  const fn = body.functions.find((f) => f.id === active);
  $('fn-panel').innerHTML = functionPanel(fn);
  const extras = await loadFunctionExtras(active, filter);
  if (tabFromHash(location.hash) === active) $('fn-panel').innerHTML = functionPanel(fn, extras); // still the open tab
  return body;
};
