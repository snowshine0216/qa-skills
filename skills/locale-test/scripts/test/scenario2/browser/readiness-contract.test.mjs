import { describe, expect, it } from 'vitest'
import { buildPrompt } from './fixture.mjs'

describe('Scenario 2 report readiness contract', () => {
  it('waits on verified report surfaces instead of fixed polling', () => {
    const prompt = buildPrompt()
    const report = prompt.slice(prompt.indexOf('## Report Scenario'), prompt.indexOf('## Library Home and toolbar'))
    ;["const initialPrompt = page.locator('.mstrPromptEditor')", 'await page.waitForFunction(() => {',
      "visible('.mstrPromptEditor')", "visible('.ag-root[role=grid]')", "visible('.ag-center-cols-container [role=row]')",
      "const initialSurface = await initialPrompt.isVisible() ? 'initial prompt' : 'ready consumption grid'",
      'new MutationObserver', 'await page.evaluate(() => {', 'progressSeen: false', 'attributes: true',
      "getComputedStyle(element).visibility !== 'hidden'", 'progressSeen', 'footerBefore', 'observer?.disconnect()',
      'delete window.__localeTestReportReadiness', 'progressSeen || footerText !== state.footerBefore', 'try {', '} finally {',
      "page.locator('[role=progressbar]').first().waitFor({ state: 'hidden', timeout })",
      "page.locator('.ag-root[role=grid]').waitFor({ state: 'visible', timeout })",
      "page.locator('.ag-center-cols-container [role=row]').first().waitFor({ state: 'visible', timeout })",
      "page.locator('.report-footer__right').waitFor({ state: 'visible', timeout })",
      "text.match(/\\d[\\d\\s\\u00A0\\u202F.,]*/)?.[0] ?? ''", '60_000',
      "locator.waitFor({ state: 'visible' })"].forEach(text => expect(report).toContain(text))
    ;["progress.waitFor({ state: 'visible'", 'progressSeen: Boolean(document.querySelector', 'waitForTimeout',
      'maximum 10 attempts with 500 ms waits', '946 sor, 2 oszlop', '/^0\\s/.test(footerText)',
      '!/[1-9][0-9]*/.test(footerText)', '.report-editor-grid', 'Promise.race']
      .forEach(text => expect(report).not.toContain(text))
  })

  it('orders initial detection, apply readiness, report view, and resume readiness', () => {
    const prompt = buildPrompt()
    const report = prompt.slice(prompt.indexOf('## Report Scenario'), prompt.indexOf('## Library Home and toolbar'))
    const detection = report.indexOf('page.waitForFunction')
    const initialArm = report.indexOf('window.__localeTestReportReadiness')
    const postApply = report.indexOf('progressSeen || footerText !== state.footerBefore')
    const reportView = report.indexOf('06-report-view.png')
    const resume = report.indexOf('After 11, run the arm command')
    const result = report.indexOf('12-report-result-grid.png')
    expect(initialArm).toBeGreaterThan(detection)
    expect(postApply).toBeGreaterThan(initialArm)
    expect(reportView).toBeGreaterThan(postApply)
    expect(resume).toBeGreaterThan(reportView)
    expect(report.indexOf('window.__localeTestReportReadiness', resume)).toBeGreaterThan(resume)
    expect(report.indexOf('progressSeen || footerText !== state.footerBefore', resume)).toBeGreaterThan(resume)
    expect(result).toBeGreaterThan(resume)
  })

  it('requires visible locators for every report checkpoint surface', () => {
    const prompt = buildPrompt()
    const report = prompt.slice(prompt.indexOf('## Report Scenario'), prompt.indexOf('## Library Home and toolbar'))
    ;['Report authoring', 'Filter panel', 'Format panel', 'Theme panel', 'Resume prompt', 'result grid']
      .forEach(surface => expect(report).toContain(`${surface}: identify a surface-specific locator from a fresh snapshot, then await locator.waitFor({ state: 'visible' }) before the checkpoint screenshot.`))
  })
})
