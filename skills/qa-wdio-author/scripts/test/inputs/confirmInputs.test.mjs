import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../../../../../lib/json-io.mjs'
import { UsageError, parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import {
  E2E_MISSING_HEADING,
  E2E_UNPARSEABLE,
  E2E_ZERO_LIBRARY,
} from '../../lib/inputs/e2eSuggestions.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'

const CONFIG = loadAuthorConfig()
const parse = (argv) => parseArgs(argv, CONFIG)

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

  it('does not stamp a bad qa-plan basename and still lists automation-user', async () => {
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
    expect(result.missing.join('\n')).toMatch(/basename must be qa_plan_final.md/)
    expect(result.missing.join('\n')).not.toMatch(/--automation-user is required/)
  })

  it('stamps a valid plan and requires ineligible-user when the detector is true', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_with_scenario-26.md')
    const parsed = parse([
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
    const parsed = parse([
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

  it('packs leftover comprehensive as inputs-unconfirmed and does not write extract', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_no_automation.md')
    const parsed = parse([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
    ])
    const result = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
    })
    expect(result.missing).toEqual([E2E_MISSING_HEADING])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
  })

  it('packs unparseable and zero-Library e2e halves without writing extract', async () => {
    const writePlan = (name, body) => {
      const dest = join(dir, name)
      writeFileSync(dest, [
        '## Automation suggestions',
        '',
        '### E2e-coverage suggestions',
        '',
        body,
        '',
      ].join('\n'))
      return dest
    }
    const unparseable = parse([
      'BCED-5250',
      '--qa-plan', writePlan('qa_plan_final.md', 'See CIF.'),
      '--automation-user', 'eligible',
    ])
    const unparseableResult = await confirmInputs({
      task: defaultTask('BCED-5250', unparseable),
      parsed: unparseable,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
    })
    expect(unparseableResult.missing).toEqual([E2E_UNPARSEABLE])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)

    const empty = parse([
      'BCED-5250',
      '--qa-plan', writePlan('qa_plan_final.md', 'No e2e-coverage suggestions'),
      '--automation-user', 'eligible',
    ])
    const emptyResult = await confirmInputs({
      task: defaultTask('BCED-5250', empty),
      parsed: empty,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
    })
    expect(emptyResult.missing).toEqual([E2E_ZERO_LIBRARY])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
  })

  it('writes extract only after a valid Library table and skips write without runDir', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    const parsed = parse([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
    ])
    const withoutRunDir = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
    })
    expect(withoutRunDir.missing).toEqual([])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)

    const withRunDir = await confirmInputs({
      task: defaultTask('BCED-5250', parsed),
      parsed,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
    })
    expect(withRunDir.missing).toEqual([])
    const extract = await readJson(e2eSuggestionsExtractPath(dir))
    expect(extract.selected_cases).toHaveLength(1)
    expect(extract.skips).toEqual([])
  })

  it('does not extract when basename errors already apply', async () => {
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
      runDir: dir,
    })
    expect(result.missing.join('\n')).toMatch(/basename must be qa_plan_final.md/)
    expect(result.missing).not.toContain(E2E_MISSING_HEADING)
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
  })
})
