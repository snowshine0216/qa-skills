import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AUTOMATION_HEADING,
  E2E_COLUMNS,
  E2E_HEADING,
  EMPTY_E2E_SENTENCE,
} from '../../../../qa-plan-orchestrator/scripts/lib/automationSuggestions/renderAutomationSuggestions.mjs'
import { semanticIdFor } from '../../../../qa-plan-orchestrator/scripts/lib/risk/semanticId.mjs'
import {
  E2E_MISSING_HEADING,
  E2E_UNPARSEABLE,
  E2E_ZERO_LIBRARY,
  adaptE2eExtractToRequirements,
  consumeE2eSuggestions,
  freezeObjects,
  freezePurpose,
  matchSelectedCases,
} from '../../lib/inputs/e2eSuggestions.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const readFixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')

const LIBRARY_ROW = Object.freeze({
  change_id: 'PR-9122',
  surface: 'Library-Report',
  mode: 'consumption',
  transition: 'keep report SQL View coverage',
  oracle: 'SQL View result',
  sentinel: 'SQL View rows persist',
  fixture_role: 'SQL View report',
  skip: '—',
  state: 'merged',
})

const SKIP_ROW = Object.freeze({
  change_id: 'PR-13466',
  surface: 'iServer',
  mode: '—',
  transition: '—',
  oracle: '—',
  sentinel: '—',
  fixture_role: '—',
  skip: 'iServer is not Library; qa-wdio-author authors Library WDIO only',
  state: 'merged',
})

const PROTOTYPE_PURPOSES = Object.freeze([
  'Library-Report [authoring]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.',
  'Library-Report [consumption]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.',
  'Library-Report [authoring]: pause the grid. Oracle: executionTime / L LTS. Sentinel: pause returns before timestamp branch.',
  'Library-Report [consumption]: change a report filter after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.',
  'Library-Report [consumption]: change a selector after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.',
  'Library-Report [consumption]: first Library open of a grid report. Oracle: unescaped {{time}}. Sentinel: no HTML-escape artifacts in visible time.',
])

function pipeRow(row) {
  return `| ${E2E_COLUMNS.map((name) => row[name]).join(' | ')} |`
}

function table(rows) {
  const header = `| ${E2E_COLUMNS.join(' | ')} |`
  const separator = `| ${E2E_COLUMNS.map(() => '---').join(' | ')} |`
  return [header, separator, ...rows.map(pipeRow)].join('\n')
}

function planWithE2e(body, { unit = false } = {}) {
  const unitBlock = unit
    ? '### Unit-coverage suggestions\n\nNo unit-coverage suggestions\n\n'
    : ''
  return [
    '# Feature QA Plan',
    '',
    '## Coverage Draft',
    '',
    '- EndToEnd',
    '',
    AUTOMATION_HEADING,
    '',
    `${unitBlock}${E2E_HEADING}`,
    '',
    body,
    '',
  ].join('\n')
}

describe('consumeE2eSuggestions missing heading', () => {
  it('fails closed when the leftover comprehensive plan has no Automation suggestions', () => {
    const result = consumeE2eSuggestions(readFixture('qa_plan_no_automation.md'))
    expect(result).toEqual({
      ok: false,
      missing: [E2E_MISSING_HEADING],
      extract: null,
    })
  })

  it('fails closed when the parent ## is present but ### E2e-coverage suggestions is not', () => {
    const plan = [
      AUTOMATION_HEADING,
      '',
      '### Unit-coverage suggestions',
      '',
      'No unit-coverage suggestions',
      '',
    ].join('\n')
    expect(consumeE2eSuggestions(plan).missing).toEqual([E2E_MISSING_HEADING])
  })
})

