// Prototype shell: function tabs (hash-routed); span, filters and refresh from controls.js.
// SAMPLE data only: the controls behave as specified, but the numbers do not recompute here.
import { applyCustom, applyPreset, renderChips, renderControls, stateFromUrl, urlFromState } from './controls.js';
import { automation } from './data/automation.js';
import { newFeature } from './data/newFeature.js';
import { rtt } from './data/rtt.js';
import { esc } from './format.js';
import { functionTab } from './render/functionTab.js';
import { overview } from './render/overview.js';
import { initTheme } from './theme.js';

const FUNCTIONS = [automation, rtt, newFeature];
const SHARED_ACROSS = { sessions: 1, usd: 6.2, note: 'qa-wdio-fix-jobs + qa-test-plan in one session' };
const TABS = [{ id: 'overview', name: 'Overview' }, ...FUNCTIONS.map(({ id, name }) => ({ id, name }))];
const REFRESH_MS = 1200;

const tabFromHash = () => (TABS.some((t) => `#${t.id}` === location.hash) ? location.hash.slice(1) : 'overview');

const renderTabs = (active) => {
  document.getElementById('tabs').innerHTML = TABS.map(
    (t) => `<a role="tab" href="#${t.id}" id="tab-${t.id}" aria-selected="${t.id === active}" aria-controls="panel" class="tab">${esc(t.name)}</a>`,
  ).join('');
};

const renderPanel = (active) => {
  const fn = FUNCTIONS.find((f) => f.id === active);
  const panel = document.getElementById('panel');
  panel.setAttribute('aria-labelledby', `tab-${active}`);
  panel.innerHTML = fn ? functionTab(fn) : overview(FUNCTIONS, SHARED_ACROSS);
};

const render = (state) => {
  history.replaceState(null, '', urlFromState(state, location.hash));
  const active = tabFromHash();
  renderTabs(active);
  renderPanel(active);
  renderControls(state);
  renderChips(state);
};

const fromClick = (state, target) => {
  if (target.dataset.range === 'custom') {
    document.getElementById('range-from').focus();
    return state;
  }
  if (target.dataset.range) return applyPreset(state, target.dataset.range);
  if (target.dataset.filterFeature) return { ...state, features: [...new Set([...state.features, target.dataset.filterFeature])] };
  if (target.dataset.removeFeature) return { ...state, features: state.features.filter((k) => k !== target.dataset.removeFeature) };
  return state;
};

const boot = () => {
  initTheme(document.getElementById('theme-toggle'));
  let state = stateFromUrl(location.search);
  const update = (next) => {
    if (next === state) return;
    state = next;
    render(state);
  };
  // Any action other than a rejected custom span clears the span error (the inputs reset too).
  const act = (next) => update(next === state ? next : { ...next, error: '' });
  render(state);
  window.addEventListener('hashchange', () => {
    state = { ...state, error: '' };
    render(state);
    window.scrollTo({ top: 0 });
  });
  document.body.addEventListener('click', (event) => {
    const target = event.target.closest('[data-range],[data-filter-feature],[data-remove-feature]');
    if (target) act(fromClick(state, target));
  });
  document.getElementById('range-form').addEventListener('submit', (event) => {
    event.preventDefault();
    update(applyCustom(state, document.getElementById('range-from').value.trim(), document.getElementById('range-to').value.trim()));
  });
  document.getElementById('refresh-now').addEventListener('click', () => {
    act({ ...state, refreshing: true });
    setTimeout(() => update({ ...state, refreshing: false, refreshedAt: `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC` }), REFRESH_MS);
  });
};

boot();
