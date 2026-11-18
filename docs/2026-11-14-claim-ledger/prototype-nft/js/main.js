// Prototype shell for SPEC-nft-authentic: Overview and New feature test tabs; per-table filters and
// sorts kept in the URL (?f=…&s=…).
import { clearTable, fromQuery, setFilter, toQuery } from './filters.js';
import { overviewPanel, newFeaturePanel } from './render/panels.js';
import { fromSortQuery, nextSort, toSortQuery } from './sorting.js';

const TABS = [{ id: 'overview', name: 'Overview' }, { id: 'new-feature-test', name: 'New feature test' }];

const tabFromHash = () => (TABS.some((t) => `#${t.id}` === location.hash) ? location.hash.slice(1) : 'overview');

const viewFromUrl = () => {
  const params = new URLSearchParams(location.search);
  return { filters: fromQuery(params.get('f')), sorts: fromSortQuery(params.get('s')) };
};

const writeUrl = (view) => {
  const params = new URLSearchParams();
  const f = toQuery(view.filters);
  const s = toSortQuery(view.sorts);
  if (f) params.set('f', f);
  if (s) params.set('s', s);
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
};

const renderTabs = (active) => {
  document.getElementById('tabs').innerHTML = TABS.map((t) =>
    `<a role="tab" href="#${t.id}" id="tab-${t.id}" aria-selected="${t.id === active}" aria-controls="panel" class="tab">${t.name}</a>`).join('');
};

const render = (view) => {
  const active = tabFromHash();
  renderTabs(active);
  const panel = document.getElementById('panel');
  panel.setAttribute('aria-labelledby', `tab-${active}`);
  panel.innerHTML = active === 'overview' ? overviewPanel() : newFeaturePanel(view);
};

const initTheme = (button) => {
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    button.setAttribute('aria-pressed', String(theme === 'light'));
    button.textContent = theme === 'light' ? 'Dark theme' : 'Light theme';
  };
  apply('dark');
  button.addEventListener('click', () => apply(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
};

// A click → the next view, or null when the click is not a table control.
const fromClick = (view, target) => {
  const clear = target.closest('[data-clear]');
  if (clear) return { ...view, filters: clearTable(view.filters, clear.dataset.clear) };
  const sort = target.closest('[data-sort-table]');
  if (sort) return { ...view, sorts: nextSort(view.sorts, sort.dataset.sortTable, sort.dataset.sortColumn) };
  return null;
};

const boot = () => {
  initTheme(document.getElementById('theme-toggle'));
  let view = viewFromUrl();
  const update = (next) => {
    view = next;
    writeUrl(view);
    render(view);
  };
  render(view);
  window.addEventListener('hashchange', () => render(view));
  document.body.addEventListener('change', (event) => {
    const el = event.target.closest('select[data-table]');
    if (el) update({ ...view, filters: setFilter(view.filters, el.dataset.table, el.dataset.column, el.value) });
  });
  document.body.addEventListener('click', (event) => {
    const next = fromClick(view, event.target);
    if (next) update(next);
  });
};

boot();
