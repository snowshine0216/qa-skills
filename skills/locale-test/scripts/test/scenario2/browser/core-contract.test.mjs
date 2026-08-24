import { describe, expect, it } from 'vitest'
import { buildPrompt, playwrightConfig } from './fixture.mjs'

describe('Scenario 2 browser prompt core contract', () => {
  it('uses the configured 1920x1080 viewport', () => {
    const prompt = buildPrompt()
    expect(playwrightConfig.contextOptions.viewport).toEqual({ width: 1920, height: 1080 })
    expect(prompt).toContain('resize 1920 1080')
    expect(prompt).not.toContain('resize 1680 1050')
  })

  it('uses the named headed session, config, and credentials', () => {
    const prompt = buildPrompt()
    ;['testuser', 'testpass', '-s="locale-s2-zh-cn"',
      '--config="/repo/skills/locale-test/playwright.config.json"', '--headed'].forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('agent-browser')
  })

  it('omits the headed flag in headless mode', () => {
    expect(buildPrompt({ headless: true })).not.toContain('--headed')
  })

  it('covers dashboard authoring without a grid 2 metric comparison', () => {
    const prompt = buildPrompt()
    ;['D11_Dash_Auth', 'contextmenu', 'Library Home context menu', 'global search', 'navbar-authoring-enter',
      'not a localization failure', 'Dashboard Authoring', 'Day filter', 'date picker', 'Cost',
      'For grid 1, record the first visible datetime and metric value',
      'For grid 2, only record the first visible datetime'].forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('grid 2 metric')
  })

  it('covers report authoring', () => {
    const prompt = buildPrompt()
    ;['R01_Year/Dat/Cost/Rev', 'Report Authoring', 'Filter panel', 'Format panel', 'Theme panel',
      'Resume Data Retrieval', 'initial prompt', '12,344.44', 'calendar icon', 'hour, minute, and second',
      'Filter panel metric', 'Apply', 'result grid'].forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('Filter panel datetime')
    expect(prompt).not.toContain('filterPanelDatetimeObservation')
  })

  it('uses the Format1 date portion for grid and report prompt expectations', () => {
    const prompt = buildPrompt()
    ;['Expected grid date format: yyyy-M-d', 'Expected report prompt date format: yyyy-M-d']
      .forEach(text => expect(prompt).toContain(text))
    expect(prompt).not.toContain('Expected prompt datetime format: yyyy-MM-dd H:mm:ss')
  })

  it('covers all Library blades and toolbar evidence', () => {
    const prompt = buildPrompt()
    ;['D20_Bookmark+Share', 'Favorite', 'Recent', 'Snapshots', 'Bookmarks', 'Insights', 'Subscriptions',
      'Cards', 'Browse Folders', 'bookmark list', 'bookmark datetime', 'Record the exact bookmark date as displayed',
      'If the UI also displays a time, record it too', 'Share list'].forEach(text => expect(prompt).toContain(text))
  })

  it('includes every canonical screenshot checkpoint', () => {
    const names = ['01-library-home.png', '02-dashboard-entry.png', '03-dashboard-authoring.png',
      '04-dashboard-filter-panel.png', '05-dashboard-date-picker.png', '06-report-view.png',
      '07-report-authoring.png', '08-report-filter-panel.png', '09-report-format-panel.png',
      '10-report-theme-panel.png', '11-report-prompt-dialog.png', '12-report-result-grid.png',
      '13-library-returned.png', '14-library-favorite.png', '15-library-recent.png',
      '16-library-snapshots.png', '17-library-bookmarks.png', '18-library-insights.png',
      '19-library-subscriptions.png', '20-library-cards.png', '21-library-browse-folders.png',
      '22-bookmark-share-dashboard.png', '23-toolbar-bookmark-list.png', '24-toolbar-share-list.png',
      '25-library-final.png']
    names.forEach(name => expect(buildPrompt()).toContain(name))
  })

  it('uses committed exact-object discovery', () => {
    ;['exact visible Home card', 'committed Global Search', 'press Enter', 'owner and modified metadata']
      .forEach(text => expect(buildPrompt()).toContain(text))
  })
})
