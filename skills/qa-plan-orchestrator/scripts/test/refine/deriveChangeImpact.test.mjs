import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { generatorVisibleTraceabilityRows } from '../../lib/changeImpact/githubTraceability.mjs'
import { mintFindings } from '../../lib/changeImpact/mintFindings.mjs'
import {
  EMPTY_STATE_SENTENCE,
  FINDINGS_HEADING,
  insertChangeImpactSection,
  renderFindings,
} from '../../lib/changeImpact/renderFindings.mjs'
import { scoreFindings } from '../../lib/changeImpact/scoreFindings.mjs'
import { deriveChangeImpact } from '../../lib/refine/deriveChangeImpact.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from '../changeImpact/fixtures/traceabilityTable.mjs'

const coveringLeaves = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../changeImpact/fixtures/coveringLeaves.md'),
  'utf8',
)

const COVERING_TITLE = 'Truthy Last Updated renders locale-formatted time beside row and column counts'
const COVERING_BODY = 'The footer uses the translated Last Updated template'
const ORACLE_ROW = '| PR-1655 | unbound-oracle | executionTime / L LTS |'

function planWithPr1655Findings() {
  const atoms = mintFindings(
    generatorVisibleTraceabilityRows(traceabilityTable([pr1655Row()])),
    LIBRARY_REPORT_MATRIX,
  )
  return insertChangeImpactSection(coveringLeaves, renderFindings(scoreFindings(atoms, coveringLeaves)))
}

describe('deriveChangeImpact', () => {
  it('drops a gone mint row from Change-impact findings and keeps the covering scenario', () => {
    const before = planWithPr1655Findings()
    expect(before).toContain(ORACLE_ROW)
    expect(before).toContain(COVERING_TITLE)
    expect(before).toContain(COVERING_BODY)

    const derived = deriveChangeImpact({
      plan: before,
      traceabilityText: traceabilityTable([pr1655Row({
        surfaces: '—',
        state_transition: '—',
        regression_oracle: '—',
        changed_condition: '—',
        boundary: '—',
      })]),
      platformMatrix: LIBRARY_REPORT_MATRIX,
      frozenBound: false,
      generator: 'simplified',
    })

    const findings = derived.slice(derived.indexOf(FINDINGS_HEADING), derived.indexOf('## Journey Synthesis Table') >= 0
      ? derived.indexOf('## Journey Synthesis Table')
      : derived.length)
    expect(findings).not.toContain(ORACLE_ROW)
    expect(findings).not.toContain('PR-1655')
    expect(derived).toContain(COVERING_TITLE)
    expect(derived).toContain(COVERING_BODY)
  })

  it('adds a new mint row into Change-impact findings', () => {
    const before = insertChangeImpactSection(coveringLeaves, renderFindings([]))
    expect(before).toContain(EMPTY_STATE_SENTENCE)
    expect(before).not.toContain(ORACLE_ROW)

    const derived = deriveChangeImpact({
      plan: before,
      traceabilityText: traceabilityTable([pr1655Row()]),
      platformMatrix: LIBRARY_REPORT_MATRIX,
      frozenBound: false,
      generator: 'simplified',
    })
    expect(derived).toContain(ORACLE_ROW)
    expect(derived).toContain(COVERING_TITLE)
  })

  it('leaves a frozen-bound plan byte-identical even when traceability would mint different atoms', () => {
    const before = planWithPr1655Findings()
    const derived = deriveChangeImpact({
      plan: before,
      traceabilityText: '',
      platformMatrix: LIBRARY_REPORT_MATRIX,
      frozenBound: true,
      generator: 'simplified',
    })
    expect(derived).toBe(before)
  })

  it('does not insert Change-impact findings for leftover comprehensive', () => {
    expect(coveringLeaves).not.toContain(FINDINGS_HEADING)
    const derived = deriveChangeImpact({
      plan: coveringLeaves,
      traceabilityText: traceabilityTable([pr1655Row()]),
      platformMatrix: LIBRARY_REPORT_MATRIX,
      frozenBound: false,
      generator: 'comprehensive',
    })
    expect(derived).toBe(coveringLeaves)
    expect(derived).not.toContain(FINDINGS_HEADING)
  })

  it('inferred simplified inserts the heading if missing, with the empty-state sentence', () => {
    const plan = [
      '## Coverage Draft',
      '- Core Functional Flows',
      '    - Footer presence contract',
      `        * <P1> ${COVERING_TITLE}`,
      '            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.',
      '                - The footer uses a formatted date and time beside row and column counts.',
      '## Source Traceability Audit',
      '',
      '| source_family |',
      '',
      '## Journey Synthesis Table',
      '',
      '| journey_name |',
    ].join('\n')

    const derived = deriveChangeImpact({
      plan,
      traceabilityText: '',
      platformMatrix: [],
      frozenBound: false,
    })
    expect(derived.indexOf('## Source Traceability Audit')).toBeLessThan(derived.indexOf(FINDINGS_HEADING))
    expect(derived.indexOf(FINDINGS_HEADING)).toBeLessThan(derived.indexOf('## Journey Synthesis Table'))
    expect(derived).toContain(EMPTY_STATE_SENTENCE)
    expect(derived).toContain(`        * <P1> ${COVERING_TITLE}`)
    expect(derived).toContain('The footer uses a formatted date and time beside row and column counts.')
  })

  it('scores covers against the already-applied bodies', () => {
    const strengthened = [
      '## Coverage Draft',
      '- Core Functional Flows',
      '    - Footer presence contract',
      `        * <P1> ${COVERING_TITLE}`,
      '            - Applies to: Library-Report/consumption',
      '            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.',
      '                - The footer uses moment.unix(executionTime) formatted as locale L LTS beside row and column counts.',
    ].join('\n')
    const atoms = mintFindings(
      generatorVisibleTraceabilityRows(traceabilityTable([pr1655Row()])),
      LIBRARY_REPORT_MATRIX,
    )
    const scored = scoreFindings(atoms, strengthened)
    const oracle = scored.find((row) => row.kind === 'unbound-oracle' && row.subject === 'executionTime / L LTS')

    const derived = deriveChangeImpact({
      plan: strengthened,
      traceabilityText: traceabilityTable([pr1655Row()]),
      platformMatrix: LIBRARY_REPORT_MATRIX,
      frozenBound: false,
      generator: 'simplified',
    })
    expect(oracle).toBeDefined()
    expect(derived).toContain(ORACLE_ROW)
    expect(derived).toContain(oracle.covers)
    expect(derived).toContain(`| ${oracle.status} |`)
    if (oracle.reason === 'stand-in-oracle') {
      expect(derived).toContain('stand-in-oracle')
    } else {
      expect(derived).not.toContain('stand-in-oracle')
    }
    expect(oracle.covers).toContain(COVERING_TITLE)
  })
})
