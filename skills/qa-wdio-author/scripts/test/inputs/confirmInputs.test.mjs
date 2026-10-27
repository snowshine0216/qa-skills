import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UsageError, parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
const CONFIG = loadAuthorConfig()
const parse = (argv) => parseArgs(argv, CONFIG)
const parseLegacy = (argv) => parse([...argv, '--legacy-plan'])

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

const copyPlan = (dir, name) => {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(FIXTURES, name), dest)
  return dest
}

const throwsUsage = async (fn) => {
  try {
    await fn()
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error
  }
}

describe('confirmInputs', () => {
  let dir

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-inputs-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('does not stamp an unreadable plan and still confirms automation-user', async () => {
    const parsed = parse([
      'BCED-5250',
      '--qa-plan', join(dir, 'foo.md'),
      '--automation-user', 'eligible',
    ])
    const result = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
    })
    expect(result.task.qa_plan).toBeNull()
    expect(result.task.automation_user).toBe('eligible')
    expect(result.missing.join('\n')).toMatch(/must exist and be readable/)
    expect(result.missing.join('\n')).not.toMatch(/--automation-user is required/)
  })

  it('stamps a valid plan and requires ineligible-user when the detector is true', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_with_scenario-26.md')
    const parsed = parseLegacy([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
    ])
    const result = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
    })
    expect(result.task.qa_plan).toBe(qaPlan)
    expect(result.requireIneligibleUser).toBe(true)
    expect(result.missing).toEqual(['--ineligible-user is required (no default)'])
  })

  it('ignores --ineligible-user when the detector is false', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    const parsed = parseLegacy([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
      '--ineligible-user', 'hidden',
    ])
    const result = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
    })
    expect(result.requireIneligibleUser).toBe(false)
    expect(result.task.ineligible_user).toBeNull()
    expect(result.missing).toEqual([])
  })

  it('does not pass default env into first-wins when --env is omitted', async () => {
    const task = { ...defaultTask('BCED-5250', parse(['BCED-5250'])), env: 'pq2sm' }
    const parsed = parse(['BCED-5250', '--resume'])
    const result = await confirmInputs({ task, parsed, mainRoot: dir, feature: 'BCED-5250' })
    expect(result.task.env).toBe('pq2sm')
  })

  it('throws UsageError when --env clashes with the persisted value', async () => {
    const parsed = parse(['BCED-5250', '--env', 'pq2sm'])
    const task = defaultTask('BCED-5250', parse(['BCED-5250']))
    const error = await throwsUsage(() => confirmInputs({
      task, parsed, mainRoot: dir, feature: 'BCED-5250',
    }))
    expect(error.message).toContain('--env')
  })

  it('throws UsageError when a different --qa-plan basename clashes after stamp', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_with_scenario-26.md')
    const parsed = parse([
      'BCED-5250',
      '--qa-plan', join(dir, 'foo.md'),
      '--automation-user', 'eligible',
    ])
    const task = { ...defaultTask('BCED-5250', parsed), qa_plan: qaPlan }
    const error = await throwsUsage(() => confirmInputs({
      task, parsed, mainRoot: dir, feature: 'BCED-5250',
    }))
    expect(error.message).toContain('--qa-plan')
    expect(error.message).toMatch(/first persisted value wins/i)
    expect(error.message).not.toMatch(/basename must be qa_plan_final.md/)
  })

  it('treats --legacy-plan as a compatibility flag without restricting plan syntax', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_no_automation.md')
    const parsed = parseLegacy(['BCED-5250', '--qa-plan', qaPlan, '--automation-user', 'eligible'])
    const first = await confirmInputs({ task: defaultTask('BCED-5250', parsed), parsed, runDir: dir })
    expect(first.missing).toEqual([])
    expect(first.task.legacy_plan).toBe(true)
    expect(first.task.plan_input.contract_schema_version).toBe('wdio-author-contract/v2')
    const resumed = await confirmInputs({ task: first.task, parsed: parse(['BCED-5250', '--resume']), runDir: dir })
    expect(resumed.missing).toEqual([])
    expect(resumed.task.plan_input).toEqual(first.task.plan_input)
  })

  it('leaves confirmed historical and authored contracts under their existing input boundary', async () => {
    const original = { ...defaultTask('BCED-5250'), qa_plan: '/removed/historical-plan.md',
      automation_user: 'eligible', plan_approval: { approved: true, digest: 'existing' } }
    const task = { ...original, stages: { ...original.stages, inputs: { status: 'completed' }, analyze: { status: 'completed' } } }
    const result = await confirmInputs({ task, parsed: parse(['BCED-5250', '--resume']), runDir: dir })
    expect(result.missing).toEqual([])
    expect(result.task).toEqual(task)
    expect(result.task.plan_input).toBeUndefined()
  })
})
