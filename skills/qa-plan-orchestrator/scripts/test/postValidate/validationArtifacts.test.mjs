// Mirrored leaf test for scripts/lib/postValidate/validationArtifacts.mjs —
// the on-disk artifact writers runValidations composes at halt time.
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  writeValidatorFeedbackArtifact,
  writeHaltArtifact,
  writePostValidationRecord,
} from '../../lib/postValidate/validationArtifacts.mjs'

describe('writeValidatorFeedbackArtifact', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('writes context/validator_feedback_<phaseId>_<featureId>.md listing every failure', async () => {
    dir = mkdtempSync(join(tmpdir(), 'validator-feedback-'))
    const path = await writeValidatorFeedbackArtifact({
      runDir: dir, phaseId: 'phase5b', featureId: 'BCIN-1', failures: ['first failure', 'second failure'],
    })
    expect(path).toBe(join(dir, 'context', 'validator_feedback_phase5b_BCIN-1.md'))
    const body = readFileSync(path, 'utf8')
    expect(body).toContain('- first failure')
    expect(body).toContain('- second failure')
  })

  it('falls back to "unknown" in the filename when featureId is falsy', async () => {
    dir = mkdtempSync(join(tmpdir(), 'validator-feedback-'))
    const path = await writeValidatorFeedbackArtifact({ runDir: dir, phaseId: 'phase6', featureId: '', failures: [] })
    expect(path).toBe(join(dir, 'context', 'validator_feedback_phase6_unknown.md'))
  })
})

describe('writeHaltArtifact', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('writes halt_<phaseId>.md at the run root, wrapping the structured halt block in a fenced code block', async () => {
    dir = mkdtempSync(join(tmpdir(), 'halt-artifact-'))
    const path = await writeHaltArtifact({ runDir: dir, phaseId: 'phase4c', structuredHalt: 'HALT_REASON: validation-failed\nPHASE: phase4c' })
    expect(path).toBe(join(dir, 'halt_phase4c.md'))
    const body = readFileSync(path, 'utf8')
    expect(body).toContain('# Halt — phase4c')
    expect(body).toContain('```\nHALT_REASON: validation-failed\nPHASE: phase4c\n```')
  })
})

describe('writePostValidationRecord', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('writes eval/<phaseId>_post_validation.json with ok = AND of every validator', async () => {
    dir = mkdtempSync(join(tmpdir(), 'post-validation-record-'))
    const validators = [{ name: 'a', ok: true, failures: [] }, { name: 'b', ok: false, failures: ['x'] }]
    await writePostValidationRecord(dir, 'phase5a', validators)
    const path = join(dir, 'eval', 'phase5a_post_validation.json')
    expect(existsSync(path)).toBe(true)
    const record = JSON.parse(readFileSync(path, 'utf8'))
    expect(record.ok).toBe(false)
    expect(record.validators).toEqual(validators)
  })

  it('ok is true only when every validator is ok', async () => {
    dir = mkdtempSync(join(tmpdir(), 'post-validation-record-'))
    await writePostValidationRecord(dir, 'phase6', [{ name: 'a', ok: true, failures: [] }])
    const record = JSON.parse(readFileSync(join(dir, 'eval', 'phase6_post_validation.json'), 'utf8'))
    expect(record.ok).toBe(true)
  })
})
