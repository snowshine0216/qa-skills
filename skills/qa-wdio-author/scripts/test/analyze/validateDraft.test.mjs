import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { persistValidationFeedback, contractValidationPath } from '../../lib/analyze/persistValidation.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from './writeDraft.mjs'

describe('validator feedback', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('persists exact extra-key errors and does not invent a contract', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-validate-extra-'))
    await writeDraft(runDir, loadContractFixture('extra-key'))
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    await persistValidationFeedback({
      runDir,
      errors: result.errors,
      attempt: 1,
    })
    const feedback = await readJson(contractValidationPath(runDir))
    expect(feedback.errors).toEqual(['unknown contract keys: notes'])
    expect(feedback.attempt).toBe(1)
    expect(feedback.written_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(await readJson(contractPath(runDir), null)).toBeNull()
  })

  it('persists exact invalid-path errors and does not invent a contract', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-validate-path-'))
    await writeDraft(runDir, loadContractFixture('invalid-path'))
    const result = await promoteDraft({ runDir, feature: 'BCIN-9122' })
    expect(result.ok).toBe(false)
    await persistValidationFeedback({
      runDir,
      errors: result.errors,
      attempt: 2,
    })
    const feedback = await readJson(contractValidationPath(runDir))
    expect(feedback.errors).toContain('spec_paths[1] must stay under tests/wdio/')
    expect(feedback.attempt).toBe(2)
    expect(await readJson(contractPath(runDir), null)).toBeNull()
  })
})