describe('consumeE2eSuggestions unparseable', () => {
  it('rejects the empty-state sentence mixed with a table', () => {
    const plan = planWithE2e(`${EMPTY_E2E_SENTENCE}\n\n${table([LIBRARY_ROW])}`)
    expect(consumeE2eSuggestions(plan).missing).toEqual([E2E_UNPARSEABLE])
  })

  it('rejects header plus separator with zero data rows', () => {
    const header = `| ${E2E_COLUMNS.join(' | ')} |`
    const separator = `| ${E2E_COLUMNS.map(() => '---').join(' | ')} |`
    expect(consumeE2eSuggestions(planWithE2e(`${header}\n${separator}`)).missing)
      .toEqual([E2E_UNPARSEABLE])
  })

  it('rejects extra prose under the e2e heading', () => {
    expect(consumeE2eSuggestions(planWithE2e('See CIF.')).missing).toEqual([E2E_UNPARSEABLE])
  })

  it('rejects extra or missing headers', () => {
    const extra = '| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state | extra |'
    const missing = '| change_id | surface | skip |'
    const separator = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
    expect(consumeE2eSuggestions(planWithE2e(`${extra}\n${separator}\n${pipeRow(LIBRARY_ROW)}`)).missing)
      .toEqual([E2E_UNPARSEABLE])
    expect(consumeE2eSuggestions(planWithE2e(`${missing}\n| --- | --- | --- |\n| a | b | c |`)).missing)
      .toEqual([E2E_UNPARSEABLE])
  })

  it('rejects an empty skip cell', () => {
    const row = { ...LIBRARY_ROW, skip: '' }
    expect(consumeE2eSuggestions(planWithE2e(table([row]))).missing).toEqual([E2E_UNPARSEABLE])
  })

  it('rejects duplicate Library uniqueness and duplicate skip keys', () => {
    const duplicateLibrary = { ...LIBRARY_ROW, change_id: 'PR-other' }
    expect(consumeE2eSuggestions(planWithE2e(table([LIBRARY_ROW, duplicateLibrary]))).missing)
      .toEqual([E2E_UNPARSEABLE])
    const duplicateSkip = { ...SKIP_ROW, mode: 'authoring' }
    expect(consumeE2eSuggestions(planWithE2e(table([LIBRARY_ROW, SKIP_ROW, duplicateSkip]))).missing)
      .toEqual([E2E_UNPARSEABLE])
  })
})

describe('consumeE2eSuggestions zero Library', () => {
  it('halts on the empty-state sentence', () => {
    const result = consumeE2eSuggestions(planWithE2e(EMPTY_E2E_SENTENCE))
    expect(result).toEqual({
      ok: false,
      missing: [E2E_ZERO_LIBRARY],
      extract: null,
    })
    expect(result.missing.join('\n')).toContain('0 Library-authorable E2e-coverage suggestions')
    expect(result.missing.join('\n')).toContain('qa_plan_final.md')
    expect(result.missing.join('\n')).toContain(E2E_HEADING)
  })

  it('halts when the table is only skip rows', () => {
    const result = consumeE2eSuggestions(planWithE2e(table([SKIP_ROW])))
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([E2E_ZERO_LIBRARY])
    expect(result.extract).toBeNull()
  })
})

describe('consumeE2eSuggestions freeze', () => {
  it('does not halt when the unit ### is missing', () => {
    const result = consumeE2eSuggestions(planWithE2e(table([LIBRARY_ROW])))
    expect(result.ok).toBe(true)
    expect(result.missing).toEqual([])
    expect(result.extract.selected_cases).toEqual([{
      purpose: freezePurpose(LIBRARY_ROW),
      objects: freezeObjects(LIBRARY_ROW),
    }])
    expect(result.extract.skips).toEqual([])
  })

  it('still freezes when a unit ### is present', () => {
    const result = consumeE2eSuggestions(planWithE2e(table([LIBRARY_ROW]), { unit: true }))
    expect(result.ok).toBe(true)
    expect(result.extract.selected_cases).toHaveLength(1)
  })

  it('trims cells before classify, uniqueness, and freeze', () => {
    const padded = {
      ...LIBRARY_ROW,
      change_id: '  PR-9122  ',
      surface: '  Library-Report  ',
      mode: '  consumption  ',
      transition: '  keep report SQL View coverage  ',
      oracle: '  SQL View result  ',
      sentinel: '  SQL View rows persist  ',
      fixture_role: '  SQL View report  ',
      skip: '  —  ',
      state: '  merged  ',
    }
    const result = consumeE2eSuggestions(planWithE2e(table([padded])))
    expect(result.ok).toBe(true)
    expect(result.extract.selected_cases[0].purpose).toBe(freezePurpose(LIBRARY_ROW))
    expect(result.extract.selected_cases[0].objects).toEqual(['SQL View report'])
  })

  it('freezes objects as [] when fixture_role is — and keeps table order with skips', () => {
    const emptyRole = { ...LIBRARY_ROW, fixture_role: '—' }
    const later = {
      ...LIBRARY_ROW,
      mode: 'authoring',
      fixture_role: 'filter-grid',
    }
    const result = consumeE2eSuggestions(planWithE2e(table([emptyRole, SKIP_ROW, later])))
    expect(result.ok).toBe(true)
    expect(result.extract.selected_cases).toEqual([
      { purpose: freezePurpose(emptyRole), objects: [] },
      { purpose: freezePurpose(later), objects: ['filter-grid'] },
    ])
    expect(result.extract.skips).toEqual([{
      change_id: SKIP_ROW.change_id,
      surface: SKIP_ROW.surface,
      reason: SKIP_ROW.skip,
    }])
  })

  it('freezes prototype-20 Library rows byte-for-byte and one skip', () => {
    const result = consumeE2eSuggestions(readFixture('prototype-20-e2e.md'))
    expect(result.ok).toBe(true)
    expect(result.extract.selected_cases.map((row) => row.purpose)).toEqual(PROTOTYPE_PURPOSES)
    expect(result.extract.selected_cases.map((row) => row.objects)).toEqual([
      ['normal-grid'],
      ['normal-grid'],
      ['normal-grid'],
      ['filter-grid'],
      ['selector-grid'],
      ['normal-grid'],
    ])
    expect(result.extract.skips).toEqual([{
      change_id: 'PR-13466',
      surface: 'iServer',
      reason: 'iServer is not Library; qa-wdio-author authors Library WDIO only',
    }])
    expect(JSON.stringify(result.extract)).not.toMatch(/[0-9A-F]{32}/)
  })
})

