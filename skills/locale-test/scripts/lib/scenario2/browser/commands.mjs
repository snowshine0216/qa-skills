export function browserCommand(browser, command) {
  return `playwright-cli -s="${browser.sessionName}" ${command}`
}

export const imageNames = [
  '01-library-home.png', '02-dashboard-entry.png', '03-dashboard-authoring.png',
  '04-dashboard-filter-panel.png', '05-dashboard-date-picker.png', '06-report-view.png',
  '07-report-authoring.png', '08-report-filter-panel.png', '09-report-format-panel.png',
  '10-report-theme-panel.png', '11-report-prompt-dialog.png', '12-report-result-grid.png',
  '13-library-returned.png', '14-library-favorite.png', '15-library-recent.png',
  '16-library-snapshots.png', '17-library-bookmarks.png', '18-library-insights.png',
  '19-library-subscriptions.png', '20-library-cards.png', '21-library-browse-folders.png',
  '22-bookmark-share-dashboard.png', '23-toolbar-bookmark-list.png',
  '24-toolbar-share-list.png', '25-library-final.png',
]

export function screenshotCommands(browser, outputDir) {
  return Object.fromEntries(imageNames.map(name => [
    name,
    browserCommand(browser, `run-code "async page => { await page.setViewportSize({ width: 1920, height: 1080 }); const size = page.viewportSize(); if (!size || size.width !== 1920 || size.height !== 1080) throw new Error('Expected 1920x1080 viewport'); await page.screenshot({ path: '${outputDir}/screenshots/${name}' }) }"`),
  ]))
}

export function reportSteadyReadyCode() {
  return `async page => { const timeout = 60_000; await page.locator('[role=progressbar]').first().waitFor({ state: 'hidden', timeout }); await page.locator('.ag-root[role=grid]').waitFor({ state: 'visible', timeout }); await page.locator('.ag-center-cols-container [role=row]').first().waitFor({ state: 'visible', timeout }); await page.locator('.report-footer__right').waitFor({ state: 'visible', timeout }); await page.waitForFunction(() => { const text = document.querySelector('.report-footer__right')?.textContent ?? ''; const token = text.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''; return Number(token.replace(/[^\\d]/g, '')) > 0 }, null, { timeout }) }`
}

export function reportReadinessArmCode() {
  return `async page => { await page.evaluate(() => { window.__localeTestReportReadiness?.observer?.disconnect(); const footerBefore = document.querySelector('.report-footer__right')?.textContent ?? ''; const visibleProgress = () => Array.from(document.querySelectorAll('[role=progressbar]')).some(element => getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length); const state = { footerBefore, progressSeen: false, observer: null }; state.observer = new MutationObserver(() => { if (visibleProgress()) state.progressSeen = true }); state.observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true }); if (visibleProgress()) state.progressSeen = true; window.__localeTestReportReadiness = state }) }`
}

export function reportPostApplyReadyCode() {
  return `async page => { const timeout = 60_000; try { await page.waitForFunction(() => { const state = window.__localeTestReportReadiness; const visible = selector => { const element = document.querySelector(selector); return Boolean(element && getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length) }; const footerText = document.querySelector('.report-footer__right')?.textContent ?? ''; const token = footerText.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''; return Boolean(state) && !visible('[role=progressbar]') && visible('.ag-root[role=grid]') && visible('.ag-center-cols-container [role=row]') && Number(token.replace(/[^\\d]/g, '')) > 0 && (state.progressSeen || footerText !== state.footerBefore) }, null, { timeout }) } finally { await page.evaluate(() => { window.__localeTestReportReadiness?.observer?.disconnect(); delete window.__localeTestReportReadiness }) } }`
}

export function reportInitialDetectionCode() {
  return `async page => { const timeout = 60_000; const initialPrompt = page.locator('.mstrPromptEditor'); await page.waitForFunction(() => { const visible = selector => { const element = document.querySelector(selector); return Boolean(element && getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length) }; return visible('.mstrPromptEditor') || (visible('.ag-root[role=grid]') && visible('.ag-center-cols-container [role=row]')) }, null, { timeout }); const initialSurface = await initialPrompt.isVisible() ? 'initial prompt' : 'ready consumption grid'; console.log('Initial report surface', initialSurface) }`
}
