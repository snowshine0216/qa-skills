import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../../..')
const read = (path) => readFileSync(resolve(ROOT, path), 'utf8')

describe('WDIO spec architecture workflow docs', () => {
  it('documents three planner outputs and dual-digest approval', () => {
    const skill = read('SKILL.md')
    expect(skill).toContain('context/page_object_reuse.json')
    expect(skill).toMatch(/source inventory.*reuse evidence.*contract draft/is)
    expect(skill).toMatch(/contract digest and page-object reuse digest/i)
  })

  it('requires hook status plus fresh direct checks at author, local, and PR gates', () => {
    const skill = read('SKILL.md')
    expect(skill).toMatch(/pre-commit hook.*installed/i)
    expect(skill).toMatch(/direct repository checker/i)
    expect(skill).toMatch(/author.*local.*PR/is)
    expect(skill).toMatch(/old receipt.*cannot/i)
  })

  it('keeps planner role mirrors on the same three-output contract', () => {
    const paths = [
      '../../.codex/agents/qa-wdio-planner.toml',
      '../../.claude/agents/qa-wdio-planner.agent.md',
      '../../.github/agents/qa-wdio-planner.agent.md',
    ]
    for (const path of paths) {
      const role = read(path)
      expect(role).toMatch(/three JSON outputs/i)
      expect(role).toContain('context/page_object_reuse.json')
      expect(role).toMatch(/reuse_existing.*extend_existing.*new_surface/i)
    }
  })
})
