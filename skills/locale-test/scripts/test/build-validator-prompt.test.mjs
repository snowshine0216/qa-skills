// skills/locale-test/scripts/test/build-validator-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildValidatorPrompt } from '../lib/build-validator-prompt.mjs'

const locale = {
  locale: 'nl-BE',
  language: 'Dutch (Belgium)',
  numberFormat: '1.234.567,89',
  datetimeFormat1: 'd/MM/yyyy H:mm:ss',
  datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
  filterPanelExpected: '16/05/2021 00:00:00',
}
const inputs = {
  numberValue: '1.234,44',
  datetimeValue: '15/03/2022 21:01:15',
  datetimeValue2: '2022-05-16 21:01:15',
}
const extracted = {
  libraryHomeLanguageObservation: 'UI was in Dutch, nav labels in Dutch',
  libraryHomeDatetimeObservation: '15/03/2024 10:22:00',
  prompt3ElementListFormat: 'DD/MM/YYYY',
  filterPanelDateObservation: 'Na 16/05/2022',
  resultGridDateFormat: 'DD/MM/YYYY',
  resultGridNumberFormat: '1.234,44',
  firstRowDate: '16/05/2022 10:00:00',
  firstRowCost: '41.798,53',
  repromptCompleted: true,
  repromptFirstRowDate: '16/05/2022 21:01:15',
  repromptFirstRowCost: '41.798,53',
  uiStrings: {
    libraryHome: {
      pageHeading: 'Bibliotheek',
      sidebarButton: 'Zijbalk tonen',
      sortButton: 'Sorteren op: Datum bekeken',
      createButton: 'Nieuw maken',
      favoritesHeading: 'Favorieten (5)',
      homeHeading: 'Startpagina (233)',
      viewedLabel: 'Bekeken',
    },
    promptDialog: {
      dialogTitle: 'Vraag',
      indexLabel: 'Index',
      applyButton: 'Toepassen',
      cancelButton: 'Annuleren',
      viewSummaryLabel: 'Samenvatting weergeven',
      availableLabel: 'Beschikbaar:',
      selectedLabel: 'Geselecteerd:',
      matchCaseLabel: 'Hoofdlettergevoelig',
      operatorLabel: 'Groter dan of gelijk aan',
    },
    dashboardPage: {
      filtersLabel: 'FILTERS (1)',
      filterPanelTitle: 'Filtergegevens',
      addFiltersButton: 'Filters toevoegen',
      clearAllButton: 'Alle filters wissen',
      filterQualifier: 'Na',
      repromptButton: 'Opnieuw vragen',
      viewAllLink: 'Alles weergeven',
    },
  },
}
const snapshotPaths = {
  libraryHome: '/tmp/01-library-home.png',
  promptEmpty: '/tmp/02-prompt-empty.png',
  prompt3List: '/tmp/02b-prompt3-list.png',
  promptFilled: '/tmp/03-prompt-filled.png',
  resultFull: '/tmp/04-result-full.png',
  resultCloseup: '/tmp/05-result-closeup.png',
  repromptFilled: '/tmp/06-reprompt-filled.png',
  repromptResult: '/tmp/07-reprompt-result.png',
}

const checkpointText = (prompt, startHeading, nextHeading) => {
  const start = prompt.indexOf(startHeading)
  const end = prompt.indexOf(nextHeading, start)
  return prompt.slice(start, end)
}

