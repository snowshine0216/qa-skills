import { describe, it, expect } from 'vitest'
import { buildSuggestionSpawnRequest, buildSuggesterPrompt } from '../lib/suggestionAgent.mjs'

describe('buildSuggestionSpawnRequest', () => {
  it('builds a SPAWN_MANIFEST: request with the correct output file', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1' })
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
    expect(result.outputPath).toMatch(/improvement_suggestions\.md$/)
    expect(result.manifest.requests[0].openclaw.args.label).toBe('improvement-suggester')
  })
})

describe('buildSuggesterPrompt', () => {
  it('suggestion agent prompt includes the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildSuggesterPrompt({ runId: 'R1', costReportRelPath: 'cost_report.json', finalReportRelPath: 'final_report.md', lessonsRelPath: 'lessons_learned.md', outputRelPath: 'improvement_suggestions.md' })
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  })
})
