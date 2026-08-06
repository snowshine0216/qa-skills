import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { recordRunFailure } from '../lib/runContext.mjs'

describe('ablation failure telemetry', () => {
  it('closes the active stage as failed with the original error', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-failure-'))
    await writeFile(join(runDir, 'run.json'), '{"run_key":"failure-test"}\n', 'utf8')
    await writeFile(join(runDir, 'task.json'), '{"current_phase":"plan_generation"}\n', 'utf8')
    await writeFile(join(runDir, 'trace.jsonl'), '', 'utf8')
    await writeFile(join(runDir, 'cost_events.jsonl'), '', 'utf8')

    await recordRunFailure(runDir, new Error('missing generated plan'))

    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(trace.at(-1)).toMatchObject({ kind: 'stage', stage: 'plan_generation', lifecycle: 'fail', error: 'missing generated plan' })
  })
})