describe('buildValidatorPrompt', () => {
  it('includes locale code and language', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('nl-BE')
    expect(p).toContain('Dutch (Belgium)')
  })

  it('includes expected format patterns', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('1.234.567,89')
    expect(p).toContain('d/MM/yyyy H:mm:ss')
    expect(p).toContain('yyyy-MM-dd H:mm:ss')
    expect(p).toContain('16/05/2021 00:00:00')
  })

  it('does not require the prompt time to become a filter', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })

    expect(p).toContain('time component cannot become a filter')
    expect(p).toContain('do not require the filter panel value to equal the submitted prompt datetime')
  })

  it('includes all extracted format fields', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('UI was in Dutch')
    expect(p).toContain('15/03/2024 10:22:00')
    expect(p).toContain('Na 16/05/2022')
    expect(p).toContain('1.234,44')
  })

  it('includes captured UI strings from all 3 locations', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    // library home
    expect(p).toContain('Bibliotheek')
    expect(p).toContain('Nieuw maken')
    expect(p).toContain('Bekeken')
    // prompt dialog
    expect(p).toContain('Vraag')
    expect(p).toContain('Toepassen')
    expect(p).toContain('Beschikbaar:')
    // dashboard page
    expect(p).toContain('Filtergegevens')
    expect(p).toContain('Alle filters wissen')
    expect(p).toContain('Opnieuw vragen')
  })

  it('requests JSON output with passed, checks, findings keys', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('"passed"')
    expect(p).toContain('"checks"')
    expect(p).toContain('"findings"')
  })

  it('includes all 12 check names', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('Prompt 3 element list datetime format')
    expect(p).toContain('Filter panel datetime format')
    expect(p).toContain('Result grid datetime format')
    expect(p).toContain('Result grid number format')
    expect(p).toContain('First row date value')
    expect(p).toContain('First row cost value')
    expect(p).toContain('Reprompt completed')
    expect(p).toContain('Reprompt first row date value')
    expect(p).toContain('Reprompt first row cost value')
    expect(p).toContain('Library home UI strings')
    expect(p).toContain('Prompt dialog UI strings')
    expect(p).toContain('Dashboard page UI strings')
  })

  it('includes first row captured values and expected reference values', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('16/05/2022 10:00:00')  // firstRowDate
    expect(p).toContain('41.798,53')              // firstRowCost
    expect(p).toContain('16/05/2022 21:01:15')   // repromptFirstRowDate
    expect(p).toContain('May 16, 2022')           // expected date reference
    expect(p).toContain('$41,798.53')             // expected cost reference
  })

  it('compares the grid 1 first row by locale-formatted calendar date only', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    const check = checkpointText(
      p,
      '5. **First row date value (grid 1)**',
      '5b. **First row date value (grid 2)**',
    )

    expect(check).toContain('Compare only the calendar date')
    expect(check).toContain('May 16, 2022')
    expect(check).toContain('Ignore any displayed time component')
    expect(check).not.toContain('equal May 16 2022 9:01:15 PM')
    expect(p).toContain(
      '<displayed calendar date vs expected May 16 2022 using the date portion of datetimeFormat1; state that time was ignored>',
    )
  })

  it('compares the reprompt first row by locale-formatted calendar date only', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    const check = checkpointText(
      p,
      '8. **Reprompt first row date value**',
      '9. **Reprompt first row cost value**',
    )

    expect(check).toContain('Compare only the calendar date')
    expect(check).toContain('May 17, 2022')
    expect(check).toContain('Ignore any displayed time component')
    expect(p).toContain(
      '<displayed calendar date vs expected May 17 2022 using the date portion of datetimeFormat1; state that time was ignored>',
    )
  })

  it('includes datetime input and reprompt values', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('15/03/2022 21:01:15')   // datetimeValue
    expect(p).toContain('2022-05-16 21:01:15')    // datetimeValue2
    expect(p).toContain('May 15 2022 9:01:15 PM') // reference in check text
  })

  it('includes all 8 snapshot paths including reprompt', () => {
    const p = buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths })
    expect(p).toContain('/tmp/01-library-home.png')
    expect(p).toContain('/tmp/02b-prompt3-list.png')
    expect(p).toContain('/tmp/05-result-closeup.png')
    expect(p).toContain('/tmp/06-reprompt-filled.png')
    expect(p).toContain('/tmp/07-reprompt-result.png')
  })
})
