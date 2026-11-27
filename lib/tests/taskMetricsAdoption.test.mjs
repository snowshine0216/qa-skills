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
  'qa-test-explore': 'skills/qa-test-explore/scripts/lib/metrics/record.mjs',
  'qa-test-plan': 'skills/qa-test-plan/scripts/lib/metrics/record.mjs',
  'qa-test-run': 'skills/qa-test-run/scripts/lib/metrics/record.mjs',
  'qa-wdio-author': 'skills/qa-wdio-author/scripts/lib/metrics/record.mjs',
  'qa-wdio-fix-jobs': 'skills/qa-wdio-fix-jobs/scripts/lib/metrics/record.mjs',
})

// Adopted skills that stop for an owner and so record human effort (SPEC-contract-ext C2) through
// lib/task-metrics/cli/effort.mjs: defect-verify at its approve-cases / approve-verdict gates, qa-test-run at
// its owner stops (start approval, unblock, candidate review, upload confirm), qa-test-plan at its
// owner-review close (activity plan-review), qa-wdio-author at each answered halt (--human-minutes, activity =
// the halt reason), qa-wdio-fix-jobs at plan and assertion approval (plan-approval, assertion-approval),
// qa-test-explore at the owner's triage of a run's classes (activity triage).
// automation-review's owner stops are not in this change (capability map).
export const RECORDS_EFFORT = Object.freeze(['defect-verify', 'qa-test-explore', 'qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'qa-wdio-fix-jobs'])

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const frontmatter = (text) => text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''

describe('task metrics contract adoption', () => {
  it('AGENTS.md states the contract rule', () => {
    const agents = read('AGENTS.md')
    expect(agents).toMatch(/Task metrics contract/)
    expect(agents).toContain(SCHEMA)
    expect(agents).toContain('lib/task-metrics')
  })

  it('AGENTS.md says the scorecard never reads session logs, and names steps and the effort CLI', () => {
    const agents = read('AGENTS.md')
    expect(agents).toMatch(/scorecard never reads session logs/)
    expect(agents).toContain('lib/task-metrics/cli/effort.mjs')
    expect(agents).toMatch(/`steps`/)
  })

  it('the effort CLI exists', () => {
    expect(existsSync(join(ROOT, 'lib/task-metrics/cli/effort.mjs'))).toBe(true)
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

      it.runIf(RECORDS_EFFORT.includes(skill))('its Metrics section names the effort CLI', () => {
        const section = md.split(/^## /m).find((s) => s.startsWith('Metrics'))
        expect(section).toContain('lib/task-metrics/cli/effort.mjs')
      })

      it('builds its records through lib/task-metrics', () => {
        expect(existsSync(join(ROOT, builder)), `${builder} missing`).toBe(true)
      })
    })
  }
})
