// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase3.mjs.
// postValidatePhase3 is the coverage-ledger gate between phase3 and phase4a
// — this drives the real exported function against a ledger with no
// `## Scenario Mapping Table` section at all (neither rows nor an explicit
// "none" marker), which validateCoverageLedger must reject.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase3, isPhase3ResumeAfterDispatch } from '../../lib/postValidate/postValidatePhase3.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

async function buildFixture(featureId, ledgerContent) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase3-ledger-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), ledgerContent)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase3 — coverage ledger shape is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when the ledger has no Scenario Mapping Table section and no explicit none marker', async () => {
    const featureId = 'TEST-3-LEDGER-EMPTY'
    runDir = await buildFixture(featureId, '# Coverage Ledger\n\nnothing here\n')

    let caught = null
    try {
      await postValidatePhase3(featureId, runDir, await loadState(featureId, runDir))
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase3 must reject a ledger with no mapping table and no none marker').not.toBeNull()
    expect(caught.message).toContain('coverage ledger validation failed')
    expect(caught.message).toContain('## Scenario Mapping Table must contain scenario rows or an explicit none marker')
  })
})

describe('isPhase3ResumeAfterDispatch', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('is false when phase3_output.md has not been written yet', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-'))
    await expect(isPhase3ResumeAfterDispatch(runDir)).resolves.toBe(false)
  })

  it('is true once the subagent output marker file exists', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-'))
    writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n')
    await expect(isPhase3ResumeAfterDispatch(runDir)).resolves.toBe(true)
  })
})
