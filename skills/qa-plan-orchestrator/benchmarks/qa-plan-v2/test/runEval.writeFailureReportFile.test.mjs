// Tests for writeFailureReportFile — ensures the helper creates runDir/eval
// on demand so an early phase-subprocess crash (before runValidations creates
// the dir) doesn't mask the original failure with a secondary ENOENT from the
// report write.
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFailureReportFile } from '../run-eval.mjs'

describe('writeFailureReportFile', () => {
  it('creates runDir/eval on demand when the dir does not yet exist', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'writefail-noeval-'))
    try {
      // runDir/eval intentionally not created — simulates a phase that
      // crashed before runValidations could mkdir the eval subdir.
      expect(existsSync(join(runDir, 'eval'))).toBe(false)
      const reportPath = await writeFailureReportFile({
        runDir, phaseId: 'phase4a', report: '# failure\n\nall rounds failed',
      })
      expect(existsSync(join(runDir, 'eval'))).toBe(true)
      expect(reportPath).toBe(join(runDir, 'eval', 'failure_report_phase4a.md'))
      expect(readFileSync(reportPath, 'utf8')).toBe('# failure\n\nall rounds failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes the report when runDir/eval already exists (idempotent mkdir)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'writefail-haseval-'))
    try {
      const { mkdirSync } = await import('node:fs')
      mkdirSync(join(runDir, 'eval'), { recursive: true })
      const reportPath = await writeFailureReportFile({
        runDir, phaseId: 'phase5a', report: '# another failure\n',
      })
      expect(reportPath).toBe(join(runDir, 'eval', 'failure_report_phase5a.md'))
      expect(readFileSync(reportPath, 'utf8')).toBe('# another failure\n')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
