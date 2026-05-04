import { describe, it, expect } from 'vitest'
import { buildSuggestionSpawnRequest, buildSuggesterPrompt, buildSuggestionPrompt } from '../lib/suggestionAgent.mjs'

describe('buildSuggestionSpawnRequest', () => {
  it('builds a SPAWN_MANIFEST: request with the correct output file', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1' })
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
    expect(result.outputPath).toMatch(/improvement_suggestions\.md$/)
    expect(result.manifest.requests[0].openclaw.args.label).toBe('improvement-suggester')
  })

  it('embeds the absolute strategy-test cost_report.json path in the manifest task', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1' })
    const task = result.manifest.requests[0].openclaw.args.task
    expect(task).toContain('/runs/strategy/S1/cost_report.json')
  })

  it('uses (unavailable) placeholder when costReportAvailable is false', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1', costReportAvailable: false })
    const task = result.manifest.requests[0].openclaw.args.task
    expect(task).toContain('(unavailable)')
    expect(task).not.toContain('cost_report.json')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1' }))
      .toThrow('strategyTestRunDir is required')
  })
})

describe('buildSuggesterPrompt', () => {
  it('suggestion agent prompt includes the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildSuggesterPrompt({ runId: 'R1', costReportRelPath: 'cost_report.json', finalReportRelPath: 'final_report.md', outputRelPath: 'improvement_suggestions.md' })
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  })
})

it('prompt mentions the per-unit container layout (objects/<name>/result.json)', () => {
  const prompt = buildSuggestionPrompt({ runDir: '/runs/R', costReportPath: '/cr.json' })
  expect(prompt).toMatch(/objects\/<name>\/result\.json/)
  expect(prompt).toMatch(/scenarios\/<id>\/result\.json/)
  expect(prompt).toMatch(/objects_to_create\.json/)
})
