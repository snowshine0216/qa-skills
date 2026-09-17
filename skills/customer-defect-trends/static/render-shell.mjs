import { escapeHtml } from './escape.mjs'

const splitButton = (split, value, label) =>
  `<button type="button" data-split-choice="${value}" aria-pressed="${split === value}">${escapeHtml(label)}</button>`

export function renderSplit(split) {
  return `
    <div class="split" data-split role="group" aria-label="Chart split">
      ${splitButton(split, 'escalated', 'Escalated vs not')}
      ${splitButton(split, 'regression', 'Regression vs not')}
    </div>
  `
}

export function renderShell({
  strip, health = '', split, ranks = '', releases = '', rca = '', metrics = '', features = '',
  findings = '', prevention = '', drawer = '', navigation = '', alert = '', main = null,
  view = 'statistics',
}) {
  const body = main ?? `${ranks}${releases}${rca}${metrics}${features}${findings}${prevention}`
  const census = view !== 'investigation'
  return `
    <div data-page="manager" data-view="${escapeHtml(view)}">
      <a class="skip-link" href="#main">Skip to content</a>
      <header class="masthead">
        ${navigation}
        <p class="eyebrow">Night-shift foundry ledger</p>
        <h1>Customer Defect Trends</h1>
        ${census ? '<p class="lede">Full Customer Defect population — open and Done, every Defect Release.</p>' : ''}
        ${census ? strip : ''}
        ${census ? health : ''}
        ${view === 'statistics' ? renderSplit(split) : ''}
        ${alert}
      </header>
      <main id="main">
        ${body}
      </main>
      ${drawer}
    </div>
  `
}
