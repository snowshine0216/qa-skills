import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'

describe('injectKnowledge — knowledge_gaps.json pass-through (orchestrator mode)', () => {
  let outputDir, knowledgeDir, rawDir, runDir

  beforeEach(() => {
    outputDir = mkdtempSync(join(tmpdir(), 'inject-out-'))
    knowledgeDir = mkdtempSync(join(tmpdir(), 'inject-kb-'))
    rawDir = join(knowledgeDir, 'raw')
    mkdirSync(rawDir, { recursive: true })
    // runDir is the per-run output directory (where context/knowledge_gaps.json lives)
    runDir = join(outputDir, 'qa-browser-test', 'BCED-4945')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // Seed a source report file in outputDir so collect() finds something
    writeFileSync(join(runDir, 'some-report.md'), '# report\nraw content')
    // Seed the gaps file
    writeFileSync(join(runDir, 'context', 'knowledge_gaps.json'), JSON.stringify({
      query_terms: ['prompt', 'import'],
      gap_seeds: ['attribute qualification prompt', 'prompt file import'],
      covered_seeds: ['prompt file import'],
      uncovered_seeds: ['attribute qualification prompt'],
      articles_found: [],
      rejected_articles: [],
    }))
    // Empty catalog
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'h', entries: [] }))
  })

  afterEach(() => {
    rmSync(outputDir, { recursive: true, force: true })
    rmSync(knowledgeDir, { recursive: true, force: true })
  })

  it('embeds Coverage Context in the emitted spawn manifest prompt', async () => {
    const result = await injectKnowledge('qa-browser-test', 'BCED-4945', runDir, {
      outputDir, knowledgeDir, rawDir, bridge: 'orchestrator',
    })
    expect(result.pending).toBe(true)
    expect(existsSync(result.manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'))
    // The prompt is either in entries[0].openclaw.args.task or requests[0].openclaw.args.task
    const entry = manifest?.entries?.[0] || manifest?.requests?.[0]
    const prompt = entry?.openclaw?.args?.task || JSON.stringify(manifest)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt).toContain('attribute qualification prompt')
    expect(prompt).toContain('prompt file import')
  })

  it('omits Coverage Context when no knowledge_gaps.json exists', async () => {
    rmSync(join(runDir, 'context', 'knowledge_gaps.json'))
    const result = await injectKnowledge('qa-browser-test', 'BCED-4945', runDir, {
      outputDir, knowledgeDir, rawDir, bridge: 'orchestrator',
    })
    expect(result.pending).toBe(true)
    const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8'))
    const entry = manifest?.entries?.[0] || manifest?.requests?.[0]
    const prompt = entry?.openclaw?.args?.task || JSON.stringify(manifest)
    expect(prompt).not.toContain('## Coverage Context')
  })
})
