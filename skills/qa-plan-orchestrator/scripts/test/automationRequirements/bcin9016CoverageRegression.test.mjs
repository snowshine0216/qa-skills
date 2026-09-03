import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'
import { projectFromPlan } from '../../lib/automationRequirements/projectFromPlan.mjs'
import { validateAutomationRequirements } from '../../lib/automationRequirements/validate.mjs'

const PLAN = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bcin9016-shaped.md'),
  'utf8',
)

const haystackOf = (row) => [
  row.source.title,
  ...row.steps.flatMap((step) => [step.action, step.expected]),
  ...row.targets.map((target) => `${target.surface}/${target.mode}`),
].join('\n')

const has = (rows, pattern) => rows.some((row) => pattern.test(haystackOf(row)))

describe('BCIN-9016 coverage regression', () => {
  it('projects every executable scenario including the missed coverage dimensions', () => {
    const sidecar = projectFromPlan({ featureId: 'FEAT-9016', planText: PLAN })
    const scenarios = executionScenariosFromPlan(PLAN)
    const paired = (step) => String(step?.action ?? '').trim() !== '' && String(step?.expected ?? '').trim() !== ''
    expect(sidecar.requirements).toHaveLength(scenarios.length)
    expect(sidecar.requirements.map((row) => row.source.title)).toEqual(
      scenarios.map((scenario) => scenario.title),
    )
    sidecar.requirements.forEach((row, index) => {
      expect(row.steps).toEqual(scenarios[index].steps.filter(paired).map((step) => ({
        action: String(step.action).trim(),
        expected: String(step.expected).trim(),
        claim_keys: [],
      })))
    })
    expect(has(sidecar.requirements, /consumption/i)).toBe(true)
    expect(has(sidecar.requirements, /authoring/i)).toBe(true)
    expect(has(sidecar.requirements, /first-open|first open/i)).toBe(true)
    expect(has(sidecar.requirements, /cache revisit|from cache/i)).toBe(true)
    expect(has(sidecar.requirements, /filter/i)).toBe(true)
    expect(has(sidecar.requirements, /page-by/i)).toBe(true)
    expect(has(sidecar.requirements, /subset|cube/i)).toBe(true)
    sidecar.requirements.forEach((row) => {
      row.targets
        .filter((target) => /^Library\b/i.test(target.surface) || target.surface.startsWith('Library'))
        .forEach((target) => {
          expect(target.mode).not.toBe('—')
          expect(target.mode.trim()).not.toBe('')
        })
    })
    expect(validateAutomationRequirements(sidecar, { planText: PLAN, featureId: 'FEAT-9016' }))
      .toEqual({ ok: true, failures: [] })
  })
})
