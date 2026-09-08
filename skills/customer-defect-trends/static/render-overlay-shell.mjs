import { renderRefreshBanner } from './render-overlay-panels.mjs'

export function renderOverlayShell({
  queue, work, groupBy = true, refreshStatus = null, fullRefreshComplete = true,
}) {
  return `
    <a class="skip-link" href="#clerk-main">Skip to work pane</a>
    <header class="masthead clerk-masthead">
      <p class="eyebrow">Foundry overlay clerk</p>
      <h1>Overlay clerk</h1>
      <p class="lede">Queue-first stamp desk for Delivery surface, Capability, and RCA. Attention set first. Manager charts live on the other page.</p>
      <div class="seg" role="group" aria-label="Queue grouping">
        <button type="button" data-group="0" aria-pressed="${groupBy ? 'false' : 'true'}">Flat list</button>
        <button type="button" data-group="1" aria-pressed="${groupBy ? 'true' : 'false'}">Group by customer</button>
      </div>
    </header>
    ${renderRefreshBanner(refreshStatus, fullRefreshComplete)}
    <div class="clerk-bench clerk">
      ${queue}
      <main id="clerk-main" class="clerk-work">
        ${work}
      </main>
    </div>
  `
}
