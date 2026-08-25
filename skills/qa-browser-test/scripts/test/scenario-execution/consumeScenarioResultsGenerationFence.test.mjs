import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { consumeScenarioResults } from '../../lib/scenario-execution/consumeScenarioResults.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const dirs = []

function makeRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'consume-generation-fence-'))
  dirs.push(runDir)
  return runDir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('consumeScenarioResults generation provenance', () => {
  it('does not fold or close a late attempt-1 canonical failure after attempt 2 committed pass', async () => {
    const runDir = makeRunDir()
    const id = 'scenario-01'
    const committed = { scenario_id: id, status: 'pass', observations: ['attempt 2'] }
    const stale = { scenario_id: id, status: 'fail', observations: ['late attempt 1'] }
    mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify(stale))
    writeFileSync(join(runDir, 'scenarios', id, 'meta.json'), JSON.stringify({ attempt: 2 }))
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 2 },
      {
        kind: 'scenario_end', stage: 'execution', id, scenario_id: id, attempt: 2,
        status: 'pass', canonical_result_sha256: canonicalResultSha256(committed),
      },
    ].map(JSON.stringify).join('\n') + '\n')
    const task = { scenarios: [{ id, title: 'Scenario 1', priority: 'P1', status: 'pending' }] }

    const consumed = await consumeScenarioResults({
      runDir, task, coverageManifest: null, hasStructuredScenarios: false,
    })

    expect(consumed).toEqual(task)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.kind === 'scenario_end')).toHaveLength(1)
    expect(events.at(-1)).toMatchObject({ kind: 'scenario_end', attempt: 2, status: 'pass' })
  })
})
