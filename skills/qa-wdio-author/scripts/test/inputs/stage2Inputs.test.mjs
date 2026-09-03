import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { automationPlanPath, e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import { E2E_MISSING_HEADING } from '../../lib/inputs/e2eSuggestions.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-wdio-author', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function copyPlan(dir, name) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(FIXTURES, name), dest)
  return dest
}

describe('Stage 2 packed inputs (A2, A5) in-process', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-inputs-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  const envFor = () => ({ ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot })

  it('A2: resume with a wrong basename does not stamp qa_plan', async () => {
    const minted = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    expect(minted.exitCode).toBe(5)
    const result = await runSkill({
      argv: [
        'BCED-5250',
        '--resume',
        '--run-id', minted.runId,
        '--qa-plan', join(mainRoot, 'foo.md'),
        '--automation-user', 'eligible',
      ],
      env: envFor(),
    })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: inputs-unconfirmed')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.qa_plan).toBeNull()
    expect(task.automation_user).toBe('eligible')
    expect(task.env).toBe('u6btx')
    expect(JSON.stringify(task)).not.toMatch(/password/i)
  })

  it('leftover comprehensive without Automation suggestions is inputs-unconfirmed', async () => {
    const qaPlan = copyPlan(mainRoot, 'qa_plan_no_automation.md')
    const result = await runSkill({
      argv: [
        'BCED-5250',
        '--qa-plan', qaPlan,
        '--automation-user', 'eligible',
        '--legacy-plan',
      ],
      env: envFor(),
    })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: inputs-unconfirmed')
    expect(result.haltText).toContain(E2E_MISSING_HEADING)
    expect(result.stdout).not.toContain('SPAWN_MANIFEST:')
    expect(existsSync(e2eSuggestionsExtractPath(result.runDir))).toBe(false)
    expect(existsSync(automationPlanPath(result.runDir))).toBe(false)
  })

  it('A5: without-scenario-26 + users complete skips ineligible and spawns analyze', async () => {
    const qaPlan = copyPlan(mainRoot, 'qa_plan_without_scenario-26.md')
    const result = await runSkill({
      argv: [
        'BCED-5250',
        '--qa-plan', qaPlan,
        '--automation-user', 'eligible',
        '--legacy-plan',
      ],
      env: envFor(),
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('SPAWN_MANIFEST:')
    expect(result.haltText).not.toContain('HALT_REASON: bind-unconfirmed')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.qa_plan).toBe(qaPlan)
    expect(task.automation_user).toBe('eligible')
    expect(task.ineligible_user).toBeNull()
    expect(task.bind_map).toBeNull()
    expect(task.stages.inputs.status).toBe('completed')
    expect(task.stages.analyze.status).toBe('in_progress')
    expect(task.stages.bind.status).toBe('pending')
  })

  it('A5: without-scenario-26 missing automation-user is inputs-unconfirmed without ineligible', async () => {
    const qaPlan = copyPlan(mainRoot, 'qa_plan_without_scenario-26.md')
    const result = await runSkill({
      argv: ['BCED-5250', '--qa-plan', qaPlan],
      env: envFor(),
    })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: inputs-unconfirmed')
    expect(result.haltText).toMatch(/--automation-user is required/)
    expect(result.haltText).not.toMatch(/--ineligible-user/)
    const haltFile = readFileSync(join(result.runDir, 'halt_inputs.md'), 'utf8')
    expect(haltFile).not.toMatch(/--ineligible-user/)
  })

  it('clashes on a different --automation-user after stamp and leaves the run unfinalized', async () => {
    const qaPlan = copyPlan(mainRoot, 'qa_plan_without_scenario-26.md')
    const first = await runSkill({
      argv: [
        'BCED-5250',
        '--qa-plan', qaPlan,
        '--automation-user', 'eligible',
        '--legacy-plan',
      ],
      env: envFor(),
    })
    expect(first.exitCode).toBe(0)
    expect(first.stdout).toContain('SPAWN_MANIFEST:')
    const second = await runSkill({
      argv: [
        'BCED-5250',
        '--resume',
        '--run-id', first.runId,
        '--automation-user', 'other',
      ],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--automation-user/)
    expect(second.stderr).toMatch(/first persisted value wins/i)
    const run = readJson(join(first.runDir, 'run.json'))
    const task = readJson(join(first.runDir, 'task.json'))
    expect(run.finalized_at).toBeNull()
    expect(task.automation_user).toBe('eligible')
  })

  it('does not start bind cost when inputs are still missing', async () => {
    await runSkill({ argv: ['BCED-5250'], env: envFor() })
    const events = readJsonl(join(soleRunDir(mainRoot, 'BCED-5250'), COST_EVENTS_FILENAME))
    expect(events.some((event) => event.stage === 'bind')).toBe(false)
  })
})
