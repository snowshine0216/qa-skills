import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isPhase3ResumeAfterDispatch, runValidations } from '../lib/runPhase.mjs'

describe('runValidations', () => {
  it('writes post_validation.json with every validator result and throws first failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a round progression', result: { ok: true, failures: [], warnings: [] } },
        { label: 'phase4a subcategory draft', result: { ok: false, failures: ['missing top layer'], warnings: [] } },
        { label: 'phase4a draft', result: { ok: false, failures: ['banned phrase'], warnings: [] } },
      ]
      await expect(runValidations('phase4a', runDir, checks))
        .rejects.toThrow(/phase4a subcategory draft validation failed: missing top layer/)

      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(false)
      expect(record.validators).toEqual([
        { name: 'phase4a_round_progression', ok: true, failures: [] },
        { name: 'phase4a_subcategory_draft', ok: false, failures: ['missing top layer'] },
        { name: 'phase4a_draft', ok: false, failures: ['banned phrase'] },
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes ok=true record and does not throw when all checks pass', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a subcategory draft', result: { ok: true, failures: [], warnings: [] } },
      ]
      await runValidations('phase4a', runDir, checks)
      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(true)
      expect(record.validators[0].ok).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('isPhase3ResumeAfterDispatch', () => {
  it('returns false when phase3_output.md is absent (first invocation, needs scaffold)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-check-'))
    try {
      expect(await isPhase3ResumeAfterDispatch(runDir)).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('returns true when phase3_output.md exists (resume after subagent; skip scaffold)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-check-'))
    try {
      writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n', 'utf8')
      expect(await isPhase3ResumeAfterDispatch(runDir)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
