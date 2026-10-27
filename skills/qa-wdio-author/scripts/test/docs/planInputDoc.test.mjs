import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const read = path => readFileSync(resolve(root, path), 'utf8')
describe('generic plan operator and planner instructions', () => {
  it('routes arbitrary plans, paste materialization and attachments to concrete reader instructions', () => {
    const skill = read('SKILL.md')
    const input = read('references/plan-input.md')
    expect(skill).toContain('references/plan-input.md')
    for (const token of ['--plan-text', 'PDF', 'DOCX', 'XLSX', 'pasted', 'source/plan.txt', 'plan_normalization.draft.json']) {
      expect(input).toContain(token)
    }
    expect(input).toMatch(/pdftotext/)
    expect(input).toMatch(/source_refs/)
    expect(input).toMatch(/planning_gap/)
    expect(input).toMatch(/whole plan/i)
    expect(skill).not.toMatch(/exact basename and sidecar rules|requires adjacent|sidecar.*yields at least one/i)
  })

  it('gives all planner role mirrors the conditional normalization output and whole-plan scope', () => {
    for (const path of ['../../.codex/agents/qa-wdio-planner.toml', '../../.claude/agents/qa-wdio-planner.agent.md', '../../.github/agents/qa-wdio-planner.agent.md']) {
      const role = read(path)
      expect(role).toContain('plan_normalization.draft.json')
      expect(role).toMatch(/whole plan/i)
      expect(role).toMatch(/planning_gap/)
      expect(role).toContain('references/plan-input.md')
    }
  })
})
