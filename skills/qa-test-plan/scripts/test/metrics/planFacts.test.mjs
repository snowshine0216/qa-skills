// planFacts.mjs: the plan facts read from the feature folder now (SPEC-plan-run-metrics M2).
// Integration at the filesystem boundary with real temp folders.
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { planFactsOf } from '../../lib/metrics/planFacts.mjs'

const FIXTURES = resolve(import.meta.dirname, '../../../../../lib/qa-plans/tests/fixtures')
const dirs = []
const featureDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-facts-'))
  dirs.push(dir)
  return dir
}
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('planFactsOf questions', () => {
  it('counts the open questions of a skeleton plan', () => {
    const dir = featureDir()
    copyFileSync(join(FIXTURES, 'skeleton.test-plan.md'), join(dir, 'test-plan.md'))
    expect(planFactsOf(dir)).toMatchObject({ cases: 13, questions: 3 })
  })

  it('gives 0 when the section says none are left', () => {
    const dir = featureDir()
    copyFileSync(join(FIXTURES, 'detailed.test-plan.md'), join(dir, 'test-plan.md'))
    expect(planFactsOf(dir)).toMatchObject({ cases: 5, questions: 0 })
  })

  it('gives null when the plan has no open-questions section', () => {
    const dir = featureDir()
    const text = readFileSync(join(FIXTURES, 'skeleton.test-plan.md'), 'utf8').replace('## Open questions', '## Notes')
    writeFileSync(join(dir, 'test-plan.md'), text)
    expect(planFactsOf(dir).questions).toBeNull()
  })

  it('gives null when the plan is absent', () => {
    expect(planFactsOf(featureDir())).toEqual({ cases: null, questions: null, hasModel: false })
  })

  it('gives null when the plan does not parse', () => {
    const dir = featureDir()
    writeFileSync(join(dir, 'test-plan.md'), '## Open questions\n1. Orphan?\n')
    expect(planFactsOf(dir)).toMatchObject({ cases: null, questions: null })
  })
})
