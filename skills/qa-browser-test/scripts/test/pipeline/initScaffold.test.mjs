// skills/qa-browser-test/scripts/test/pipeline/initScaffold.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildEnvironmentData, prepareContextDir, writeRunScaffold } from '../../lib/pipeline/initScaffold.mjs'

describe('buildEnvironmentData', () => {
  it('projects envs, run_id and the headless flag', () => {
    expect(buildEnvironmentData({ envs: { library: { urls: {} } }, run_id: 'BCIN-1', flags: { headless: false } }))
      .toEqual({ envs: { library: { urls: {} } }, project: 'BCIN-1', headless: false, library_execution_policy: 'required-five-ai-admin-v1' })
  })

  it('defaults headless to TRUE when flags are absent', () => {
    expect(buildEnvironmentData({ run_id: 'BCIN-1' })).toEqual({ envs: {}, project: 'BCIN-1', headless: true })
  })

  it('preserves an explicit headless:false — ?? not ||, so false is not "unset"', () => {
    expect(buildEnvironmentData({ run_id: 'X', flags: { headless: false } }).headless).toBe(false)
  })

  it('substitutes {} for missing envs rather than emitting null', () => {
    expect(buildEnvironmentData({ run_id: 'X', envs: null }).envs).toEqual({})
  })
})

describe('prepareContextDir', () => {
  let runDir, planDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-scaffold-run-'))
    planDir = mkdtempSync(join(tmpdir(), 'qabt-scaffold-plan-'))
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(planDir, { recursive: true, force: true })
  })

  const writePlan = () => {
    const planPath = join(planDir, 'qa_plan_final.md')
    writeFileSync(planPath, '# plan\n')
    return planPath
  }

  it('creates <runDir>/context and returns its path', async () => {
    const contextDir = await prepareContextDir({ runDir })
    expect(contextDir).toBe(join(runDir, 'context'))
    expect(statSync(contextDir).isDirectory()).toBe(true)
  })

  it('copies the QA plan in under the canonical input name', async () => {
    await prepareContextDir({ runDir, qaPlan: writePlan() })
    expect(readFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).toBe('# plan\n')
  })

  it('carries the v3 execution-contract sidecar when it sits beside the plan', async () => {
    const planPath = writePlan()
    writeFileSync(join(planDir, 'qa_execution_contract.json'), '{"v":3}')
    await prepareContextDir({ runDir, qaPlan: planPath })
    expect(readFileSync(join(runDir, 'context', 'qa_execution_contract.json'), 'utf8')).toBe('{"v":3}')
  })

  it('leaves the contract absent when there is none — the normal legacy v1/v2 case', async () => {
    await prepareContextDir({ runDir, qaPlan: writePlan() })
    expect(existsSync(join(runDir, 'context', 'qa_execution_contract.json'))).toBe(false)
  })

  it('carries qa_clarification_closure.json when it sits beside the plan', async () => {
    const planPath = writePlan()
    writeFileSync(join(planDir, 'qa_clarification_closure.json'), '{"status":"closed"}')
    await prepareContextDir({ runDir, qaPlan: planPath })
    expect(readFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), 'utf8'))
      .toBe('{"status":"closed"}')
  })

  it('leaves the clarification closure absent when none sits beside the plan — does not invent one', async () => {
    await prepareContextDir({ runDir, qaPlan: writePlan() })
    expect(existsSync(join(runDir, 'context', 'qa_clarification_closure.json'))).toBe(false)
  })

  it('does not look for a contract at all when no plan was supplied', async () => {
    // The sidecar is resolved relative to the PLAN. With no plan there is no
    // directory to look beside, and dirname(undefined) would throw.
    await expect(prepareContextDir({ runDir })).resolves.toBe(join(runDir, 'context'))
    expect(existsSync(join(runDir, 'context', 'qa_plan_input.md'))).toBe(false)
  })

  it('is safe to re-run on an existing context dir (resume)', async () => {
    await prepareContextDir({ runDir, qaPlan: writePlan() })
    await expect(prepareContextDir({ runDir, qaPlan: writePlan() })).resolves.toBeTruthy()
  })
})

describe('writeRunScaffold', () => {
  let runDir, contextDir
  beforeEach(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-scaffold-write-'))
    contextDir = await prepareContextDir({ runDir })
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const task = { run_id: 'BCIN-1', envs: { library: { urls: { default: 'https://x' } } }, flags: { headless: true } }

  it('writes environment.json into the CONTEXT dir, not the run root', async () => {
    await writeRunScaffold({ runDir }, contextDir, task)
    expect(existsSync(join(runDir, 'environment.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(contextDir, 'environment.json'), 'utf8')))
      .toEqual({ envs: task.envs, project: 'BCIN-1', headless: true, library_execution_policy: 'required-five-ai-admin-v1' })
  })

  it('creates the screenshots and test-data subtrees later stages write into', async () => {
    await writeRunScaffold({ runDir }, contextDir, task)
    expect(statSync(join(runDir, 'screenshots')).isDirectory()).toBe(true)
    expect(statSync(join(runDir, 'test-data')).isDirectory()).toBe(true)
  })

  it('seeds run_usage.json with the canonical empty shape', async () => {
    await writeRunScaffold({ runDir }, contextDir, task)
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage).toMatchObject({ requested: true, captured_keys: [], coverage_status: 'not_reported' })
    expect(usage.totals).toMatchObject({ input_tokens: expect.any(Number), output_tokens: expect.any(Number) })
  })

  it('reflects the task it is GIVEN, so a seed-derived task is what lands on disk', async () => {
    await writeRunScaffold({ runDir }, contextDir, { ...task, run_id: 'AFTER-SEED' })
    expect(JSON.parse(readFileSync(join(contextDir, 'environment.json'), 'utf8')).project).toBe('AFTER-SEED')
  })

  it('is idempotent — a resume re-runs it over existing dirs without throwing', async () => {
    await writeRunScaffold({ runDir }, contextDir, task)
    await expect(writeRunScaffold({ runDir }, contextDir, task)).resolves.toBeUndefined()
  })
})

 it('preserves a historical environment without upgrading its recorded policy on resume', async () => {
   const runDir = mkdtempSync(join(tmpdir(), 'qbt-historical-env-'))
   const contextDir = join(runDir, 'context')
   try {
     await prepareContextDir({ runDir })
     writeFileSync(join(contextDir, 'environment.json'), JSON.stringify({ envs: { library: { urls: {} } } }))
     await writeRunScaffold({ runDir }, contextDir, { run_id: 'old', envs: { library: { urls: {} } } })
     expect(JSON.parse(readFileSync(join(contextDir, 'environment.json'), 'utf8')).library_execution_policy).toBeUndefined()
   } finally { rmSync(runDir, { recursive: true, force: true }) }
 })
