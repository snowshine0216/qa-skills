import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { validateBindMap } from '../../lib/bind/validateBindMap.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', 'inputs', 'fixtures')
const BIND_FIXTURE = join(HERE, 'fixtures', 'valid-bind-map.json')
const BIND_BYTES = readFileSync(BIND_FIXTURE)
const laterStages = STAGE_ORDER.filter((stage) => !['init', 'inputs', 'bind', 'plan'].includes(stage))

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

function lifecycle(runDir) {
  return readJsonl(join(runDir, COST_EVENTS_FILENAME))
    .filter((event) => event.kind === 'start' || event.kind === 'end')
    .map((event) => `${event.stage}:${event.kind}`)
}

describe('Stage 2 bind + plan halt (A3, A4) in-process', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-bind-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  const envFor = () => ({ ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot })

  const validInputs = (bindMap) => {
    const qaPlan = copyPlan(mainRoot)
    return [
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
      '--ineligible-user', 'hidden',
      ...(bindMap ? ['--bind-map', bindMap] : []),
    ]
  }

  it('A3: invalid JSON bind-map does not stamp or write bind_map.json', async () => {
    const bad = join(mainRoot, 'bad.json')
    writeFileSync(bad, '{')
    const result = await runSkill({ argv: validInputs(bad), env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: bind-unconfirmed')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.bind_map).toBeNull()
    expect(existsSync(join(result.runDir, 'bind_map.json'))).toBe(false)
    expect(existsSync(join(result.runDir, 'halt_bind.md'))).toBe(true)
    expect(task.qa_plan).toBeTruthy()
    expect(task.automation_user).toBe('eligible')
    expect(task.ineligible_user).toBe('hidden')
  })

  it('A3: password-key map does not stamp and never echoes the secret', async () => {
    const secret = join(mainRoot, 'secret.json')
    writeFileSync(secret, JSON.stringify({
      ...JSON.parse(BIND_BYTES.toString('utf8')),
      password: 'super-secret-xyz',
    }))
    const result = await runSkill({ argv: validInputs(secret), env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: bind-unconfirmed')
    expect(result.haltText).not.toContain('super-secret-xyz')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.bind_map).toBeNull()
    expect(JSON.stringify(task)).not.toContain('super-secret-xyz')
    expect(existsSync(join(result.runDir, 'bind_map.json'))).toBe(false)
    const haltFile = readFileSync(join(result.runDir, 'halt_bind.md'), 'utf8')
    expect(haltFile).not.toContain('super-secret-xyz')
  })

  it('A3: extra-key map does not stamp', async () => {
    const extra = join(mainRoot, 'extra.json')
    writeFileSync(extra, JSON.stringify({
      ...JSON.parse(BIND_BYTES.toString('utf8')),
      extra: 'nope',
    }))
    const result = await runSkill({ argv: validInputs(extra), env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: bind-unconfirmed')
    expect(readJson(join(result.runDir, 'task.json')).bind_map).toBeNull()
    expect(existsSync(join(result.runDir, 'bind_map.json'))).toBe(false)
  })

  it('A4: valid bind copies bytes, stamps users/env, and halts plan-unconfirmed', async () => {
    const result = await runSkill({ argv: validInputs(BIND_FIXTURE), env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(result.haltText).toContain('--approve-plan')
    expect(result.haltText).toMatch(/^PLAN_DIGEST: sha256:[a-f0-9]{64}$/m)
    expect(existsSync(join(result.runDir, 'automation_plan.md'))).toBe(true)
    expect(readFileSync(join(result.runDir, 'bind_map.json'))).toEqual(BIND_BYTES)
    const stored = validateBindMap(readFileSync(join(result.runDir, 'bind_map.json'), 'utf8'))
    expect(stored.ok).toBe(true)
    expect(stored.value.project.id).toBe('0123456789ABCDEF0123456789ABCDEF')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.automation_user).toBe('eligible')
    expect(task.ineligible_user).toBe('hidden')
    expect(task.env).toBe('u6btx')
    expect(task.bind_map).toBe(BIND_FIXTURE)
    expect(task).not.toHaveProperty('password')
    expect(task.stages.inputs.status).toBe('completed')
    expect(task.stages.bind.status).toBe('completed')
    expect(task.stages.plan.status).toBe('halted')
    for (const stage of laterStages) {
      expect(task.stages[stage].status).toBe('pending')
    }
    expect(lifecycle(result.runDir)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
      'inputs:end',
      'bind:start',
      'bind:end',
      'plan:start',
    ])
    expect(JSON.stringify(task)).not.toMatch(/password/i)
  })

  it('is idempotent for the same --bind-map path on resume', async () => {
    const first = await runSkill({ argv: validInputs(BIND_FIXTURE), env: envFor() })
    expect(first.exitCode).toBe(5)
    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--bind-map', BIND_FIXTURE],
      env: envFor(),
    })
    expect(second.exitCode).toBe(5)
    expect(second.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(readJson(join(first.runDir, 'task.json')).bind_map).toBe(BIND_FIXTURE)
    expect(readFileSync(join(first.runDir, 'bind_map.json'))).toEqual(BIND_BYTES)
  })

  it('clashes on a different --bind-map after a valid persist', async () => {
    const first = await runSkill({ argv: validInputs(BIND_FIXTURE), env: envFor() })
    expect(first.exitCode).toBe(5)
    const other = join(mainRoot, 'other.json')
    writeFileSync(other, BIND_BYTES)
    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--bind-map', other],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--bind-map/)
    expect(second.stderr).toMatch(/first persisted value wins/i)
    expect(readJson(join(first.runDir, 'task.json')).bind_map).toBe(BIND_FIXTURE)
  })

  it('persists uppercase ids when the source map used lowercase hex', async () => {
    const original = JSON.parse(BIND_BYTES.toString('utf8'))
    const lowercase = {
      ...original,
      project: { ...original.project, id: original.project.id.toLowerCase() },
      homeDashboard: { ...original.homeDashboard, id: original.homeDashboard.id.toLowerCase() },
      homeReport: { ...original.homeReport, id: original.homeReport.id.toLowerCase() },
      folderDocument: { ...original.folderDocument, id: original.folderDocument.id.toLowerCase() },
      folderReport: { ...original.folderReport, id: original.folderReport.id.toLowerCase() },
    }
    const source = join(mainRoot, 'lowercase.json')
    writeFileSync(source, `${JSON.stringify(lowercase, null, 2)}\n`)
    const result = await runSkill({ argv: validInputs(source), env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: plan-unconfirmed')
    const task = readJson(join(result.runDir, 'task.json'))
    expect(task.bind_map).toBe(source)
    const stored = JSON.parse(readFileSync(join(result.runDir, 'bind_map.json'), 'utf8'))
    expect(stored.project.id).toBe(original.project.id)
    expect(stored.homeReport.id).toBe(original.homeReport.id)
  })
})
