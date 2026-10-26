import { escape, capturedStamp } from './format.mjs'
import { renderNotificationSettings } from '../render-notification-settings.mjs'

export const renderNoProgressShell = (options) => `<a class="skip-link" href="#main">Skip to content</a>
  <header class="np-masthead"><div class="brandline"><span class="brandmark" aria-hidden="true">S</span>
  <span>STRATEGY <b>QUALITY OPERATIONS</b></span></div><div class="mast-meta"><span>ISSUE HEALTH</span><span class="live-dot" aria-hidden="true"></span>
  <span class="capture-stamp">Snapshot · ${escape(capturedStamp(options.freshness))}</span>
  <details class="np-menu"><summary aria-label="Application navigation and reminder settings">Menu</summary><div class="np-menu-panel">
  <nav aria-label="Triage views">${[['/', 'Live triage'], ['/?view=no-progress', 'No progress ≥14 days'],
    ['/?view=human-review', 'Needs AI or human schedule'], ['/?view=summary', 'End-of-day summary'],
    ['/?view=journal', 'Audit journal']].map(([href, label]) => `<a data-view-link="${href.includes("no-progress") ? "no-progress" : ""}"${href.includes("no-progress") ? ' aria-current="page"' : ''} href="${href}">${label}</a>`).join('')}</nav>
  ${renderNotificationSettings({ settings: options.notificationSettings, error: options.settingsError, saving: options.settingsSaving })}
  </div></details></div></header><div class="sr-only" data-live-region aria-live="polite">${escape(options.live)}</div><main id="main"></main>`