describe('matchSelectedCases', () => {
  const extract = {
    selected_cases: [
      { purpose: freezePurpose(LIBRARY_ROW), objects: ['SQL View report'] },
    ],
    skips: [],
  }

  it('passes when count, order, purpose, and objects match', () => {
    expect(matchSelectedCases(extract, [
      { id: 'TC81200_1', purpose: extract.selected_cases[0].purpose, objects: ['SQL View report'] },
    ])).toEqual({ ok: true, errors: [] })
  })

  it('fails closed when the extract is missing', () => {
    const result = matchSelectedCases(null, extract.selected_cases)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/extract is missing/i)
  })

  it('fails on count, order, purpose, or objects disagreement', () => {
    expect(matchSelectedCases(extract, []).ok).toBe(false)
    expect(matchSelectedCases(extract, [
      { purpose: 'wrong', objects: ['SQL View report'] },
    ]).errors.join('\n')).toMatch(/purpose/)
    expect(matchSelectedCases(extract, [
      { purpose: extract.selected_cases[0].purpose, objects: ['other'] },
    ]).errors.join('\n')).toMatch(/objects/)
    const two = {
      selected_cases: [
        extract.selected_cases[0],
        { purpose: freezePurpose({ ...LIBRARY_ROW, mode: 'authoring' }), objects: [] },
      ],
    }
    const swapped = [two.selected_cases[1], two.selected_cases[0]]
    expect(matchSelectedCases(two, swapped).ok).toBe(false)
  })
})

describe('adaptE2eExtractToRequirements', () => {
  it('turns frozen library extract rows into exact-key WDIO requirements', () => {
    const purpose = freezePurpose(LIBRARY_ROW)
    const result = adaptE2eExtractToRequirements({
      selected_cases: [{ purpose, objects: freezeObjects(LIBRARY_ROW) }],
    })
    expect(result.ok).toBe(true)
    expect(result.requirements).toEqual([{
      id: semanticIdFor('req', { purpose }),
      source_kind: 'e2e_table',
      title: purpose,
      priority: 'P2',
      targets: [{ surface: 'Library-Report', mode: 'consumption' }],
      steps: [],
    }])
  })

  it('keeps table order across multiple extract rows', () => {
    const first = freezePurpose(LIBRARY_ROW)
    const later = freezePurpose({ ...LIBRARY_ROW, mode: 'authoring' })
    const result = adaptE2eExtractToRequirements({
      selected_cases: [
        { purpose: first, objects: [] },
        { purpose: later, objects: ['filter-grid'] },
      ],
    })
    expect(result.requirements.map((row) => row.title)).toEqual([first, later])
    expect(result.requirements.map((row) => row.targets[0].mode)).toEqual([
      'consumption',
      'authoring',
    ])
  })
})
