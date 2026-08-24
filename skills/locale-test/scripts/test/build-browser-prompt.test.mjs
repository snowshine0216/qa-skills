// skills/locale-test/scripts/test/build-browser-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildBrowserPrompt } from '../lib/build-browser-prompt.mjs'

const locale = {
  locale: 'nl-BE',
  language: 'Dutch (Belgium)',
  user: 'testuser',
  pass: 'testpass',
  url: 'https://mstr.example.com/MicroStrategyLibrary/app',
  numberFormat: '1.234.567,89',
  datetimeFormat1: 'd/MM/yyyy H:mm:ss',
  datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
}
const dashboard = { id: 'DASH123', name: 'Test Dashboard' }
const inputs = { numberValue: '1.234,44', datetimeValue: '15/03/2022 21:01:15', datetimeValue2: '2022-05-16 21:01:15' }
const outputDir = '/tmp/output/locale-test/nl-BE'
const browser = {
  sessionName: 'locale-s1-nl-be',
  configPath: '/repo/skills/locale-test/playwright.config.json',
}
const buildPrompt = () => buildBrowserPrompt({ locale, dashboard, inputs, outputDir, browser })

describe('buildBrowserPrompt', () => {
  it('includes Library URL', () => {
    const p = buildPrompt()
    expect(p).toContain('https://mstr.example.com/MicroStrategyLibrary/app')
    expect(p).toContain('playwright-cli -s=locale-s1-nl-be open "https://mstr.example.com/MicroStrategyLibrary/app" --config=/repo/skills/locale-test/playwright.config.json --headed')
  })

  it('includes credentials', () => {
    const p = buildPrompt()
    expect(p).toContain('testuser')
    expect(p).toContain('testpass')
  })

  it('sets a 1920x1080 viewport before login interaction', () => {
    const p = buildPrompt()
    const openIndex = p.indexOf('playwright-cli -s=locale-s1-nl-be open')
    const viewportIndex = p.indexOf('playwright-cli -s=locale-s1-nl-be resize 1920 1080')
    const loginInteractionIndex = p.indexOf('Fill the username field')

    expect(viewportIndex).toBeGreaterThan(openIndex)
    expect(viewportIndex).toBeLessThan(loginInteractionIndex)
  })

  it('includes dashboard name', () => {
    const p = buildPrompt()
    expect(p).toContain('Test Dashboard')
  })

  it('falls back to exact Global Search when the dashboard is absent from Home', () => {
    const p = buildPrompt()
    const step3 = p.slice(p.indexOf('### STEP 3'), p.indexOf('### STEP 4'))
    const directInspectionIndex = step3.indexOf('playwright-cli -s=locale-s1-nl-be snapshot')
    const globalSearchIndex = step3.indexOf('playwright-cli -s=locale-s1-nl-be fill <ref-for-home-global-search-combobox> "Test Dashboard"')
    const exactOpenIndex = step3.indexOf('playwright-cli -s=locale-s1-nl-be goto "<exact matched dashboard URL>"')

    expect(directInspectionIndex).toBeGreaterThan(-1)
    expect(globalSearchIndex).toBeGreaterThan(directInspectionIndex)
    expect(step3).toContain('playwright-cli -s=locale-s1-nl-be press <ref-for-home-global-search-combobox> Enter')
    expect(step3).toContain('eval "el => el.href" <ref-for-exact-dashboard-link>')
    expect(step3).toContain('up to 10 attempts')
    expect(step3).toContain('loading spinner is absent')
    expect(step3).toContain('full Global Search results are visible')
    expect(step3).toContain('title exactly equals "Test Dashboard"')
    expect(step3).toContain('configured object ID "DASH123"')
    expect(step3).toContain('report the run as blocked')
    expect(step3).toContain('Do not open a similarly named or partial match')
    expect(exactOpenIndex).toBeGreaterThan(globalSearchIndex)
  })

  it('includes both input values', () => {
    const p = buildPrompt()
    expect(p).toContain('1.234,44')
    expect(p).toContain('15/03/2022 21:01:15')
    expect(p).toContain('2022-05-16 21:01:15')
  })

  it('uses the calendar icon for dates and input fields for time values', () => {
    const p = buildPrompt()

    expect(p).toContain('click the calendar icon')
    expect(p).toContain('select May 15, 2022')
    expect(p).toContain('select May 16, 2022')
    expect(p).toContain('hour input')
    expect(p).toContain('minute input')
    expect(p).toContain('second input')
    expect(p).not.toContain('type the full datetime string directly into Prompt 2 as a single value')
    expect(p).not.toContain('do NOT use the date picker or time picker')
  })

  it('uses the verified scoped calendar surface and distinct initial and reprompt dates', () => {
    const p = buildPrompt()
    const step5 = p.slice(p.indexOf('### STEP 5'), p.indexOf('### INITIAL RESULT READINESS'))
    const step7 = p.slice(p.indexOf('### STEP 7'), p.indexOf('### REPROMPT RESULT READINESS'))

    for (const step of [step5, step7]) {
      expect(step).toContain('.mstrPromptQuestion:has([aria-label=\\"2.Date\\"])')
      expect(step).toContain('.mstrCalendarAndTimePickerCellCalendarButton')
      expect(step).toContain(".mstrCalendar.mstrAsPopup')")
      expect(step).toContain("calendarIcon.waitFor({ state: 'visible' })")
      expect(step).toContain('.mstr-rc-3-calendar-caption__title')
      expect(step).toContain("getByLabel('Go to next year')")
      expect(step).toContain("getByLabel('Go to previous year')")
      expect(step).toContain("getByLabel('Go to next month')")
      expect(step).toContain("getByLabel('Go to previous month')")
      expect(step).toContain('const targetYear = 2022')
      expect(step).toContain('const targetMonthIndex = 4')
      expect(step).toContain('for (let attempt = 0; attempt < 24; attempt += 1)')
      expect(step).toContain('page.waitForFunction')
      expect(step).toContain("throw new Error('Calendar did not reach May 2022')")
      expect(step).toContain('button.rdp-day:not(.mstr-rc-3-calendar__outside)')
      expect(step).toContain('.mstr-rc-3-calendar-day-content__value')
      expect(step).toContain('date textbox readback')
      expect(step).not.toMatch(/id_mstr\d+/)
    }

    expect(step5).toContain("page.locator('.mstr-rc-3-calendar-day-content__value').filter({ hasText: /^15$/ })")
    expect(step5).not.toContain('hasText: /^16$/')
    expect(step7).toContain("page.locator('.mstr-rc-3-calendar-day-content__value').filter({ hasText: /^16$/ })")
    expect(step7).not.toContain('hasText: /^15$/')
    expect(step5).toContain("button.rdp-day:not(.mstr-rc-3-calendar__outside)').filter({ has: dayValue })")
    expect(step7).toContain("button.rdp-day:not(.mstr-rc-3-calendar__outside)').filter({ has: dayValue })")
    expect(step5.indexOf('Calendar did not reach May 2022')).toBeLessThan(step5.indexOf('hasText: /^15$/'))
    expect(step7.indexOf('Calendar did not reach May 2022')).toBeLessThan(step7.indexOf('hasText: /^16$/'))
  })

  it('escapes the scoped calendar selector inside the run-code shell argument', () => {
    const calendarCommands = buildPrompt().split('\n')
      .filter(line => line.includes('run-code') && line.includes('.mstrPromptQuestion'))

    expect(calendarCommands).toHaveLength(2)
    calendarCommands.forEach(command => {
      expect(command).toContain('[aria-label=\\"2.Date\\"]')
    })
  })

  it('verifies the initial segmented time inputs before Apply', () => {
    const p = buildPrompt()
    const step5 = p.slice(p.indexOf('### STEP 5'), p.indexOf('### INITIAL RESULT READINESS'))

    for (const [field, value] of [['hour', '21'], ['minute', '01'], ['second', '15']]) {
      expect(step5).toContain(`playwright-cli -s=locale-s1-nl-be fill <ref-for-prompt2-${field}-input> "${value}"`)
      expect(step5).toContain(`playwright-cli -s=locale-s1-nl-be eval "el => el.value" <ref-for-prompt2-${field}-input>`)
    }

    expect(step5).not.toContain('agent-browser clear')
    const readbackIndex = step5.toLowerCase().indexOf('confirm hour = "21", minute = "01", and second = "15"')
    const applyIndex = step5.indexOf('playwright-cli -s=locale-s1-nl-be click <ref-for-apply-button>')
    expect(step5).toContain('retry the entire three-field `fill` sequence exactly once')
    expect(step5).toContain('report the run as blocked and do not click Apply')
    expect(readbackIndex).toBeGreaterThan(-1)
    expect(applyIndex).toBeGreaterThan(readbackIndex)
  })

  it('verifies the reprompt segmented time inputs before Apply', () => {
    const p = buildPrompt()
    const step7 = p.slice(p.indexOf('### STEP 7'), p.indexOf('### REPROMPT RESULT READINESS'))

    for (const [field, value] of [['hour', '21'], ['minute', '01'], ['second', '15']]) {
      expect(step7).toContain(`playwright-cli -s=locale-s1-nl-be fill <ref-for-prompt2-${field}-input> "${value}"`)
      expect(step7).toContain(`playwright-cli -s=locale-s1-nl-be eval "el => el.value" <ref-for-prompt2-${field}-input>`)
    }

    expect(step7).not.toContain('agent-browser clear')
    const readbackIndex = step7.toLowerCase().indexOf('confirm hour = "21", minute = "01", and second = "15"')
    const applyIndex = step7.indexOf('playwright-cli -s=locale-s1-nl-be click <ref-for-apply-button>')
    expect(step7).toContain('retry the entire three-field `fill` sequence exactly once')
    expect(step7).toContain('report the run as blocked and do not click Apply')
    expect(readbackIndex).toBeGreaterThan(-1)
    expect(applyIndex).toBeGreaterThan(readbackIndex)
    expect(step7.slice(applyIndex)).not.toContain("waitForLoadState('networkidle')")
    expect(step7).not.toContain('waitForTimeout(2000)')
  })

  it('includes all 10 canonical Playwright screenshot filenames', () => {
    const p = buildPrompt()
    for (const filename of [
      '01-library-home.png',
      '02-prompt-empty.png',
      '02b-prompt3-list.png',
      '03-prompt-filled.png',
      '04-result-full.png',
      '05-result-closeup.png',
      '06-reprompt-filled.png',
      '07-reprompt-result.png',
      '08-server-error.png',
      '09-server-error-details.png',
    ]) {
      expect(p).toContain(`playwright-cli -s=locale-s1-nl-be screenshot --filename=${outputDir}/screenshots/${filename}`)
    }
  })

  it('instructs browser close at end', () => {
    const p = buildPrompt()
    expect(p).toContain('playwright-cli -s=locale-s1-nl-be close')
    expect(p).not.toContain('close-all')
    expect(p).not.toContain('close --all')
  })

  it('instructs to extract output text and write extracted-output.json', () => {
    const p = buildPrompt()
    expect(p).toContain('extracted-output.json')
  })

  it('instructs capture of OOTB UI strings from all 3 locations', () => {
    const p = buildPrompt()
    expect(p).toContain('pageHeading')
    expect(p).toContain('sidebarButton')
    expect(p).toContain('viewedLabel')
    expect(p).toContain('dialogTitle')
    expect(p).toContain('applyButton')
    expect(p).toContain('availableLabel')
    expect(p).toContain('filterPanelTitle')
    expect(p).toContain('filterQualifier')
    expect(p).toContain('repromptButton')
  })

  it('instructs agent to ignore user-defined strings', () => {
    const p = buildPrompt()
    expect(p).toContain('user-defined')
  })

  it('opens the Filter panel when needed and verifies its real content before capture', () => {
    const p = buildPrompt()
    const step6 = p.slice(p.indexOf('### STEP 6'), p.indexOf('### STEP 7'))
    const openPanelIndex = step6.indexOf('playwright-cli -s=locale-s1-nl-be click <ref-for-filters-bar>')
    const screenshotIndex = step6.indexOf('04-result-full.png')

    expect(step6).toContain('If the Filter panel is closed')
    expect(step6).toContain('Whether it was already open or you just opened it')
    expect(step6).toContain('Filter panel title and its qualifier/date content are visible')
    expect(step6).toContain('up to 10 attempts')
    expect(step6).toContain('await page.waitForTimeout(1000)')
    expect(step6).toContain('report the run as blocked')
    expect(openPanelIndex).toBeGreaterThan(-1)
    expect(openPanelIndex).toBeLessThan(screenshotIndex)
  })

  it('uses bounded non-loading result readiness checks for initial and reprompt results', () => {
    const p = buildPrompt()
    const initialResult = p.slice(p.indexOf('### INITIAL RESULT READINESS'), p.indexOf('### STEP 6'))
    const repromptResult = p.slice(p.indexOf('### REPROMPT RESULT READINESS'), p.indexOf('After the dashboard reloads'))

    for (const readinessBlock of [initialResult, repromptResult]) {
      expect(readinessBlock).toContain('up to 10 attempts')
      expect(readinessBlock).toContain('loading spinner is absent')
      expect(readinessBlock).toContain('first non-empty data row')
      expect(readinessBlock).toContain('Re-Prompt button')
      expect(readinessBlock).toContain('report the run as blocked')
    }

    expect(initialResult).toContain('Do not enter STEP 6')
    expect(repromptResult).toContain('Do not take 07-reprompt-result.png')
  })

  it('uses exact full Global Search for D02 before accepting the server error', () => {
    const p = buildPrompt()
    const step8 = p.slice(p.indexOf('### STEP 8'), p.indexOf('### STEP 9'))

    expect(step8).toContain('fill <ref-for-home-global-search-combobox> "D02_ServerMessage_Unpublish"')
    expect(step8).toContain('press <ref-for-home-global-search-combobox> Enter')
    expect(step8).toContain('full Global Search results are visible')
    expect(step8).toContain('title exactly equals "D02_ServerMessage_Unpublish"')
    expect(step8).toContain('9749EEC68E414F5D2E9FC591B10F3323')
    expect(step8).toContain('eval "el => el.href" <ref-for-exact-D02-link>')
    expect(step8).toContain('report the run as blocked')
  })

  it('uses only playwright-cli for browser control', () => {
    expect(buildPrompt()).not.toContain('agent-browser')
  })
})
