import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { generatorVisibleTraceabilityRows } from '../../lib/changeImpact/githubTraceability.mjs'
import { mintFindings } from '../../lib/changeImpact/mintFindings.mjs'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'
import { scoreFindings } from '../../lib/changeImpact/scoreFindings.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  pr13466Row,
  pr1655Row,
  traceabilityTable,
} from './fixtures/traceabilityTable.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const coveringLeaves = readFileSync(join(here, 'fixtures/coveringLeaves.md'), 'utf8')
const prototype = readFileSync(
  join(here, '../../../../../.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/18-change-impact-findings-bcin-9016.md'),
  'utf8',
)

const AUTHORING = '[happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar'
const CONSUMPTION = '[happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar'
const PAUSE = '[interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated'
const TRUTHY = 'Truthy Last Updated renders locale-formatted time beside row and column counts'
const ISERVER_OOS = 'iServer document-instance JSON last-update emission is out of scope'

function reducedAtoms(overrides = {}) {
  const rows = [
    pr1655Row(overrides.pr1655),
    pr13466Row(overrides.pr13466),
  ]
  return mintFindings(generatorVisibleTraceabilityRows(traceabilityTable(rows)), LIBRARY_REPORT_MATRIX)
}

function bySubject(rows, kind, subject) {
  return rows.find((row) => row.kind === kind && row.subject === subject)
}

describe('scoreFindings', () => {
  it('marks merged unmet as block and open unmet as warn', () => {
    const merged = scoreFindings([
      { change_id: 'PR-1', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch', mint: 'changed_condition', state: 'merged' },
    ], '## Coverage Draft\n- EndToEnd\n    - x\n        * <P0> [happy-path] Unrelated happy path\n            - Do the happy thing\n                - It works\n')
    expect(merged[0]).toMatchObject({ status: 'block', reason: 'missing-cover', covers: '—' })

    const open = scoreFindings([
      { change_id: 'PR-1', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch', mint: 'changed_condition', state: 'open' },
    ], '## Coverage Draft\n- EndToEnd\n    - x\n        * <P0> [happy-path] Unrelated happy path\n            - Do the happy thing\n                - It works\n')
    expect(open[0]).toMatchObject({ status: 'warn', reason: 'missing-cover', covers: '—' })
    expect(open[0].status).not.toBe('block')
  })

  it('covers named-coordinate-drop, pause fallback, iServer oos, and mixed stand-in-oracle from prototype leaves', () => {
    const scored = scoreFindings(reducedAtoms(), coveringLeaves)
    expect(bySubject(scored, 'named-coordinate-drop', 'Library-Report/authoring')).toMatchObject({
      state: 'merged',
      status: 'covered',
      reason: '—',
    })
    expect(bySubject(scored, 'named-coordinate-drop', 'Library-Report/authoring').covers).toContain(AUTHORING)
    expect(bySubject(scored, 'named-coordinate-drop', 'Library-Report/authoring').covers).toContain(PAUSE)
    expect(bySubject(scored, 'named-coordinate-drop', 'Library-Report/consumption')).toMatchObject({
      status: 'covered',
      reason: '—',
    })
    expect(bySubject(scored, 'named-coordinate-drop', 'Library-Report/consumption').covers).toContain(CONSUMPTION)
    expect(bySubject(scored, 'unexercised-fallback', 'pause mode still returns before that branch')).toMatchObject({
      status: 'covered',
      covers: PAUSE,
      reason: '—',
    })
    const oracle = bySubject(scored, 'unbound-oracle', 'executionTime / L LTS')
    expect(oracle).toMatchObject({
      mint: 'regression_oracle',
      status: 'block',
      reason: 'stand-in-oracle',
    })
    expect(oracle.covers.split('; ')).toEqual(expect.arrayContaining([CONSUMPTION, AUTHORING, TRUTHY]))
    expect(bySubject(scored, 'named-coordinate-drop', 'iServer')).toMatchObject({
      status: 'oos',
      covers: ISERVER_OOS,
      reason: 'unsupported-execution-unit',
    })
  })

  it('allows one concrete scenario to cover multiple minted atoms', () => {
    const scored = scoreFindings(reducedAtoms(), coveringLeaves)
    const coordinate = bySubject(scored, 'named-coordinate-drop', 'Library-Report/authoring')
    const fallback = bySubject(scored, 'unexercised-fallback', 'pause mode still returns before that branch')

    expect(coordinate.status).toBe('covered')
    expect(fallback.status).toBe('covered')
    expect(coordinate.covers).toContain(PAUSE)
    expect(fallback.covers).toBe(PAUSE)
  })

  it('does not oos kinds other than named-coordinate-drop', () => {
    const scored = scoreFindings([
      { change_id: 'PR-9', kind: 'unexercised-fallback', subject: 'iServer', mint: 'changed_condition', state: 'merged' },
    ], coveringLeaves)
    expect(scored[0].status).not.toBe('oos')
  })

  it('marks collapsed-transition as or-combined when one title still says A or B', () => {
    const plan = `## Coverage Draft
- EndToEnd
    - Transitions
        * <P0> Filter or selector change restores the footer
            - Apply the report filter or selector
                - The footer updates
`
    const scored = scoreFindings([
      { change_id: 'PR-2', kind: 'collapsed-transition', subject: 'report filter applied', mint: 'state_transition', state: 'merged' },
      { change_id: 'PR-2', kind: 'collapsed-transition', subject: 'selector changed', mint: 'state_transition', state: 'merged' },
    ], plan)
    expect(scored.every((row) => row.reason === 'or-combined' && row.status === 'block')).toBe(true)
  })

  it('marks a happy-path clause as fallback-buried', () => {
    const plan = `## Coverage Draft
- EndToEnd
    - Footer
        * <P0> [happy-path] Open a Library grid and pause still returns before that branch
            - Open the report and pause it as a clause of the happy path
                - The footer still shows Last Updated
`
    const scored = scoreFindings([
      { change_id: 'PR-1655', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch', mint: 'changed_condition', state: 'merged' },
    ], plan)
    expect(scored[0]).toMatchObject({ status: 'block', reason: 'fallback-buried' })
  })

  it('reproduces prototype 18 header and pinned kinds/subjects/statuses', () => {
    const header = prototype.split('\n').find((line) => line.startsWith('| change_id |'))
    const scored = scoreFindings(reducedAtoms(), coveringLeaves)
    const pinned = [
      bySubject(scored, 'named-coordinate-drop', 'Library-Report/authoring'),
      bySubject(scored, 'named-coordinate-drop', 'Library-Report/consumption'),
      bySubject(scored, 'unexercised-fallback', 'pause mode still returns before that branch'),
      bySubject(scored, 'unbound-oracle', 'executionTime / L LTS'),
      bySubject(scored, 'named-coordinate-drop', 'iServer'),
    ]
    const rendered = renderFindings(pinned)
    expect(rendered.split('\n')[2]).toBe(header)
    expect(pinned.map((row) => `${row.kind}:${row.subject}:${row.status}:${row.reason}`)).toEqual([
      'named-coordinate-drop:Library-Report/authoring:covered:—',
      'named-coordinate-drop:Library-Report/consumption:covered:—',
      'unexercised-fallback:pause mode still returns before that branch:covered:—',
      'unbound-oracle:executionTime / L LTS:block:stand-in-oracle',
      'named-coordinate-drop:iServer:oos:unsupported-execution-unit',
    ])
  })
})
