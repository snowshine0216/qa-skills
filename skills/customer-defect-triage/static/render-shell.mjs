const escape = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

export const optionHtml = (value, label, selected) =>
  `<option value="${escape(value)}"${selected ? ' selected' : ''}>${escape(label)}</option>`

export const renderShell = ({ view, operators, operator, freshness, live }) => `
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="masthead">
    <div class="masthead-brand">
      <p class="eyebrow">Operations console</p>
      <h1>Customer Defect Triage</h1>
      <p class="freshness">Jira freshness ${escape(freshness ?? 'unknown')}</p>
    </div>
    <label class="operator">
      <span>Recorded operator</span>
      <select id="recorded-operator" name="recorded-operator" aria-label="Recorded operator">
        <option value="">Select operator</option>
        ${(operators ?? []).map((row) => optionHtml(
          row.accountId,
          row.displayName,
          operator?.accountId === row.accountId,
        )).join('')}
      </select>
      ${operator ? '' : '<p class="hint">Select a recorded operator to continue</p>'}
    </label>
  </header>
  <nav class="views" aria-label="Triage views">
    <a href="/" data-view-link="live" aria-current="${view === 'live' ? 'page' : 'false'}">Live triage</a>
    <a href="/?view=no-progress" data-view-link="no-progress" aria-current="${view === 'no-progress' ? 'page' : 'false'}">No progress ≥14 days</a>
    <a href="/?view=summary" data-view-link="summary" aria-current="${view === 'summary' ? 'page' : 'false'}">End-of-day summary</a>
    <a href="/?view=journal" data-view-link="journal" aria-current="${view === 'journal' ? 'page' : 'false'}">Audit journal</a>
  </nav>
  <div class="live-region" data-live-region aria-live="polite">${escape(live ?? '')}</div>
  <main id="main"></main>
`

export { escape }
