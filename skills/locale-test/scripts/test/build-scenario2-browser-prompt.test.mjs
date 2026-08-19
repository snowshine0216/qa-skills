import { describe, expect, it } from 'vitest'
import { buildScenario2BrowserPrompt } from '../lib/build-scenario2-browser-prompt.mjs'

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
const inputs = {
  numberValue: '12,344.44',
  datetimeValue: '2022-5-15 21:01:15',
}
const objects = {
  dashboardAuthoring: { name: 'D11_Dash_Auth' },
  reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
  libraryToolbar: { name: 'D20_Bookmark+Share' },
}
const outputDir = '/tmp/output/locale-test/scenario2/zh-CN'
const browser = {
  headless: false,
  sessionName: 'locale-s2-zh-cn',
  configPath: '/repo/skills/locale-test/playwright.config.json',
}

describe('buildScenario2BrowserPrompt', () => {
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
    expect(prompt).toContain('Filter panel datetime')
    expect(prompt).toContain('Filter panel metric')
    expect(prompt).toContain('Apply')
    expect(prompt).toContain('result grid')
  })

  it('covers every Library Home blade and bookmark/share toolbar checkpoint', () => {
    const prompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })

    expect(prompt).toContain('D20_Bookmark+Share')
    ;['Favorite', 'Recent', 'Snapshots', 'Bookmarks', 'Insights', 'Subscriptions', 'Cards', 'Browse Folders']
      .forEach(name => expect(prompt).toContain(name))
    expect(prompt).toContain('bookmark list')
    expect(prompt).toContain('bookmark datetime')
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
