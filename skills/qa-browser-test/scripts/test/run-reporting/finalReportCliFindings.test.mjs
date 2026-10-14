import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  makeFinalReportRun, readFinalReportPrompt, readRunJson, removeFinalReportRun,
  runFinalReportCli, setupReadyForFinalReport, writeRunJson,
} from './fixtures/finalReportCliFixture.mjs'

describe('runStageFinalReport — 3A findings table', () => {
  it('includes Findings captured section in prompt when meta files have findings_captured', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-findings-')
    try {
      setupReadyForFinalReport(runDir)
      writeRunJson(runDir, 'scenarios/scenario-01/meta.json', {
        scenario_id: 'scenario-01', findings_captured: 3,
      })
      const findings = [1, 2, 3].map((index) => ({
        finding_id: `finding-${index}`, unit_id: 'scenario-01',
        type: 'observation', detail: `finding ${index}`,
      }))
      writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'findings.jsonl'),
        `${findings.map(JSON.stringify).join('\n')}\n`)
      mkdirSync(join(runDir, 'objects', 'MyDash'), { recursive: true })
      writeRunJson(runDir, 'objects/MyDash/meta.json', { object_name: 'MyDash', findings_captured: 0 })
      const strategyDir = join(runDir, 'strategy-test')
      mkdirSync(strategyDir, { recursive: true })
      writeFileSync(join(strategyDir, 'findings.jsonl'), `${findings.map(JSON.stringify).join('\n')}\n`)
      writeRunJson(runDir, 'run.json', { ...readRunJson(runDir, 'run.json'), strategy_test_run_dir: strategyDir })
      runFinalReportCli(runDir)
      const prompt = readFinalReportPrompt(runDir)
      expect(prompt).toContain('Findings captured')
      expect(prompt).toContain('scenario-01')
      expect(prompt).toContain('MyDash')
    } finally {
      removeFinalReportRun(runDir)
    }
  })

  it('states 0 findings captured when no meta files are present', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-nofind-')
    try {
      setupReadyForFinalReport(runDir)
      runFinalReportCli(runDir)
      const prompt = readFinalReportPrompt(runDir)
      expect(prompt).toContain('Findings captured')
      expect(prompt).toContain('0 findings captured')
    } finally {
      removeFinalReportRun(runDir)
    }
  })
})
