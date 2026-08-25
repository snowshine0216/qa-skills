import { describe, expect, it } from 'vitest'
import { buildPrompt, outputDir } from './fixture.mjs'

describe('Scenario 1 browser prompt core contract', () => {
  it('includes credentials, object, and input values', () => {
    const prompt = buildPrompt()
    ;['https://mstr.example.com/MicroStrategyLibrary/app', 'testuser', 'testpass', 'Test Dashboard',
      '1.234,44', '15/03/2022 21:01:15', '2022-05-16 21:01:15'].forEach(text => expect(prompt).toContain(text))
  })

  it('opens only the named headed session with the configured Playwright config', () => {
    const prompt = buildPrompt()
    expect(prompt).toContain('open "https://mstr.example.com/MicroStrategyLibrary/app" --config=/repo/skills/locale-test/playwright.config.json --headed')
    expect(prompt).toContain('Use only the named session `locale-s1-nl-be`')
  })

  it('resizes to 1920x1080 before login interaction', () => {
    const prompt = buildPrompt()
    const open = prompt.indexOf('playwright-cli -s=locale-s1-nl-be open')
    const resize = prompt.indexOf('playwright-cli -s=locale-s1-nl-be resize 1920 1080')
    const login = prompt.indexOf('Fill the username field')
    expect(resize).toBeGreaterThan(open)
    expect(resize).toBeLessThan(login)
  })

  it('uses verified scoped calendars for distinct initial and reprompt dates', () => {
    const prompt = buildPrompt()
    const initial = prompt.slice(prompt.indexOf('### STEP 5'), prompt.indexOf('### INITIAL RESULT READINESS'))
    const reprompt = prompt.slice(prompt.indexOf('### STEP 7'), prompt.indexOf('### REPROMPT RESULT READINESS'))
    for (const section of [initial, reprompt]) {
      ;['.mstrPromptQuestion:has([aria-label=\\"2.Date\\"])', '.mstrCalendarAndTimePickerCellCalendarButton',
        '.mstrCalendar.mstrAsPopup', '.mstr-rc-3-calendar-caption__title', "getByLabel('Go to next year')",
        "getByLabel('Go to previous year')", "getByLabel('Go to next month')", "getByLabel('Go to previous month')",
        'const targetYear = 2022', 'const targetMonthIndex = 4', 'for (let attempt = 0; attempt < 24; attempt += 1)',
        'page.waitForFunction', "throw new Error('Calendar did not reach May 2022')",
        'button.rdp-day:not(.mstr-rc-3-calendar__outside)', 'date textbox readback'].forEach(text => expect(section).toContain(text))
      expect(section).not.toMatch(/id_mstr\d+/)
    }
    expect(initial).toContain('hasText: /^15$/')
    expect(initial).not.toContain('hasText: /^16$/')
    expect(reprompt).toContain('hasText: /^16$/')
    expect(reprompt).not.toContain('hasText: /^15$/')
  })

  it('uses date icons and time inputs', () => {
    const prompt = buildPrompt()
    ;['click the calendar icon', 'select May 15, 2022', 'select May 16, 2022', 'hour input', 'minute input', 'second input']
      .forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('type the full datetime string directly into Prompt 2 as a single value')
  })

  it('escapes scoped calendar selectors inside run-code shell arguments', () => {
    const prompt = buildPrompt()
    const commands = prompt.split('\n').filter(line => line.includes('run-code') && line.includes('.mstrPromptQuestion'))
    expect(commands).toHaveLength(2)
    commands.forEach(command => expect(command).toContain('[aria-label=\\"2.Date\\"]'))
  })

  it('verifies both segmented time inputs before Apply with one retry', () => {
    const prompt = buildPrompt()
    const sections = [
      prompt.slice(prompt.indexOf('### STEP 5'), prompt.indexOf('### INITIAL RESULT READINESS')),
      prompt.slice(prompt.indexOf('### STEP 7'), prompt.indexOf('### REPROMPT RESULT READINESS')),
    ]
    for (const section of sections) {
      for (const [field, value] of [['hour', '21'], ['minute', '01'], ['second', '15']]) {
        expect(section).toContain(`fill <ref-for-prompt2-${field}-input> "${value}"`)
        expect(section).toContain(`eval "el => el.value" <ref-for-prompt2-${field}-input>`)
      }
      expect(section).toContain('retry the entire three-field `fill` sequence exactly once')
      expect(section).toContain('report the run as blocked and do not click Apply')
      expect(section.indexOf('click <ref-for-apply-button>')).toBeGreaterThan(section.toLowerCase().indexOf('confirm hour = "21"'))
    }
  })

  it('includes all ten canonical screenshots', () => {
    const names = ['01-library-home.png', '02-prompt-empty.png', '02b-prompt3-list.png', '03-prompt-filled.png',
      '04-result-full.png', '05-result-closeup.png', '06-reprompt-filled.png', '07-reprompt-result.png',
      '08-server-error.png', '09-server-error-details.png']
    names.forEach(name => expect(buildPrompt()).toContain(`screenshot --filename=${outputDir}/screenshots/${name}`))
  })
})
