import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildScenario2BrowserPrompt } from '../lib/build-scenario2-browser-prompt.mjs'
const playwrightConfig = JSON.parse(readFileSync(new URL('../../playwright.config.json', import.meta.url), 'utf8'))
const locale = {
  locale: 'zh-CN',
  language: 'Chinese (Simplified)',
  user: 'testuser',
  pass: 'testpass',
  url: 'https://mstr.example.com/MicroStrategyLibrary/app',
  numberFormat: '1,234,567.89',
  datetimeFormat1: 'yyyy-M-d H:mm:ss',
  datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
}
const inputs = { numberValue: '12,344.44', datetimeValue: '2022-5-15 21:01:15' }
const objects = { dashboardAuthoring: { name: 'D11_Dash_Auth' }, reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
  libraryToolbar: { name: 'D20_Bookmark+Share' } }
const outputDir = '/tmp/output/locale-test/scenario2/zh-CN'
const browser = { headless: false, sessionName: 'locale-s2-zh-cn', configPath: '/repo/skills/locale-test/playwright.config.json' }
describe('buildScenario2BrowserPrompt', () => {
  it('uses a 1920x1080 viewport in config and explicit browser resize', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(playwrightConfig.contextOptions.viewport).toEqual({ width: 1920, height: 1080 })
    expect(prompt).toContain('resize 1920 1080')
    expect(prompt).not.toContain('resize 1680 1050')
  })
  it('includes login context and runs headed', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain(locale.url)
    expect(prompt).toContain('testuser')
    expect(prompt).toContain('testpass')
    expect(prompt).toContain('playwright-cli')
    expect(prompt).toContain('-s="locale-s2-zh-cn"')
    expect(prompt).toContain('--config="/repo/skills/locale-test/playwright.config.json"')
    expect(prompt).toContain('--headed')
    expect(prompt).not.toContain('agent-browser')
  })
  it('omits the headed flag in headless mode', () => {
    const prompt = buildScenario2BrowserPrompt({
      locale,
      objects,
      inputs,
      outputDir,
      browser: { ...browser, headless: true },
    })
    expect(prompt).not.toContain('--headed')
  })
  it('covers the dashboard authoring scenario', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain('D11_Dash_Auth')
    expect(prompt).toContain('contextmenu')
    expect(prompt).toContain('Library Home context menu')
    expect(prompt).toContain('global search')
    expect(prompt).toContain('navbar-authoring-enter')
    expect(prompt).toContain('not a localization failure')
    expect(prompt).toContain('Dashboard Authoring')
    expect(prompt).toContain('Day filter')
    expect(prompt).toContain('date picker')
    expect(prompt).toContain('Cost')
    expect(prompt).toContain('For grid 1, record the first visible datetime and metric value')
    expect(prompt).toContain('For grid 2, only record the first visible datetime')
    expect(prompt).not.toContain('grid 2 metric')
  })
  it('covers the report authoring scenario', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain('R01_Year/Dat/Cost/Rev')
    expect(prompt).toContain('Report Authoring')
    expect(prompt).toContain('Filter panel')
    expect(prompt).toContain('Format panel')
    expect(prompt).toContain('Theme panel')
    expect(prompt).toContain('Resume Data Retrieval')
    expect(prompt).toContain('initial prompt')
    expect(prompt).toContain('12,344.44')
    expect(prompt).toContain('calendar icon')
    expect(prompt).toContain('hour, minute, and second')
    expect(prompt).toContain('Filter panel metric')
    expect(prompt).not.toContain('Filter panel datetime')
    expect(prompt).not.toContain('filterPanelDatetimeObservation')
    expect(prompt).toContain('Apply')
    expect(prompt).toContain('result grid')
  })
  it('uses the Format1 date portion for grid and report prompt expectations', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain('Expected grid date format: yyyy-M-d')
    expect(prompt).toContain('Expected report prompt date format: yyyy-M-d')
    expect(prompt).not.toContain('Expected prompt datetime format: yyyy-MM-dd H:mm:ss')
  })
  it('covers every Library Home blade and bookmark/share toolbar checkpoint', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain('D20_Bookmark+Share')
    ;['Favorite', 'Recent', 'Snapshots', 'Bookmarks', 'Insights', 'Subscriptions', 'Cards', 'Browse Folders']
      .forEach(name => expect(prompt).toContain(name))
    expect(prompt).toContain('bookmark list')
    expect(prompt).toContain('bookmark datetime')
    expect(prompt).toContain('Record the exact bookmark date as displayed')
    expect(prompt).toContain('If the UI also displays a time, record it too')
    expect(prompt).toContain('Share list')
  })
  it('captures every scenario checkpoint', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    const screenshots = [
      '01-library-home.png',
      '02-dashboard-entry.png',
      '03-dashboard-authoring.png',
      '04-dashboard-filter-panel.png',
      '05-dashboard-date-picker.png',
      '06-report-view.png',
      '07-report-authoring.png',
      '08-report-filter-panel.png',
      '09-report-format-panel.png',
      '10-report-theme-panel.png',
      '11-report-prompt-dialog.png',
      '12-report-result-grid.png',
      '13-library-returned.png',
      '14-library-favorite.png',
      '15-library-recent.png',
      '16-library-snapshots.png',
      '17-library-bookmarks.png',
      '18-library-insights.png',
      '19-library-subscriptions.png',
      '20-library-cards.png',
      '21-library-browse-folders.png',
      '22-bookmark-share-dashboard.png',
      '23-toolbar-bookmark-list.png',
      '24-toolbar-share-list.png',
      '25-library-final.png',
    ]
    screenshots.forEach(name => expect(prompt).toContain(name))
  })
  it('uses committed exact-object discovery instead of trusting search suggestions', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['exact visible Home card', 'committed Global Search', 'press Enter', 'owner and modified metadata']
      .forEach(text => expect(prompt).toContain(text))
  })
  it('requires real surface identity before saving each checkpoint screenshot', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['verify the checkpoint surface identity before every screenshot',
      'A screenshot file existing does not prove checkpoint success',
      'Never save Library Home or the previous surface under a later checkpoint filename']
      .forEach(text => expect(prompt).toContain(text))
  })
  it('stops dependent checkpoints when a target surface stays unavailable', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['60-second timeout safety limit', 'stop that dependent checkpoint chain',
      'do not manufacture its remaining screenshots'].forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('maximum 10 attempts with 500 ms waits')
  })

  it('waits on verified report surfaces instead of fixed readiness polling', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    const report = prompt.slice(prompt.indexOf('## Report Scenario'), prompt.indexOf('## Library Home and toolbar'))
    const detectionIndex = report.indexOf('page.waitForFunction')
    const initialArmIndex = report.indexOf('window.__localeTestReportReadiness')
    const postApplyIndex = report.indexOf('progressSeen || footerText !== state.footerBefore')
    const reportViewIndex = report.indexOf('06-report-view.png')
    const resumeApplyIndex = report.indexOf('After 11, run the arm command')
    const reportResultIndex = report.indexOf('12-report-result-grid.png')

    ;[
      "const initialPrompt = page.locator('.mstrPromptEditor')",
      'await page.waitForFunction(() => {',
      "visible('.mstrPromptEditor')",
      "visible('.ag-root[role=grid]')",
      "visible('.ag-center-cols-container [role=row]')",
      "const initialSurface = await initialPrompt.isVisible() ? 'initial prompt' : 'ready consumption grid'",
      'new MutationObserver',
      'await page.evaluate(() => {',
      'progressSeen: false',
      'attributes: true',
      'getComputedStyle(element).visibility !== \'hidden\'',
      'progressSeen',
      'footerBefore',
      'observer?.disconnect()',
      'delete window.__localeTestReportReadiness',
      'progressSeen || footerText !== state.footerBefore',
      'try {',
      '} finally {',
      "page.locator('[role=progressbar]').first().waitFor({ state: 'hidden', timeout })",
      "page.locator('.ag-root[role=grid]').waitFor({ state: 'visible', timeout })",
      "page.locator('.ag-center-cols-container [role=row]').first().waitFor({ state: 'visible', timeout })",
      "console.log('Initial report surface', initialSurface)",
      "page.locator('[role=progressbar]').first().waitFor({ state: 'hidden', timeout })",
      "page.locator('.ag-root[role=grid]').waitFor({ state: 'visible', timeout })",
      "page.locator('.ag-center-cols-container [role=row]').first().waitFor({ state: 'visible', timeout })",
      "page.locator('.report-footer__right').waitFor({ state: 'visible', timeout })",
      'await page.waitForFunction(() => {',
      "text.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''",
      '60_000',
      'locator.waitFor({ state: \'visible\' })',
    ].forEach(text => expect(report).toContain(text))

    expect(report).not.toContain("progress.waitFor({ state: 'visible'")
    expect(report).not.toContain('progressSeen: Boolean(document.querySelector')
    expect(report).not.toContain('waitForTimeout')
    expect(report).not.toContain('maximum 10 attempts with 500 ms waits')
    expect(report).not.toContain('946 sor, 2 oszlop')
    expect(report).not.toContain('/^0\\s/.test(footerText)')
    expect(report).not.toContain('!/[1-9][0-9]*/.test(footerText)')
    expect(report).not.toContain("readyConsumptionGrid = page.locator('.report-editor-grid .ag-root[role=grid]')")
    expect(report).not.toContain('Promise.race')
    expect(report).not.toContain('.report-editor-grid')
    expect(detectionIndex).toBeGreaterThan(-1)
    expect(initialArmIndex).toBeGreaterThan(detectionIndex)
    expect(postApplyIndex).toBeGreaterThan(detectionIndex)
    expect(reportViewIndex).toBeGreaterThan(postApplyIndex)
    expect(resumeApplyIndex).toBeGreaterThan(reportViewIndex)
    expect(report.indexOf('window.__localeTestReportReadiness', resumeApplyIndex)).toBeGreaterThan(resumeApplyIndex)
    expect(report.indexOf('progressSeen || footerText !== state.footerBefore', resumeApplyIndex)).toBeGreaterThan(resumeApplyIndex)
    expect(reportResultIndex).toBeGreaterThan(resumeApplyIndex)
  })

  it('requires visible surface locators before report checkpoint screenshots', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    const report = prompt.slice(prompt.indexOf('## Report Scenario'), prompt.indexOf('## Library Home and toolbar'))

    ;['Report authoring', 'Filter panel', 'Format panel', 'Theme panel', 'Resume prompt', 'result grid']
      .forEach(surface => expect(report).toContain(`${surface}: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.`))
  })
  it('requires surface evidence or an explicit blocker before declaring completion', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['File count alone is not artifact verification', 'real target-surface evidence or an explicit blocker',
      'Do not report `BROWSER_RUN_COMPLETE` merely because 25 files exist'].forEach(text => expect(prompt).toContain(text))
  })
  it('captures screenshots through page.screenshot and verifies their dimensions', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['run-code', 'page.screenshot', 'verify every captured PNG is exactly 1920x1080']
      .forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain(' screenshot --filename=')
  })
  it('repairs and verifies the viewport before every checkpoint screenshot', () => {
    const commands = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
      .split('\n').filter(line => line.includes('run-code "async page') && line.includes('page.screenshot'))
    expect(commands).toHaveLength(25)
    commands.forEach(command => {
      const resize = command.indexOf('await page.setViewportSize({ width: 1920, height: 1080 })')
      const readback = command.indexOf('page.viewportSize()')
      expect(resize).toBeGreaterThan(-1)
      expect(readback).toBeGreaterThan(resize)
      expect(command.indexOf('await page.screenshot')).toBeGreaterThan(readback)
    })
  })
  it('binds a new target page before allowing a checkpoint screenshot', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['After every new tab or page appears', 'identify the correct target page by its expected URL or visible object title',
      'bring that target page to front', 'set its viewport to 1920x1080', 'take a fresh snapshot on that target page',
      'Never capture a checkpoint from the wrong tab or page'].forEach(text => expect(prompt).toContain(text))
  })
  it('rejects missing, unexpected, or non-canonical screenshot basenames', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['captured PNG basenames against the supplied canonical checkpoint names', 'no missing or unexpected basenames',
      'Never create a PNG with a non-canonical basename', 'BLOCKED dependent chain'].forEach(text => expect(prompt).toContain(text))
  })
  it('rejects byte-identical evidence except unchanged Home checkpoints', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    ;['byte-identical screenshots are an evidence error', 'reopen the real target surface and recapture or record a blocker',
      '01-library-home.png, 13-library-returned.png, and 25-library-final.png'].forEach(text => expect(prompt).toContain(text))
  })
  it('writes structured output and closes the browser', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
    expect(prompt).toContain('extracted-output.json')
    expect(prompt).toContain('dashboardAuthoring')
    expect(prompt).toContain('reportAuthoring')
    expect(prompt).toContain('reportResult')
    expect(prompt).toContain('libraryBlades')
    expect(prompt).toContain('libraryToolbar')
    expect(prompt).toContain('playwright-cli -s="locale-s2-zh-cn" close')
  })
})
