import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'
import { formatFindingsSummary } from '../../lib/unit-commit/findingsSummary.mjs'

describe('final report findings artifact', () => {
  it('persists the exact structured account used by the Markdown projection', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    writeFileSync(join(runDir, 'scenarios/scenario-01/meta.json'), JSON.stringify({
      scenario_id: 'scenario-01', findings_captured: 1,
    }))
    writeFileSync(join(runDir, 'scenarios/scenario-01/findings.jsonl'), JSON.stringify({
      unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector',
    }) + '\n')
    writeFileSync(join(strategyDir, 'findings.jsonl'), JSON.stringify({
      unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector',
    }) + '\n')
    try {
      const summary = await writeFindingsSummaryArtifact(runDir)
      const disk = JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8'))
      expect(disk).toEqual(summary)
      expect(summary).toMatchObject({ total: 1, attributed_count: 1, reconciliation_status: 'reconciled' })
      expect(formatFindingsSummary(summary)).toContain('Total findings captured (consolidated): 1')
      expect(formatFindingsSummary(summary)).toContain('| scenario-01 | scenario | selector | 1 |')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists malformed authoritative JSONL as an explicit reconciliation failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-malformed-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    writeFileSync(join(strategyDir, 'findings.jsonl'), '{not valid json}\n')
    try {
      const summary = await writeFindingsSummaryArtifact(runDir)
      expect(summary).toMatchObject({
        total: 0,
        authoritative_input_status: 'malformed',
        reconciliation_status: 'authoritative_input_malformed',
      })
      expect(summary.reconciliation_errors[0]).toMatch(/line 1/i)
      expect(formatFindingsSummary(summary)).not.toContain('0 findings captured')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists an unreadable authoritative input as an explicit reconciliation failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-unreadable-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    try {
      const readText = async () => {
        const error = new Error('permission denied')
        error.code = 'EACCES'
        throw error
      }
      const summary = await writeFindingsSummaryArtifact(runDir, { readText })
      expect(summary).toMatchObject({
        total: 0,
        authoritative_input_status: 'unreadable',
        reconciliation_status: 'authoritative_input_unreadable',
      })
      expect(summary.reconciliation_errors[0]).toMatch(/EACCES/)
      expect(formatFindingsSummary(summary)).not.toContain('0 findings captured')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
