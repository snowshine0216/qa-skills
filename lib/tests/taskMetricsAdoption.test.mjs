// Task metrics contract guard (SPEC 2026-11-26-pipeline-scope D3). Every adopted skill writes
// qa-task-metrics/v1 records itself; consumers read the records, never its session logs.
// A skill leaves this list only with an owner note here.
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SCHEMA } from '../task-metrics/schema.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// skill → the module that builds its records (checked to import the shared contract).
export const ADOPTED = Object.freeze({
  'automation-review': 'skills/automation-review/scripts/lib/metrics',
  'defect-verify': 'skills/defect-verify/scripts/lib/verify/taskMetrics.mjs',
})

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const frontmatter = (text) => text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''

describe('task metrics contract adoption', () => {
  it('AGENTS.md states the contract rule', () => {
    const agents = read('AGENTS.md')
    expect(agents).toMatch(/Task metrics contract/)
    expect(agents).toContain(SCHEMA)
    expect(agents).toContain('lib/task-metrics')
  })

  for (const [skill, builder] of Object.entries(ADOPTED)) {
    describe(skill, () => {
      const md = read(`skills/${skill}/SKILL.md`)

      it('has a version in its SKILL.md frontmatter (harness_version)', () => {
        expect(frontmatter(md)).toMatch(/^version:\s*\d+\.\d+\.\d+\s*$/m)
      })

      it('has a "Metrics" section naming the contract', () => {
        const section = md.split(/^## /m).find((s) => s.startsWith('Metrics'))
        expect(section, `skills/${skill}/SKILL.md needs a "## Metrics" section`).toBeDefined()
        expect(section).toContain(SCHEMA)
        expect(section).toMatch(/metrics\//)
      })

      it('builds its records through lib/task-metrics', () => {
        expect(existsSync(join(ROOT, builder)), `${builder} missing`).toBe(true)
      })
    })
  }
})
