import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../../test-support/spawnResilient.mjs'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contractDigest, contractPath, automationPlanPath } from '../../lib/contract/paths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { historicalInput } from '../pipeline/historicalInput.mjs'
import { writeDraft } from '../analyze/writeDraft.mjs'
import { writeReuseEvidence } from '../analyze/writeReuseEvidence.mjs'
import { createGitOrigin, seedHookStatusInstaller } from '../author/fixtures/gitOrigin.mjs'
import {
  pipelineEnv,
  seedSqlViewOrigin,
  spawnManifestPath,
  sqlViewArgv,
} from '../pipeline/throughAnalyze.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-wdio-author/scripts/run.sh')
const SPAWN_TIMEOUT = 90000
const TEST_TIMEOUT = SPAWN_TIMEOUT * 2 * 3 + 5000
const TC_DRAFT = loadContractFixture('tc-shape')
const TC_DIGEST = contractDigest(TC_DRAFT)

function sandboxEnv(root, origin) {
  return pipelineEnv({ mainRoot: root, origin })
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

describe('run.sh Stage 2 plan A2', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-runsh-'))
    origin = createGitOrigin()
    seedSqlViewOrigin(origin.originRoot)
    seedHookStatusInstaller(origin.originRoot)
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('analyze spawn, seeded draft, plan halt, then --approve-plan spawns author', { timeout: TEST_TIMEOUT }, async () => {
    const first = spawnRun(sqlViewArgv(mainRoot), mainRoot, origin)
    expect(first.status, describeSpawn(first)).toBe(0)
    expect(first.stdout).toContain('SPAWN_MANIFEST:')
    expect(spawnManifestPath(first.stdout)).toMatch(/spawn_manifest_analyze\.json$/)

    const runDir = soleRunDir(mainRoot, 'BCIN-9122')
    await historicalInput(runDir, TC_DRAFT.version)
    await writeDraft(runDir, TC_DRAFT)
    await writeReuseEvidence(runDir, origin.originRoot)

    const resumed = spawnRun(['BCIN-9122', '--resume'], mainRoot, origin)
    expect(resumed.status, describeSpawn(resumed)).toBe(5)
    expect(combined(resumed)).toContain('HALT_REASON: plan-unconfirmed')
    expect(combined(resumed)).toContain(`PLAN_DIGEST: ${TC_DIGEST}`)
    expect(existsSync(automationPlanPath(runDir))).toBe(true)
    expect(contractDigest(JSON.parse(readFileSync(contractPath(runDir), 'utf8')))).toBe(TC_DIGEST)

    const approved = spawnRun([
      'BCIN-9122',
      '--resume',
      '--approve-plan',
    ], mainRoot, origin)
    expect(approved.status, describeSpawn(approved)).toBe(0)
    expect(approved.stdout).toContain('SPAWN_MANIFEST:')
    expect(spawnManifestPath(approved.stdout)).toMatch(/spawn_manifest_author\.json$/)
    expect(combined(approved)).not.toContain('HALT_REASON: plan-unconfirmed')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.plan_approval.approved).toBe(true)
    expect(task.plan_approval.digest).toBe(TC_DIGEST)
    expect(task.plan_digest).toBe(TC_DIGEST)
    expect(task.stages.plan.status).toBe('completed')
    expect(task.stages.bind.status).toBe('completed')
    expect(task.stages.author.status).toBe('in_progress')
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
    expect(existsSync(automationPlanPath(runDir))).toBe(true)
  })
})
