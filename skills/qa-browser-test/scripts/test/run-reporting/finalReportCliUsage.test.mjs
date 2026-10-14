import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  makeFinalReportRun, readRunJson, removeFinalReportRun, runFinalReportCli,
  setupReadyForFinalReport, writeRunJson,
} from './fixtures/finalReportCliFixture.mjs'

const EMPTY_USAGE = {
  requested: true, captured_keys: [], missing_keys: [],
  coverage_status: 'not_reported', breakdown_status: 'not_reported',
  totals: {
    input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
    total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported',
  },
}

function seedUsageInputs(runDir) {
  writeRunJson(runDir, 'run_usage.json', EMPTY_USAGE)
  writeRunJson(runDir, 'spawn_manifest_objects.json', {
    requests: [{ openclaw: { args: { output_file: join(runDir, 'agent_a.md'), label: 'agent-a' } } }],
  })
  writeFileSync(join(runDir, 'agent_a.md'),
    '## Usage\n<usage>\ntotal_tokens: 1234\ntool_uses: 7\nduration_ms: 9000\n</usage>\n')
}

describe('runStage — final_report — D4-a aggregator', () => {
  it('writes derived run_usage.json with source subagent_aggregate before dispatching the summarizer', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-aggr-')
    try {
      setupReadyForFinalReport(runDir)
      seedUsageInputs(runDir)
      runFinalReportCli(runDir)
      const usage = readRunJson(runDir, 'run_usage.json')
      expect(usage.source).toBe('subagent_aggregate')
      expect(usage.totals.total_tokens).toBe(1272)
      expect(usage.captured_keys).toContain('agent-a')
      expect(usage.captured_keys).toContain('scenario:scenario-01')
      expect(usage.captured_keys).toContain('scenario:scenario-02')
    } finally {
      removeFinalReportRun(runDir)
    }
  })

  it('skips aggregation when QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-aggr-skip-')
    try {
      setupReadyForFinalReport(runDir)
      seedUsageInputs(runDir)
      runFinalReportCli(runDir, 'FR-1', { QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE: '1' })
      const usage = readRunJson(runDir, 'run_usage.json')
      expect(usage.totals.total_tokens).toBe(0)
      expect(usage.source).toBeUndefined()
    } finally {
      removeFinalReportRun(runDir)
    }
  })
})
