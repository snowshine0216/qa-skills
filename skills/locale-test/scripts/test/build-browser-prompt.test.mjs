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

describe('buildBrowserPrompt', () => {
  it('includes Library URL', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('https://mstr.example.com/MicroStrategyLibrary/app')
    expect(p).toContain('--headed')
  })

  it('includes credentials', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('testuser')
    expect(p).toContain('testpass')
  })

  it('includes dashboard name', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('Test Dashboard')
  })

  it('includes both input values', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('1.234,44')
    expect(p).toContain('15/03/2022 21:01:15')
    expect(p).toContain('2022-05-16 21:01:15')
  })

  it('uses the calendar icon for dates and input fields for time values', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })

    expect(p).toContain('click the calendar icon')
    expect(p).toContain('select May 15, 2022')
    expect(p).toContain('select May 16, 2022')
    expect(p).toContain('hour input')
    expect(p).toContain('minute input')
    expect(p).toContain('second input')
    expect(p).not.toContain('type the full datetime string directly into Prompt 2 as a single value')
    expect(p).not.toContain('do NOT use the date picker or time picker')
  })

  it('includes all 8 screenshot filenames', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('01-library-home.png')
    expect(p).toContain('02-prompt-empty.png')
    expect(p).toContain('02b-prompt3-list.png')
    expect(p).toContain('03-prompt-filled.png')
    expect(p).toContain('04-result-full.png')
    expect(p).toContain('05-result-closeup.png')
    expect(p).toContain('06-reprompt-filled.png')
    expect(p).toContain('07-reprompt-result.png')
  })

  it('instructs browser close at end', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p.toLowerCase()).toContain('close')
  })

  it('instructs to extract output text and write extracted-output.json', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('extracted-output.json')
  })

  it('instructs capture of OOTB UI strings from all 3 locations', () => {
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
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
    const p = buildBrowserPrompt({ locale, dashboard, inputs, outputDir })
    expect(p).toContain('user-defined')
  })
})
