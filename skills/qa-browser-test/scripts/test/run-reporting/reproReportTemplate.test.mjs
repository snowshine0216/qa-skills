import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const readRepoFile = (relativePath) =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8')

describe('reverification report template and reporter agent', () => {
  it('reverification template and reporter agent describe per-dossier object tables and an unredacted env line', () => {
    const template = readRepoFile('skills/qa-browser-test/templates/reverification_report.md')
    const agent = readRepoFile('.claude/agents/qa-repro-reporter.agent.md')

    expect(template).toContain('Objects for this scenario')
    expect(agent).toContain('Objects for this scenario')
    expect(template).toContain('**Password:**')
    expect(agent).toContain('**Password:**')
    expect(template).not.toMatch(/redact/i)
    expect(agent).not.toMatch(/redact/i)
    expect(agent).toContain('inferred from evidence')
    expect(agent).toContain('derived_objects')
    expect(template).toContain('Test objects (all scenarios)')
    expect(template).toContain('Do not touch')
  })
})
