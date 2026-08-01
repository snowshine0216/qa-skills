import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordGateOutcome } from '../../lib/trace/gateTrace.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('recordGateOutcome', () => {
  it('writes a structured gate row on the current stage attempt', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-gate-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'start', stage: 'review', attempt: 2 }) + '\n')

    await recordGateOutcome(runDir, {
      stage: 'review', gate: 'coverage_projection', verdict: 'fail', violations: ['missing unit u1'],
    })

    const row = JSON.parse(readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim())
    expect(row).toMatchObject({
      kind: 'gate', stage: 'review', attempt: 2, gate: 'coverage_projection',
      verdict: 'fail', violations: ['missing unit u1'],
    })
  })

  it('never throws when the trace channel cannot be written', async () => {
    await expect(recordGateOutcome('/no/such/qbt-run', {
      stage: 'execution', gate: 'amplification', verdict: 'pass',
    })).resolves.toBeUndefined()
  })
})
