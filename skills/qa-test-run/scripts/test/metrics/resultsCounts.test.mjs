// runFactsOf: a parsed test-results.md (lib/qa-plans/parseRun.mjs) → the run facts a test_run record needs.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseRun } from '../../../../../lib/qa-plans/parseRun.mjs'
import { runFactsOf } from '../../lib/metrics/resultsCounts.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'execution', 'fixtures')
const parsed = (name) => {
  const filePath = join(FIXTURES, `${name}.md`)
  return parseRun({ text: readFileSync(filePath, 'utf8'), filePath })
}

const NULL_FACTS = {
  state: null, build: null,
  counts: { pass: null, fail: null, blocked: null, not_run: null, total: null },
  defect_candidates: null, automation_candidates: null,
}

describe('runFactsOf', () => {
  it('reads a finished run', () => {
    expect(runFactsOf(parsed('finished'))).toEqual({
      state: 'finished', build: 'local fixture',
      counts: { pass: 2, fail: 0, blocked: 0, not_run: 0, total: 2 },
      defect_candidates: 0, automation_candidates: 0,
    })
  })

  it('reads a paused run', () => {
    const facts = runFactsOf(parsed('paused'))
    expect(facts.state).toBe('paused')
    expect(facts.counts).toEqual({ pass: 1, fail: 0, blocked: 1, not_run: 0, total: 2 })
  })

  it('is all null for a missing results file', () => {
    expect(runFactsOf(null)).toEqual(NULL_FACTS)
    expect(runFactsOf(undefined)).toEqual(NULL_FACTS)
  })

  it('keeps a running state and nulls counts when the All row is missing', () => {
    const run = { header: {}, runState: { status: 'running', currentCase: 'TC-03' }, summary: [], defectCandidates: [{}], automationCandidates: [] }
    expect(runFactsOf(run)).toEqual({ ...NULL_FACTS, state: 'running', defect_candidates: 1, automation_candidates: 0 })
  })

  it('maps a state by its first word, lower-case', () => {
    expect(runFactsOf({ runState: { status: 'Finished early' } }).state).toBe('finished')
    expect(runFactsOf({ runState: { status: 'paused: owner' } }).state).toBe('paused')
    expect(runFactsOf({ runState: { status: 'Stalled Somewhere' } }).state).toBe('stalled')
  })
})
