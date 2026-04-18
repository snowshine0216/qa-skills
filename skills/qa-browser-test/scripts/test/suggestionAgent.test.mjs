import { describe, it, expect } from 'vitest'
import { buildSuggestionSpawnRequest } from '../lib/suggestionAgent.mjs'

describe('buildSuggestionSpawnRequest', () => {
  it('builds a SPAWN_MANIFEST: request with the correct output file', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1' })
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
    expect(result.outputPath).toMatch(/improvement_suggestions\.md$/)
    expect(result.manifest.requests[0].openclaw.args.label).toBe('improvement-suggester')
  })
})
