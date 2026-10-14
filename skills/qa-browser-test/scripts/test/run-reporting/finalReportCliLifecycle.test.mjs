import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  makeFinalReportRun, readRunJson, removeFinalReportRun, runFinalReportCli,
  runFinalReportCliAtFixedTime, setupReadyForFinalReport,
} from './fixtures/finalReportCliFixture.mjs'

describe('runStage — final_report', () => {
  it('emits SPAWN_MANIFEST when stage pending', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-emit-')
    try {
      setupReadyForFinalReport(runDir)
      const result = runFinalReportCli(runDir)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
    } finally {
      removeFinalReportRun(runDir)
    }
  })

  it('on resume, marks completed when prior findings summary exactly matches', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-resume-')
    try {
      setupReadyForFinalReport(runDir)
      const first = runFinalReportCliAtFixedTime(runDir)
      expect(first.status).toBe(0)
      expect(first.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      const priorSummary = readFileSync(join(runDir, 'findings_summary.json'), 'utf8')
      writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report — FR-1\n\n## Summary\n- Total: 2')

      const second = runFinalReportCliAtFixedTime(runDir)

      expect(second.status).toBe(0)
      expect(readFileSync(join(runDir, 'findings_summary.json'), 'utf8')).toBe(priorSummary)
      const task = readRunJson(runDir, 'task.json')
      const run = readRunJson(runDir, 'run.json')
      expect(task.stages.final_report.status).toBe('completed')
      expect(task.status).toBe('completed')
      expect(run.finalized_at).toBe('2026-09-28T01:00:00.000Z')
    } finally {
      removeFinalReportRun(runDir)
    }
  })
})
