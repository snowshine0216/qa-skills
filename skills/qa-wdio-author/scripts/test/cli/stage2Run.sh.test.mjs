import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../../test-support/spawnResilient.mjs'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-wdio-author/scripts/run.sh')
const PLAN_WITH = join(SCRIPT_DIR, '..', 'inputs', 'fixtures', 'qa_plan_with_scenario-26.md')
const BIND_FIXTURE = join(SCRIPT_DIR, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const SPAWN_TIMEOUT = 90000
const TEST_TIMEOUT = SPAWN_TIMEOUT * 2 * 2 + 5000

function sandboxEnv(root) {
  return { ...process.env, QA_SKILLS_MAIN_ROOT: root }
}

function combined(result) {
  return `${result.stdout ?? ''}\n${result.stderr ?? ''}`
}

function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-wdio-author', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}

function spawnRun(args, mainRoot) {
  return spawnResilient('bash', [RUN_SH, ...args], {
    env: sandboxEnv(mainRoot),
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT,
  })
}

describe('run.sh Stage 2 A2–A4', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-runsh-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  it('A2: mint then resume with a bad qa-plan basename does not stamp qa_plan', { timeout: TEST_TIMEOUT }, () => {
    const minted = spawnRun(['BCED-5250'], mainRoot)
    expect(minted.status, describeSpawn(minted)).toBe(5)
    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const resumed = spawnRun([
      'BCED-5250',
      '--resume',
      '--qa-plan',
      join(mainRoot, 'qa_plan.md'),
    ], mainRoot)
    expect(resumed.status, describeSpawn(resumed)).toBe(5)
    expect(combined(resumed)).toContain('HALT_REASON: inputs-unconfirmed')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.qa_plan).toBeNull()
  })

  it('A3: invalid bind-map before analyze does not stamp or write bind_map.json', { timeout: TEST_TIMEOUT }, () => {
    const minted = spawnRun(['BCED-5250'], mainRoot)
    expect(minted.status, describeSpawn(minted)).toBe(5)
    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const qaPlan = join(mainRoot, 'qa_plan_final.md')
    copyFileSync(PLAN_WITH, qaPlan)
    const bad = join(mainRoot, 'bad.json')
    writeFileSync(bad, '{')
    const resumed = spawnRun([
      'BCED-5250',
      '--resume',
      '--qa-plan',
      qaPlan,
      '--automation-user',
      'eligible',
      '--ineligible-user',
      'hidden',
      '--bind-map',
      bad,
      '--legacy-plan',
    ], mainRoot)
    expect(resumed.status, describeSpawn(resumed)).toBe(0)
    expect(combined(resumed)).toContain('SPAWN_MANIFEST:')
    expect(combined(resumed)).not.toContain('HALT_REASON: bind-unconfirmed')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.bind_map).toBeNull()
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('A4: confirmed inputs spawn analyze before plan or bind', { timeout: TEST_TIMEOUT }, () => {
    const minted = spawnRun(['BCED-5250'], mainRoot)
    expect(minted.status, describeSpawn(minted)).toBe(5)
    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const qaPlan = join(mainRoot, 'qa_plan_final.md')
    copyFileSync(PLAN_WITH, qaPlan)
    const resumed = spawnRun([
      'BCED-5250',
      '--resume',
      '--qa-plan',
      qaPlan,
      '--automation-user',
      'eligible',
      '--ineligible-user',
      'hidden',
      '--bind-map',
      BIND_FIXTURE,
      '--legacy-plan',
    ], mainRoot)
    expect(resumed.status, describeSpawn(resumed)).toBe(0)
    expect(combined(resumed)).toContain('SPAWN_MANIFEST:')
    expect(combined(resumed)).not.toContain('HALT_REASON: plan-unconfirmed')
    expect(existsSync(join(runDir, 'automation_plan.md'))).toBe(false)
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.bind_map).toBeNull()
    expect(task.automation_user).toBe('eligible')
    expect(task.ineligible_user).toBe('hidden')
    expect(task.env).toBe('u6btx')
    expect(task.stages.analyze.status).toBe('in_progress')
    expect(task.stages.plan.status).toBe('pending')
    expect(task.stages.bind.status).toBe('pending')
  })
})
