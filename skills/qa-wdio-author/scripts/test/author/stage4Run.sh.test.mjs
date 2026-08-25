import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../../test-support/spawnResilient.mjs'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-wdio-author/scripts/run.sh')
const PLAN_WITH = join(SCRIPT_DIR, '..', 'inputs', 'fixtures', 'qa_plan_with_scenario-26.md')
const BIND_FIXTURE = join(SCRIPT_DIR, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const SPAWN_TIMEOUT = 90000
const TEST_TIMEOUT = SPAWN_TIMEOUT * 2 * 2 + 5000

function sandboxEnv(root, origin) {
  return {
    ...process.env,
    QA_SKILLS_MAIN_ROOT: root,
    WEB_DOSSIER_ROOT: origin.originRoot,
    QA_WDIO_WORKTREE: origin.worktreePath,
    TEST_SPAWN_OUTPUT_MODE: '',
  }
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

function spawnRun(args, mainRoot, origin) {
  return spawnResilient('bash', [RUN_SH, ...args], {
    env: sandboxEnv(mainRoot, origin),
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT,
  })
}

function lifecycle(runDir) {
  return readFileSync(join(runDir, COST_EVENTS_FILENAME), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((event) => event.kind === 'start' || event.kind === 'end')
    .map((event) => `${event.stage}:${event.kind}`)
}

describe('run.sh Stage 4 A2/A3', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s4-runsh-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('through bind then --resume --approve-plan prints SPAWN_MANIFEST on stdout', { timeout: TEST_TIMEOUT }, () => {
    const qaPlan = join(mainRoot, 'qa_plan_final.md')
    copyFileSync(PLAN_WITH, qaPlan)
    const first = spawnRun([
      'BCED-5250',
      '--qa-plan', qaPlan,
      '--automation-user', 'eligible',
      '--ineligible-user', 'hidden',
      '--bind-map', BIND_FIXTURE,
    ], mainRoot, origin)
    expect(first.status, describeSpawn(first)).toBe(5)
    expect(combined(first)).toContain('HALT_REASON: plan-unconfirmed')

    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const second = spawnRun([
      'BCED-5250',
      '--resume',
      '--approve-plan',
    ], mainRoot, origin)
    expect(second.status, describeSpawn(second)).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(second.stdout).toContain(join(runDir, 'spawn_manifest_author.json'))
    expect(combined(second)).not.toContain('HALT_REASON: plan-unconfirmed')

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.plan.status).toBe('completed')
    expect(task.stages.author.status).toBe('in_progress')
    expect(task.stages.local_run.status).toBe('pending')
    expect(lifecycle(runDir)).toContain('author:start')
    expect(lifecycle(runDir)).not.toContain('author:end')
    expect(lifecycle(runDir)).not.toContain('local_run:start')
  })
})
