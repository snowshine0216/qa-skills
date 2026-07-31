import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stampPreservationAuditState } from '../../lib/postValidate/materialOutputState.mjs'

const dirs = []
const runDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'material-state-'))
  dirs.push(dir)
  return dir
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

describe('stampPreservationAuditState', () => {
  it('stamps false when the conditional producer output is absent', async () => {
    const task = {}
    await stampPreservationAuditState({ phaseId: 'phase6', runDir: runDir(), task, round: 2 })
    expect(task.phase6_preservation_audit_written).toBe(false)
  })

  it('stamps true only for the exact phase and round sidecar that exists', async () => {
    const dir = runDir()
    writeFileSync(join(dir, 'coverage_preservation_audit_phase6_r2.json'), '{}')
    const task = {}
    await stampPreservationAuditState({ phaseId: 'phase6', runDir: dir, task, round: 2 })
    expect(task.phase6_preservation_audit_written).toBe(true)
  })
})
