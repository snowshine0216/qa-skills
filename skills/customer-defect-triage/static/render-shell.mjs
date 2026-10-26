import { renderNoProgressShell } from './no-progress/shell.mjs'

import { formatFreshness } from './format-freshness.mjs'
import { renderNotificationSettings } from './render-notification-settings.mjs'

const escape = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

export const optionHtml = (value, label, selected) =>
  `<option value="${escape(value)}"${selected ? ' selected' : ''}>${escape(label)}</option>`

export const renderShell = ({ view, freshness, live, notificationSettings, settingsError, settingsSaving }) => view === 'no-progress'
  ? renderNoProgressShell({ freshness, live, notificationSettings, settingsError, settingsSaving }) : `
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="masthead">
    <div class="masthead-brand">
      <p class="eyebrow">Operations console</p>
      <h1>Customer Defect Triage</h1>
      <p class="freshness">Jira freshness ${escape(formatFreshness(freshness))}</p>
    </div>
  </header>
  ${renderNotificationSettings({ settings: notificationSettings, error: settingsError, saving: settingsSaving })}
  <nav class="views" aria-label="Triage views">
    <a href="/" data-view-link="live" aria-current="${view === 'live' ? 'page' : 'false'}">Live triage</a>
    <a href="/?view=no-progress" data-view-link="no-progress" aria-current="${view === 'no-progress' ? 'page' : 'false'}">No progress ≥14 days</a>
    <a href="/?view=human-review" data-view-link="human-review" aria-current="${view === 'human-review' ? 'page' : 'false'}">Needs AI or human schedule</a>
    <a href="/?view=summary" data-view-link="summary" aria-current="${view === 'summary' ? 'page' : 'false'}">End-of-day summary</a>
    <a href="/?view=journal" data-view-link="journal" aria-current="${view === 'journal' ? 'page' : 'false'}">Audit journal</a>
  </nav>
  <div class="live-region" data-live-region aria-live="polite">${escape(live ?? '')}</div>
  <main id="main"></main>
`

export { escape }
