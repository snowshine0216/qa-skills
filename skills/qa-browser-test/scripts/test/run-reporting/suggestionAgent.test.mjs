import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSuggestionSpawnRequest, buildSuggesterPrompt, buildSuggestionPrompt, runSuggestionGeneration } from '../../lib/run-reporting/suggestionAgent.mjs'

describe('buildSuggestionSpawnRequest', () => {
  it('builds a SPAWN_MANIFEST: request with the correct output file', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1' })
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
    expect(result.outputPath).toBe('/tmp/R1/improvement_suggestions.md')
    expect(result.manifest.requests[0].dispatch.args.label).toBe('improvement-suggester')
    expect(result.manifest.requests[0].dispatch.args.output_file).toBe('/tmp/R1/improvement_suggestions.md')
    expect(result.manifest.requests[0].dispatch.args.task).toContain('/tmp/R1/final_report.md')
  })

  it('embeds the QBT cost snapshot as the primary input and labels nested strategy-test cost secondary', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1' })
    const task = result.manifest.requests[0].dispatch.args.task
    expect(task).toContain('/tmp/R1/cost_report.json')
    expect(task).toContain('/tmp/R1/run_usage.json')
    expect(task).toContain('/tmp/R1/final_report.md')
    expect(task).toMatch(/\bObservation\b/)
    expect(task).toMatch(/\bInference\b/)
    expect(task).toMatch(/\bUnknown\b/)
    expect(task).toContain('/runs/strategy/S1/cost_report.json')
    expect(task).toMatch(/knowledge-session|nested/i)
    expect(task).toMatch(/not billed browser time/i)
  })

  it('uses (unavailable) placeholder when the QBT cost snapshot is missing', () => {
    const result = buildSuggestionSpawnRequest({ runId: 'R1', runDir: '/tmp/R1', strategyTestRunDir: '/runs/strategy/S1', costReportAvailable: false })
    const task = result.manifest.requests[0].dispatch.args.task
    expect(task).toContain('(unavailable)')
    expect(task).not.toContain('/tmp/R1/cost_report.json')
    expect(task).toContain('/runs/strategy/S1/cost_report.json')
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

it('prompt uses the admission-filtered final report instead of mutable per-unit results', () => {
  const prompt = buildSuggestionPrompt({ runDir: '/runs/R', costReportPath: '/cr.json' })
  expect(prompt).toContain('/runs/R/final_report.md')
  expect(prompt).not.toMatch(/objects\/<name>\/result\.json/)
  expect(prompt).not.toMatch(/scenarios\/<id>\/result\.json/)
})

// Boundary (Task 5): the prompt must never point the subagent at the mutable root
// objects_to_create.json; the admission-filtered final report is its result source.
it('prompt does not reference the mutable root objects_to_create.json', () => {
  const prompt = buildSuggestionPrompt({ runDir: '/runs/R', costReportPath: '/cr.json' })
  expect(prompt).not.toMatch(/objects_to_create\.json/)
})

describe('runSuggestionGeneration — I/O behaviour', () => {
  let runDir, stRunDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'sga-rd-'))
    stRunDir = mkdtempSync(join(tmpdir(), 'sga-st-'))
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(stRunDir, { recursive: true, force: true })
  })

  it('returns { manifestPath } pointing at spawn_manifest_suggestion.json', async () => {
    const result = await runSuggestionGeneration({ runId: 'R1', runDir, strategyTestRunDir: stRunDir })
    expect(result).toHaveProperty('manifestPath')
    expect(result.manifestPath).toMatch(/spawn_manifest_suggestion\.json$/)
  })

  it('does not call console.log (SPAWN_MANIFEST emission belongs to caller)', async () => {
    const logged = []
    const orig = console.log
    console.log = (...args) => logged.push(args.join(' '))
    try {
      await runSuggestionGeneration({ runId: 'R1', runDir, strategyTestRunDir: stRunDir })
      expect(logged.filter(l => l.includes('SPAWN_MANIFEST'))).toHaveLength(0)
    } finally {
      console.log = orig
    }
  })
})
