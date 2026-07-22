import { describe, it, expect } from 'vitest'
import { buildCompilePrompt } from '../../lib/compile/compilePromptBuilder.mjs'

describe('buildCompilePrompt — knowledgeGaps', () => {
  const baseArgs = ['qa-browser-test', 'BCED-4945', 'raw content here', ['prompt-file-import-datatransfer'], '2026-04-20T00:00:00Z']

  it('is backward compatible when knowledgeGaps is undefined', () => {
    const prompt = buildCompilePrompt(...baseArgs)
    expect(prompt).toContain('You are a technical wiki editor')
    expect(prompt).not.toContain('## Coverage Context')
  })

  it('embeds Coverage Context with covered + uncovered seeds when provided', () => {
    const gaps = {
      covered_seeds: ['prompt file import'],
      uncovered_seeds: ['attribute qualification prompt', 'expression constant prompt', 'csv multi-delimiter'],
    }
    const prompt = buildCompilePrompt(...baseArgs, gaps)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt).toContain('Already covered by existing wiki articles')
    expect(prompt).toContain('prompt file import')
    expect(prompt).toContain('Not yet covered — focus the new article here')
    expect(prompt).toContain('attribute qualification prompt')
    expect(prompt).toContain('csv multi-delimiter')
  })

  it('instructs the LLM to skip covered-only runs', () => {
    const gaps = { covered_seeds: ['prompt file import'], uncovered_seeds: [] }
    const prompt = buildCompilePrompt(...baseArgs, gaps)
    expect(prompt).toContain('## Coverage Context')
    expect(prompt.toLowerCase()).toMatch(/(skip|do not|no new article)/)
  })
})
