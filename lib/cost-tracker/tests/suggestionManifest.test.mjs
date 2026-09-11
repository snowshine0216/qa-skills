import { describe, it, expect } from 'vitest'
import { buildSuggestionManifest } from '../suggestionManifest.mjs'

describe('buildSuggestionManifest', () => {
  it('returns a single-request manifest that points to improvement_suggestions.md', () => {
    const manifest = buildSuggestionManifest({
      runId: 'BCIN-2681',
      runDir: '/tmp/run',
      costReportRelPath: 'cost_report.json',
      finalReportRelPath: 'final_report.md',
      outputRelPath: 'improvement_suggestions.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0].dispatch.args
    expect(req.output_file).toBe('improvement_suggestions.md')
    expect(req.output_format).toBe('markdown')
    expect(req.label).toBe('improvement-suggester')
    expect(req.task).toContain('BCIN-2681')
    expect(req.task).toContain('cost_report.json')
    expect(req.task).toContain('final_report.md')
    expect(req.task).not.toContain('lessons_learned.md')
    expect(req.task).toContain('<!-- suggestion-meta')
    expect(req.task).toContain('severity')
    expect(req.task).toMatch(/\bObservation\b/)
    expect(req.task).toMatch(/\bInference\b/)
    expect(req.task).toMatch(/\bUnknown\b/)
    expect(req.task).toMatch(/measured \(not estimated\)/)
    expect(req.task).toMatch(/not_applicable|skipped-object-creation|N\/A/)
    expect(req.task).toMatch(/hardcoded zeros/)
    expect(req.task).toMatch(/cache hits\/misses/)
    expect(manifest.requests[0].dispatch.agentName).toBe('improvement-suggester')
    expect(req.task).toContain('improvement_suggestions.md')
  })
})
