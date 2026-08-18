import { describe, expect, it } from 'vitest'
import { buildScenario2ValidatorPrompt } from '../lib/build-scenario2-validator-prompt.mjs'

const locale = {
  locale: 'zh-CN',
  language: 'Chinese (Simplified)',
  numberFormat: '1,234,567.89',
  datetimeFormat1: 'yyyy-M-d H:mm:ss',
  datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
  filterPanelExpected: '2021-05-15 上午 12:00:00',
}
const extracted = {
  libraryHome: { uiObservation: 'Chinese Library UI' },
  dashboardAuthoring: { uiObservation: 'Chinese UI', gridDateObservation: '2022-5-16 0:00:00', gridNumberObservation: '$41,798.53' },
  dashboardFilter: { uiObservation: '筛选数据', dayDatetimeObservation: '2021-05-15 上午 12:00:00', costNumberObservation: '$41,798.53', datePickerUiObservation: '五月 今天', datePickerValueObservation: '2022-05-15' },
  dashboardGrids: {
    first: { datetimeObservation: '2022-5-16 0:00:00', numberObservation: '$41,798.53' },
    second: { datetimeObservation: '2024-1-1 0:00:00', numberObservation: '1,234.56' },
  },
  reportView: { uiObservation: 'Chinese report UI', gridDateObservation: '2022-5-16 0:00:00', gridNumberObservation: '$41,798.53' },
  reportAuthoring: { editorUiObservation: 'Chinese editor UI', filterPanelUiObservation: 'Chinese filter UI', filterPanelDatetimeObservation: '2020-05-12 00:00:00', filterPanelNumberObservation: '$12,345.67', formatPanelUiObservation: 'Chinese format UI', themePanelUiObservation: 'Chinese theme UI' },
  reportPrompt: { uiObservation: 'Chinese prompt UI', datetimeObservation: '2022-05-15 00:00:00', numberObservation: '12345.67' },
  reportResult: { gridDateObservation: '2020-05-13 00:00:00', gridNumberObservation: '$23,060.39' },
  libraryBlades: {
    favoriteUiObservation: '收藏夹', recentUiObservation: '最近', snapshotsUiObservation: '快照',
    bookmarksUiObservation: '书签', insightsUiObservation: '洞察', subscriptionsUiObservation: '订阅',
    cardsUiObservation: '卡片', browseFoldersUiObservation: '浏览文件夹',
  },
  libraryToolbar: { dashboardUiObservation: 'Chinese dashboard', bookmarkListUiObservation: '书签', bookmarkDatetimeObservation: '2026-08-17 22:00:00', shareListUiObservation: '共享' },
  returnedToLibraryHome: true,
}
const snapshotPaths = { libraryHome: '/tmp/01.png', reportPrompt: '/tmp/11.png' }
const expected = {
  dashboardFilterDate: '2021-05-15',
  reportPromptDate: '2020-05-12',
  reportPromptNumber: '12345.67',
}

describe('buildScenario2ValidatorPrompt', () => {
  it('includes locale formats and extracted evidence', () => {
    const prompt = buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths })

    expect(prompt).toContain('zh-CN')
    expect(prompt).toContain('1,234,567.89')
    expect(prompt).toContain('yyyy-M-d H:mm:ss')
    expect(prompt).toContain('Report prompt date format: yyyy-MM-dd')
    expect(prompt).toContain('2020-05-12')
    expect(prompt).toContain('$41,798.53')
    expect(prompt).toContain('2021-05-15 上午 12:00:00')
  })

  it('compares only dates for the filter panel and prompt', () => {
    const prompt = buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths })

    expect(prompt).toContain('Dashboard Day filter date format')
    expect(prompt).toContain('Report prompt date format')
    expect(prompt).toContain('compare only the calendar date')
    expect(prompt).toContain('Ignore the displayed time and day-period wording')
  })

  it('does not require grouping separators for the three exempt number checks', () => {
    const prompt = buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths })

    expect(prompt).toContain('Dashboard Cost number format')
    expect(prompt).toContain('Report Filter panel metric number format')
    expect(prompt).toContain('Report prompt default number value')
    expect(prompt.match(/Do not compare grouping separators/g)).toHaveLength(3)
    expect(prompt).toContain('12345.67')
  })

  it('accepts period grouping for fr-BE grid number checks', () => {
    const prompt = buildScenario2ValidatorPrompt({
      locale: {
        ...locale,
        locale: 'fr-BE',
        language: 'French (Belgium)',
        numberFormat: '1 234 567,89',
      },
      expected,
      extracted,
      snapshotPaths,
    })

    expect(prompt).toContain('For fr-BE number-format checks')
    expect(prompt).toContain('accept a period as the grouping separator')
  })

  it('defines checks for all Scenario 2 surfaces', () => {
    const prompt = buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths })
    const checks = [
      'Library home UI language',
      'Dashboard authoring UI language',
      'Dashboard Day filter date format',
      'Dashboard date picker UI language',
      'Dashboard date picker value format',
      'Dashboard Cost number format',
      'Dashboard grid 1 datetime format',
      'Dashboard grid 1 number format',
      'Dashboard grid 2 datetime format',
      'Report view UI language',
      'Report grid datetime format',
      'Report grid number format',
      'Report editor UI language',
      'Report Filter panel UI language',
      'Report Filter panel datetime format',
      'Report Filter panel metric number format',
      'Report Format panel UI language',
      'Report Theme panel UI language',
      'Report prompt UI language',
      'Report prompt date format',
      'Report prompt default number value',
      'Report result grid datetime format',
      'Report result grid number format',
      'Library Favorite blade UI language',
      'Library Recent blade UI language',
      'Library Snapshots blade UI language',
      'Library Bookmarks blade UI language',
      'Library Insights blade UI language',
      'Library Subscriptions blade UI language',
      'Library Cards blade UI language',
      'Library Browse Folders blade UI language',
      'Dashboard bookmark toolbar UI language',
      'Dashboard bookmark datetime format',
      'Dashboard Share toolbar UI language',
      'Returned to Library home',
    ]

    checks.forEach(name => expect(prompt).toContain(name))
    expect(prompt).not.toContain('- Dashboard grid 2 number format')
  })

  it('requests structured validation JSON', () => {
    const prompt = buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths })

    expect(prompt).toContain('"passed"')
    expect(prompt).toContain('"checks"')
    expect(prompt).toContain('"findings"')
  })
})
