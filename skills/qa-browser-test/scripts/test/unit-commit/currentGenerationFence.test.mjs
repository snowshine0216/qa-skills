import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  canonicalResultSha256, filterCurrentGenerationResults,
} from '../../lib/unit-commit/currentGenerationFence.mjs'

const dirs = []
const makeRunDir = () => {
  const runDir = mkdtempSync(join(tmpdir(), 'current-generation-fence-'))
  dirs.push(runDir)
  return runDir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('filterCurrentGenerationResults', () => {
  it('suppresses stale canonical output while the active attempt output is truncated', async () => {
    const runDir = makeRunDir()
    const id = 'scenario-01'
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '2'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
      scenario_id: id, status: 'pass', generation: 1,
    }))
    writeFileSync(join(runDir, 'scenarios', id, 'attempts', '2', 'result.json'), '{')

    const admitted = await filterCurrentGenerationResults({
      runDir, kind: 'scenario',
      results: [{ id, status: 'pass', generation: 1 }],
      events: [{ kind: 'scenario_start', id, attempt: 2 }],
    })

    expect(admitted).toEqual([])
  })

  it('keeps scenario attempt 2 active when a delayed attempt-1 end arrives', async () => {
    const results = [{ id: 'scenario-01', status: 'pass' }]
    const events = [
      { kind: 'scenario_start', id: 'scenario-01', attempt: 1 },
      { kind: 'scenario_attempt_stalled', id: 'scenario-01', attempt: 1 },
      { kind: 'scenario_start', id: 'scenario-01', attempt: 2 },
      { kind: 'scenario_end', id: 'scenario-01', attempt: 1 },
    ]

    const admitted = await filterCurrentGenerationResults({
      runDir: makeRunDir(), kind: 'scenario', results, events,
    })

    expect(admitted).toEqual([])
  })

  it('keeps the last committed attempt fence across a later stalled generation', async () => {
    const committed = { scenario_id: 'scenario-01', status: 'pass' }
    const lateCanonical = { scenario_id: 'scenario-01', status: 'fail' }
    const events = [
      { kind: 'scenario_start', id: 'scenario-01', attempt: 2 },
      {
        kind: 'scenario_end', id: 'scenario-01', attempt: 2,
        canonical_result_sha256: canonicalResultSha256(committed),
      },
      { kind: 'scenario_start', id: 'scenario-01', attempt: 3 },
      { kind: 'scenario_attempt_stalled', id: 'scenario-01', attempt: 3 },
    ]

    const admitted = await filterCurrentGenerationResults({
      runDir: makeRunDir(), kind: 'scenario',
      results: [{ id: 'scenario-01', result: lateCanonical }], events,
    })

    expect(admitted).toEqual([])
  })

  it('allows a later explicit canonical commit to replace an attempt-scoped generation', async () => {
    const managedResult = { scenario_id: 'scenario-01', status: 'pass' }
    const directResult = { scenario_id: 'scenario-01', status: 'fail' }
    const events = [
      { kind: 'scenario_start', id: 'scenario-01', attempt: 2, output_path: '/attempt-2' },
      {
        kind: 'scenario_end', id: 'scenario-01', attempt: 2,
        canonical_result_sha256: canonicalResultSha256(managedResult),
      },
      { kind: 'scenario_start', id: 'scenario-01', attempt: 3, output_path: '/canonical' },
      { kind: 'scenario_end', id: 'scenario-01', attempt: 3 },
    ]
    const entry = { id: 'scenario-01', result: directResult }

    const admitted = await filterCurrentGenerationResults({
      runDir: makeRunDir(), kind: 'scenario', results: [entry], events,
    })

    expect(admitted).toEqual([entry])
  })

})
