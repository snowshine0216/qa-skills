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
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import {
  WDIO_CONFIG_XML,
  WDIO_OBJECTS_JS,
  WDIO_USERS_JS,
} from '../../lib/author/paths.mjs'
import { STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { createGitOrigin, snapshotOrigin } from './fixtures/gitOrigin.mjs'
import { writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', 'inputs', 'fixtures')
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'

const HEX = Object.freeze({
  project: '0123456789ABCDEF0123456789ABCDEF',
  homeDashboard: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  homeReport: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  folderDocument: 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  folderReport: 'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
})

const TC_IDS = Object.freeze([
  'BCED-5250_01',
  'BCED-5250_02',
  'BCED-5250_03',
  'BCED-5250_04',
  'BCED-5250_05',
])

const laterAfterAuthor = STAGE_ORDER.filter(
  (stage) => !['init', 'inputs', 'bind', 'plan', 'author'].includes(stage),
)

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

function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

function throughBindArgv(mainRoot, bindMap = BIND_FIXTURE) {
  return [
    'BCED-5250',
    '--qa-plan', copyPlan(mainRoot),
    '--automation-user', 'eligible',
    '--ineligible-user', 'hidden',
    '--bind-map', bindMap,
  ]
}

function authorCost(runDir) {
  return lifecycle(runDir).filter((entry) => entry.startsWith('author:'))
}

describe('Stage 4 author pipeline (A2–A5)', () => {
  let mainRoot
  let origin
  let stubs

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s4-author-'))
    origin = createGitOrigin()
    stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 0 } })
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = (extra = {}) => ({
    ...process.env,
    QA_SKILLS_MAIN_ROOT: mainRoot,
    WEB_DOSSIER_ROOT: origin.originRoot,
    QA_WDIO_WORKTREE: origin.worktreePath,
    TEST_SPAWN_OUTPUT_MODE: '',
    QA_WDIO_RUNNER: stubs.wdio,
    QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
    ...extra,
  })

  async function haltThenApprove({ bindMap = BIND_FIXTURE, extraEnv = {} } = {}) {
    const env = envFor(extraEnv)
    const first = await runSkill({ argv: throughBindArgv(mainRoot, bindMap), env })
    expect(first.exitCode).toBe(5)
    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env,
    })
    return { first, second, env }
  }

  it('A2+A3: approve writes script files, spawns implementer, leaves author cost open', async () => {
    const before = snapshotOrigin(origin.originRoot)
    expect(before.branch).toBe('m2021')
    expect(origin.originRoot).not.toBe(LIVE_WEB_DOSSIER)
    expect(origin.originRoot.startsWith(`${LIVE_WEB_DOSSIER}/`)).toBe(false)

    const { first, second } = await haltThenApprove()
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(second.stdout).toContain(join(first.runDir, 'spawn_manifest_author.json'))
    expect(second.haltText).toBe('')

    const xml = readFileSync(join(origin.worktreePath, WDIO_CONFIG_XML), 'utf8')
    expect(xml.match(/<TestSuite /g)).toHaveLength(2)
    for (const id of TC_IDS) {
      expect(xml).toContain(`<TC>${id}</TC>`)
    }
    expect(xml).not.toContain('[BCED-5250_')

    const objects = readFileSync(join(origin.worktreePath, WDIO_OBJECTS_JS), 'utf8')
    expect(objects).toMatch(/export const homeDashboard = \{[\s\S]*type: 55/)
    for (const id of Object.values(HEX)) {
      expect(objects).toContain(`id: '${id}'`)
    }

    const users = readFileSync(join(origin.worktreePath, WDIO_USERS_JS), 'utf8')
    expect(users).toBe([
      'export const ineligibleUser = {',
      "  username: 'hidden',",
      '};',
      '',
    ].join('\n'))
    expect(users).not.toMatch(/\bpassword\b/)

    expect(snapshotOrigin(origin.originRoot)).toEqual(before)
    expect(origin.originRoot).not.toBe(LIVE_WEB_DOSSIER)

    const manifest = readJson(join(first.runDir, 'spawn_manifest_author.json'))
    const envelope = dispatchOf(manifest.requests[0])
    expect(envelope.agentName).toBe('implementer')
    expect(envelope.args.task).toContain('objectDescription.js')
    expect(envelope.args.task).toContain('switchUser')
    expect(envelope.args.task).toContain(origin.worktreePath)
    expect(envelope.args.task).not.toContain(LIVE_WEB_DOSSIER)

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.plan.status).toBe('completed')
    expect(task.stages.author.status).toBe('in_progress')
    for (const stage of laterAfterAuthor) {
      expect(task.stages[stage].status).toBe('pending')
    }
    expect(authorCost(first.runDir)).toEqual(['author:start'])
    expect(lifecycle(first.runDir)).not.toContain('local_run:start')
  })

  it('A4: materialize then --resume closes author without re-spawn', async () => {
    const { first, second } = await haltThenApprove()
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(readJson(join(first.runDir, 'task.json')).stages.author.status).toBe('in_progress')

    const closed = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId],
      env: envFor({ TEST_SPAWN_OUTPUT_MODE: 'materialize' }),
    })
    expect(closed.exitCode).toBe(5)
    expect(closed.stderr).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(closed.stdout ?? '').not.toContain('SPAWN_MANIFEST:')

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.author.status).toBe('completed')
    expect(authorCost(first.runDir)).toEqual(['author:start', 'author:end'])
    expect(existsSync(join(origin.worktreePath, 'constants/library.js'))).toBe(false)
    expect(existsSync(join(origin.worktreePath, 'featureMapping.json'))).toBe(false)

    const diff = readFileSync(join(first.runDir, 'author-diff.txt'), 'utf8')
    expect(diff).toContain('ItemInfo_Description.config.xml')
    expect(diff).toContain('objects.js')
    expect(diff).toContain('users.js')
    expect(diff).toContain('ItemInfo_Description.spec.js')
    expect(diff).toContain('ItemInfo_Description_Privilege.spec.js')
    expect(diff).toContain('objectDescription.js')
    expect(diff).toContain('InfoWindow.js')
    expect(diff).toContain('ListView.js')
    expect(diff).not.toMatch(/password/i)
    expect(diff).not.toContain('bind_map.json')

    const again = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId],
      env: envFor(),
    })
    expect(again.exitCode).toBe(5)
    expect(again.stderr).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(again.stdout ?? '').not.toContain('SPAWN_MANIFEST:')
    expect(readJson(join(first.runDir, 'task.json')).stages.author.status).toBe('completed')
    expect(authorCost(first.runDir)).toEqual(['author:start', 'author:end'])
  })

  it('A5: objects.js follows runDir bind_map.json, not a mutated operator file', async () => {
    const operatorMap = join(mainRoot, 'operator-bind-map.json')
    copyFileSync(BIND_FIXTURE, operatorMap)
    const { first, second } = await haltThenApprove({ bindMap: operatorMap })
    expect(second.exitCode).toBe(0)

    const mutated = JSON.parse(readFileSync(operatorMap, 'utf8'))
    mutated.homeDashboard.id = 'EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE'
    mutated.homeDashboard.name = 'MUTATED-OPERATOR'
    writeFileSync(operatorMap, `${JSON.stringify(mutated, null, 2)}\n`)

    const resumed = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId],
      env: envFor(),
    })
    expect(resumed.exitCode).toBe(0)
    expect(resumed.stdout).toContain('SPAWN_MANIFEST:')
    expect(readJson(join(first.runDir, 'task.json')).stages.author.status).toBe('in_progress')

    const objects = readFileSync(join(origin.worktreePath, WDIO_OBJECTS_JS), 'utf8')
    expect(objects).toContain(`id: '${HEX.homeDashboard}'`)
    expect(objects).toContain("name: 'Home Dashboard'")
    expect(objects).toContain('type: 55')
    expect(objects).not.toContain('MUTATED-OPERATOR')
    expect(objects).not.toContain('EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE')
  })
})
