import { describe, expect, it } from 'vitest'
import { buildDynamicPrompt, buildTemplateOnlyPrompt } from '../lib/prompts.mjs'

const snapshot = Object.freeze({
  sha256: 'a'.repeat(64),
  families: ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((id) => ({ id })),
  files: ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((family) => ({ family, path: `${family}.md` })),
})

describe('ablation arm prompts', () => {
  it('gives the template-only arm the canonical template and every frozen source family', () => {
    const prompt = buildTemplateOnlyPrompt({ snapshot, templatePath: '/repo/template.md', outputPath: '/run/qa_plan.md' })
    expect(prompt).toContain('/repo/template.md')
    expect(prompt).toContain('a'.repeat(64))
    for (const family of ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']) expect(prompt).toContain(family)
    expect(prompt).toContain('/run/qa_plan.md')
  })

  it('makes dynamic inputs explicit for each action', () => {
    const prompt = buildDynamicPrompt({ action: 'draft', snapshot, artifacts: { analysis: '/run/analysis.md' }, outputPath: '/run/qa_plan.md' })
    expect(prompt).toContain('/run/analysis.md')
    expect(prompt).toContain('/run/qa_plan.md')
    expect(prompt).toContain('Do not retrieve new evidence')
  })

  it('requires stable risk ids to carry analysis information into the plan', () => {
    expect(buildDynamicPrompt({ action: 'analyze', snapshot, outputPath: '/run/analysis.md' })).toContain('RISK-001')
    expect(buildDynamicPrompt({ action: 'draft', snapshot, artifacts: { analysis: '/run/analysis.md' }, outputPath: '/run/plan.md' })).toContain('preserve every RISK-### id')
  })
})
