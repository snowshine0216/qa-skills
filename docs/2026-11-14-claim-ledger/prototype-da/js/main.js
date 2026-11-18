// Prototype shell for SPEC-data-accuracy: one panel, a units dialog and an evidence dialog.
// Page numbers per table are kept in the URL (?tp=defects:2,…) so a reload keeps them.
import { recallUnits } from './data/recallUnits.js';
import { issues } from './data/issues.js';
import { defectRows } from './data/defectRows.js';
import { bundles } from './data/bundles.js';
import { buildMetrics } from './metrics.js';
import { newFeaturePanel } from './render/panel.js';
import { unitsDialog } from './render/units.js';
import { defectEvidence, findingEvidence, viewerNote } from './render/evidence.js';

const metrics = buildMetrics({ recallUnits, issues });

const pagesFromUrl = () => Object.fromEntries((new URLSearchParams(location.search).get('tp') ?? '')
  .split(',').filter(Boolean).map((p) => p.split(':')).filter(([, n]) => Number(n) > 0).map(([id, n]) => [id, Number(n)]));

const writePages = (pages) => {
  const tp = Object.entries(pages).filter(([, n]) => n > 1).map(([id, n]) => `${id}:${n}`).join(',');
  history.replaceState(null, '', `${location.pathname}${tp ? `?tp=${tp}` : ''}`);
};

const state = { pages: pagesFromUrl(), openMetric: null };

const renderPanel = () => {
  document.getElementById('panel').innerHTML = newFeaturePanel({ metrics, defectRows, bundles, issues, pages: state.pages });
};

const renderUnits = () => {
  const metric = metrics.find((m) => m.id === state.openMetric);
  if (metric) document.getElementById('units-dialog').innerHTML = unitsDialog(metric, metric.units, state.pages);
};

const openDialog = (id, html) => {
  const dialog = document.getElementById(id);
  if (html !== undefined) dialog.innerHTML = html;
  if (!dialog.open) dialog.showModal();
};

const evidenceHtml = (id) => {
  if (bundles[id]) return defectEvidence(bundles[id]);
  const issue = issues.find((i) => i.id === id);
  if (issue) return findingEvidence(issue);
  return `<header class="dialog-head"><h2 id="evidence-title">${id}</h2><button type="button" class="ghost-button" data-close>Close</button></header>
    <p class="note">The prototype carries evidence for BCFR-6572, BCIN-10464, BCIN-10864 and every run issue. The real build has it for every defect.</p>`;
};

const onClick = (event) => {
  const t = event.target;
  const page = t.closest('[data-page-table]');
  if (page) {
    state.pages = { ...state.pages, [page.dataset.pageTable]: Number(page.dataset.page) };
    writePages(state.pages);
    return page.closest('dialog') ? renderUnits() : renderPanel();
  }
  const units = t.closest('[data-units]');
  if (units) { state.openMetric = units.dataset.units; renderUnits(); return openDialog('units-dialog'); }
  const evidence = t.closest('[data-evidence]');
  if (evidence) return openDialog('evidence-dialog', evidenceHtml(evidence.dataset.evidence));
  const open = t.closest('[data-open]');
  if (open) return open.insertAdjacentHTML('afterend', viewerNote(open.dataset.open));
  const copy = t.closest('[data-copy]');
  if (copy) { navigator.clipboard?.writeText(copy.dataset.copy).catch(() => {}); copy.textContent = 'Copied'; return undefined; }
  const close = t.closest('[data-close]');
  if (close) close.closest('dialog').close();
  return undefined;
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

initTheme(document.getElementById('theme-toggle'));
renderPanel();
document.body.addEventListener('click', onClick);
