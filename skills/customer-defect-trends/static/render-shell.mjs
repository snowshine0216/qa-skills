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

export function renderShell({ strip, split, ranks, releases, rca, drawer }) {
  return `
    <div data-page="manager">
      <a class="skip-link" href="#main">Skip to content</a>
      <header class="masthead">
        <p class="eyebrow">Night-shift foundry ledger</p>
        <h1>Customer Defect Trends</h1>
        <p class="lede">Full Customer Defect population — open and Done, every Defect Release.</p>
        ${strip}
        ${renderSplit(split)}
      </header>
      <main id="main">
        ${ranks}
        ${releases}
        ${rca}
      </main>
      ${drawer}
    </div>
  `
}
