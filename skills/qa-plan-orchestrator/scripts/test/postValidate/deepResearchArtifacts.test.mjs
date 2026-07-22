import { describe, it, expect, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateDeepResearchArtifacts } from '../../lib/postValidate/deepResearchArtifacts.mjs'

const FEATURE = 'BCVE-8234'
const TOPIC = 'microstrategy_report_export_formats_and_options'

function makeRun({ steps }) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-tavily-'))
  const ctx = join(runDir, 'context')
  mkdirSync(ctx, { recursive: true })
  writeFileSync(join(ctx, `deep_research_plan_${FEATURE}.md`), '# plan\n')
  writeFileSync(join(ctx, `deep_research_execution_${FEATURE}.json`), JSON.stringify({ steps }))
  writeFileSync(join(ctx, `deep_research_tavily_${TOPIC}_${FEATURE}.md`), 'credible_reference_count: 5\n')
  writeFileSync(join(ctx, `deep_research_synthesis_report_editor_${FEATURE}.md`), '# synthesis\n')
  return runDir
}

describe('validateDeepResearchArtifacts — Tavily step recovery (BCVE-8234 #8)', () => {
  const dirs = []
  const track = (d) => { dirs.push(d); return d }
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  const task = { deep_research_topics: [TOPIC] }

  it('passes when the steps log entry is present (happy path)', async () => {
    const runDir = track(makeRun({ steps: [{ topic_slug: TOPIC, tool: 'tavily-search', step: 1, status: 'satisfied' }] }))
    const result = await validateDeepResearchArtifacts(FEATURE, runDir, task)
    expect(result.ok).toBe(true)
  })

  it('recovers when the steps log is empty but the Tavily artifact exists', async () => {
    const runDir = track(makeRun({ steps: [] }))
    const result = await validateDeepResearchArtifacts(FEATURE, runDir, task)
    expect(result.ok).toBe(true)
    expect(result.executionLog.some((e) => e.tool === 'tavily-search' && e.topic_slug === TOPIC)).toBe(true)
  })

  it('recovers when the steps log topic_slug drifted (case / separators differ)', async () => {
    const runDir = track(makeRun({ steps: [{ topic_slug: 'MicroStrategy-Report-Export-Formats-And-Options', tool: 'tavily-search', step: 1 }] }))
    const result = await validateDeepResearchArtifacts(FEATURE, runDir, task)
    expect(result.ok).toBe(true)
  })

  it('still fails when the Tavily artifact itself is missing (gate preserved)', async () => {
    const runDir = track(makeRun({ steps: [] }))
    rmSync(join(runDir, 'context', `deep_research_tavily_${TOPIC}_${FEATURE}.md`))
    const result = await validateDeepResearchArtifacts(FEATURE, runDir, task)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /Tavily-first artifact is missing/.test(f))).toBe(true)
  })
})
