import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { GENERIC_V2_STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { validateBindMap } from '../../lib/bind/validateBindMap.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { createGitOrigin, seedHookStatusInstaller } from '../author/fixtures/gitOrigin.mjs'
import {
  DECLARED_BIND_MAP,
  pipelineEnv,
  proseArgv,
  seedSqlViewOrigin,
  sqlViewArgv,
  throughAnalyze,
} from '../pipeline/throughAnalyze.mjs'

const DECLARED_BYTES = readFileSync(DECLARED_BIND_MAP)
const laterStages = GENERIC_V2_STAGE_ORDER.filter(
  (stage) => !['init', 'inputs', 'analyze', 'plan', 'bind'].includes(stage),
)
const TC_DRAFT = loadContractFixture('tc-shape')
const PROSE_DRAFT = loadContractFixture('prose-shape')
const PROSE_REQUIREMENTS = deriveBindRequirements(PROSE_DRAFT).requirements

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function lifecycle(runDir) {
  return readJsonl(join(runDir, COST_EVENTS_FILENAME))
    .filter((event) => event.kind === 'start' || event.kind === 'end')
    .map((event) => `${event.stage}:${event.kind}`)
}

function traceSteps(runDir) {
  return readJsonl(join(runDir, 'trace.jsonl')).filter((record) => record.kind === 'step')
}

describe('Stage 2 bind after approved plan (A3)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-bind-'))
    origin = createGitOrigin()
    seedSqlViewOrigin(origin.originRoot)
    seedHookStatusInstaller(origin.originRoot)
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = () => pipelineEnv({ mainRoot, origin })
  const fixtureEnv = () => pipelineEnv({ mainRoot })

  async function throughPlanHalt({ argv, draft, env }) {
    const halted = await throughAnalyze({ runSkill, argv, env, draft })
    expect(halted.exitCode).toBe(5)
    expect(halted.haltText).toContain('HALT_REASON: plan-unconfirmed')
    return halted
  }

  it('SQL View empty requirements close bind as not_applicable and continue to author', async () => {
    const halted = await throughPlanHalt({
      argv: sqlViewArgv(mainRoot),
      draft: TC_DRAFT,
      env: envFor(),
    })
    const result = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', halted.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('SPAWN_MANIFEST:')
    expect(existsSync(join(halted.runDir, 'bind_map.json'))).toBe(false)
    expect(existsSync(join(halted.runDir, 'halt_bind.md'))).toBe(false)
    const na = traceSteps(halted.runDir).find((step) => step.name === 'not_applicable')
    expect(na).toMatchObject({
      stage: 'bind',
      status: 'ok',
      reason: 'no binding requirements',
    })
    const task = readJson(join(halted.runDir, 'task.json'))
    expect(task.bind_map).toBeNull()
    expect(task.stages.bind.status).toBe('completed')
    expect(task.stages.author.status).toBe('in_progress')
    expect(task.automation_user).toBe('tqmsuser')
    expect(task.env).toBe('pq2sm')
    for (const stage of laterStages.filter((name) => name !== 'author')) {
      expect(task.stages[stage].status).toBe('pending')
    }
    expect(lifecycle(halted.runDir)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
      'inputs:end',
      'analyze:start',
      'analyze:end',
      'plan:start',
      'plan:end',
      'bind:start',
      'bind:end',
      'author:start',
    ])
  })

  it.each([
    ['invalid JSON', '{'],
    ['password key', JSON.stringify({
      ...JSON.parse(DECLARED_BYTES.toString('utf8')),
      password: 'super-secret-xyz',
    })],
    ['extra key', JSON.stringify({
      ...JSON.parse(DECLARED_BYTES.toString('utf8')),
      extra: 'nope',
    })],
  ])('prose-shape %s map does not stamp or write bind_map.json', async (_label, body) => {
    const halted = await throughPlanHalt({
      argv: proseArgv(mainRoot),
      draft: PROSE_DRAFT,
      env: fixtureEnv(),
    })
    const bad = join(mainRoot, 'bad.json')
    writeFileSync(bad, body)
    const result = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--approve-plan',
        '--bind-map', bad,
      ],
      env: fixtureEnv(),
    })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: bind-unconfirmed')
    expect(result.haltText).not.toContain('super-secret-xyz')
    const task = readJson(join(halted.runDir, 'task.json'))
    expect(task.bind_map).toBeNull()
    expect(JSON.stringify(task)).not.toContain('super-secret-xyz')
    expect(existsSync(join(halted.runDir, 'bind_map.json'))).toBe(false)
    const haltFile = readFileSync(join(halted.runDir, 'halt_bind.md'), 'utf8')
    expect(haltFile).not.toContain('super-secret-xyz')
    expect(haltFile).toContain('targetFolder')
    expect(haltFile).toContain('folderPath')
    expect(haltFile).not.toContain('homeDashboard')
    expect(task.stages.plan.status).toBe('completed')
    expect(task.stages.bind.status).toBe('halted')
  })

  it('valid declared map persists then spawns author', async () => {
    const halted = await throughPlanHalt({
      argv: proseArgv(mainRoot),
      draft: PROSE_DRAFT,
      env: envFor(),
    })
    const result = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--approve-plan',
        '--bind-map', DECLARED_BIND_MAP,
      ],
      env: envFor(),
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('SPAWN_MANIFEST:')
    expect(readFileSync(join(halted.runDir, 'bind_map.json'))).toEqual(DECLARED_BYTES)
    const stored = validateBindMap(
      readFileSync(join(halted.runDir, 'bind_map.json'), 'utf8'),
      PROSE_REQUIREMENTS,
    )
    expect(stored.ok).toBe(true)
    expect(stored.value.targetFolder.id).toBe('0123456789ABCDEF0123456789ABCDEF')
    const task = readJson(join(halted.runDir, 'task.json'))
    expect(task.bind_map).toBe(DECLARED_BIND_MAP)
    expect(task).not.toHaveProperty('password')
    expect(task.stages.plan.status).toBe('completed')
    expect(task.stages.bind.status).toBe('completed')
    expect(task.stages.author.status).toBe('in_progress')
    expect(JSON.stringify(task)).not.toMatch(/password/i)
  })

  it('is idempotent for the same --bind-map path on resume', async () => {
    const halted = await throughPlanHalt({
      argv: proseArgv(mainRoot),
      draft: PROSE_DRAFT,
      env: envFor(),
    })
    const first = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--approve-plan',
        '--bind-map', DECLARED_BIND_MAP,
      ],
      env: envFor(),
    })
    expect(first.exitCode).toBe(0)
    const second = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--bind-map', DECLARED_BIND_MAP,
      ],
      env: envFor(),
    })
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(readJson(join(halted.runDir, 'task.json')).bind_map).toBe(DECLARED_BIND_MAP)
    expect(readFileSync(join(halted.runDir, 'bind_map.json'))).toEqual(DECLARED_BYTES)
  })

  it('persists uppercase ids when the source map used lowercase hex', async () => {
    const original = JSON.parse(DECLARED_BYTES.toString('utf8'))
    const lowercase = {
      ...original,
      targetFolder: { ...original.targetFolder, id: original.targetFolder.id.toLowerCase() },
    }
    const source = join(mainRoot, 'lowercase.json')
    writeFileSync(source, `${JSON.stringify(lowercase, null, 2)}\n`)
    const halted = await throughPlanHalt({
      argv: proseArgv(mainRoot),
      draft: PROSE_DRAFT,
      env: envFor(),
    })
    const result = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--approve-plan',
        '--bind-map', source,
      ],
      env: envFor(),
    })
    expect(result.exitCode).toBe(0)
    const task = readJson(join(halted.runDir, 'task.json'))
    expect(task.bind_map).toBe(source)
    const stored = JSON.parse(readFileSync(join(halted.runDir, 'bind_map.json'), 'utf8'))
    expect(stored.targetFolder.id).toBe(original.targetFolder.id)
  })
})
