export function renderOverlayShell({ queue, work }) {
  return `
    <a class="skip-link" href="#clerk-main">Skip to work pane</a>
    <header class="masthead clerk-masthead">
      <p class="eyebrow">Foundry overlay clerk</p>
      <h1>Overlay clerk</h1>
      <p class="lede">Queue-first stamp desk for Delivery surface, Capability, and RCA. Attention set first. Manager charts live on the other page.</p>
    </header>
    <div class="clerk-bench">
      ${queue}
      <main id="clerk-main" class="clerk-work">
        ${work}
      </main>
    </div>
  `
}
