import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../../../../../lib/json-io.mjs'
import { UsageError, parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { planSha256 } from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { automationRequirementsPath, e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import {
  SIDECAR_MISSING,
  SIDECAR_PLAN_DIGEST_MISMATCH,
  SIDECAR_UNPARSEABLE,
} from '../../lib/inputs/automationRequirements.mjs'
import {
  E2E_MISSING_HEADING,
  E2E_UNPARSEABLE,
  E2E_ZERO_LIBRARY,
} from '../../lib/inputs/e2eSuggestions.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import {
  CLOSURE_INVALID,
  CLOSURE_MISSING,
} from '../../lib/inputs/clarificationClosure.mjs'

const CONFIG = loadAuthorConfig()
const parse = (argv) => parseArgs(argv, CONFIG)
const parseLegacy = (argv) => parse([...argv, '--legacy-plan'])

const writeClosed = (qaPlan) => {
  const closure = buildClarificationClosure({
    featureId: 'FEAT-1',
    planSha256: planSha256(readFileSync(qaPlan, 'utf8')),
    claims: [],
    now: '2026-09-03T12:00:00Z',
  })
  writeFileSync(join(dirname(qaPlan), 'qa_clarification_closure.json'), `${JSON.stringify(closure)}\n`)
  return closure
}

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

  it('packs leftover comprehensive as inputs-unconfirmed and does not write extract', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_no_automation.md')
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
    const unparseable = parseLegacy([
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

    const empty = parseLegacy([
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
    const parsed = parseLegacy([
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

  it('persists QPO sidecar e2e_candidates as source requirements and skips the E2E table', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_no_automation.md')
    const sidecar = {
      ...JSON.parse(readFileSync(join(FIXTURES, 'qpo-sidecar-mixed.json'), 'utf8')),
      plan_sha256: planSha256(readFileSync(qaPlan, 'utf8')),
    }
    writeFileSync(join(dir, 'qa_automation_requirements.json'), `${JSON.stringify(sidecar)}\n`)
    writeClosed(qaPlan)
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
    expect(result.missing).toEqual([])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
    expect(await readJson(automationRequirementsPath(dir))).toEqual({
      requirements: [{
        id: 'req_aaaaaaa1',
        source_kind: 'qpo_sidecar',
        title: 'First open shows a stamp',
        priority: 'P1',
        targets: [{ surface: 'Library-Report', mode: 'consumption' }],
        steps: [{
          action: 'Open the catalog item the first time',
          expected: 'The stamp is a valid timestamp',
          claim_keys: [],
        }],
      }],
    })
  })

  it('packs a sidecar plan_sha256 mismatch and does not fall back to the table', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    copyFileSync(join(FIXTURES, 'qpo-sidecar-mixed.json'), join(dir, 'qa_automation_requirements.json'))
    writeClosed(qaPlan)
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
    expect(result.missing).toEqual([SIDECAR_PLAN_DIGEST_MISMATCH])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
    expect(existsSync(automationRequirementsPath(dir))).toBe(false)
  })

  it('packs an unparseable sidecar as a missing input and does not fall back to the table', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    writeFileSync(join(dir, 'qa_automation_requirements.json'), '{ not json')
    writeClosed(qaPlan)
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
    expect(result.missing).toEqual([SIDECAR_UNPARSEABLE])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
    expect(existsSync(automationRequirementsPath(dir))).toBe(false)
  })

  it('packs a missing sidecar after a valid modern closure and does not fall back to the table', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    writeClosed(qaPlan)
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
    expect(result.missing).toEqual([SIDECAR_MISSING])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
  })

  it('adapts the legacy E2E table into source requirements when the sidecar is absent', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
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
      runDir: dir,
    })
    expect(result.missing).toEqual([])
    const extract = await readJson(e2eSuggestionsExtractPath(dir))
    expect(extract.selected_cases).toHaveLength(1)
    const source = await readJson(automationRequirementsPath(dir))
    expect(source.requirements).toHaveLength(1)
    expect(source.requirements[0].source_kind).toBe('e2e_table')
    expect(source.requirements[0].title).toBe(extract.selected_cases[0].purpose)
  })

  it('stamps legacy_plan from --legacy-plan and keeps the table fallback on resume without the flag', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    const firstParsed = parseLegacy([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
    ])
    const first = await confirmInputs({
      task: defaultTask('BCED-5250', firstParsed),
      parsed: firstParsed,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
      env: {},
    })
    expect(first.task.legacy_plan).toBe(true)
    expect(first.missing).toEqual([])

    const resumeParsed = parse([
      'BCED-5250',
      '--resume',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
    ])
    expect(resumeParsed.legacyPlan).toBe(false)
    const second = await confirmInputs({
      task: first.task,
      parsed: resumeParsed,
      mainRoot: dir,
      feature: 'BCED-5250',
      runDir: dir,
      env: {},
    })
    expect(second.task.legacy_plan).toBe(true)
    expect(second.missing).toEqual([])
    const extract = await readJson(e2eSuggestionsExtractPath(dir))
    expect(extract.selected_cases).toHaveLength(1)
    const source = await readJson(automationRequirementsPath(dir))
    expect(source.requirements[0].source_kind).toBe('e2e_table')
  })

  it('packs a missing modern closure and does not fall back to the E2E table', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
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
    expect(result.missing).toEqual([CLOSURE_MISSING])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
  })

  it('never falls back to the E2E table when a present closure is invalid, even with --legacy-plan', async () => {
    const qaPlan = copyPlan(dir, 'qa_plan_without_scenario-26.md')
    writeFileSync(join(dir, 'qa_clarification_closure.json'), JSON.stringify({
      schema_version: 'qa-clarification-closure/v0',
      status: 'closed',
    }))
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
      runDir: dir,
    })
    expect(result.missing).toEqual([CLOSURE_INVALID])
    expect(existsSync(e2eSuggestionsExtractPath(dir))).toBe(false)
    expect(existsSync(automationRequirementsPath(dir))).toBe(false)
  })
})
