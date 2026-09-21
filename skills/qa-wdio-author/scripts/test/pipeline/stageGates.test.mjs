import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  reuseEvidenceDigest,
  reuseEvidencePath,
} from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { driveAnalyze } from '../../lib/analyze/driveAnalyze.mjs'
import { driveAuthor } from '../../lib/author/driveAuthor.mjs'
import { authorReceiptPath } from '../../lib/author/artifactPaths.mjs'
import { contractDigest, contractPath } from '../../lib/contract/paths.mjs'
import { driveLocalRun } from '../../lib/local-run/driveLocalRun.mjs'
import { drivePlan } from '../../lib/pipeline/driveStages.mjs'
import { defaultTask, saveState } from '../../lib/pipeline/runState.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from '../analyze/writeDraft.mjs'
import { writeExtract } from '../analyze/writeExtract.mjs'
import { writeReuseEvidence } from '../analyze/writeReuseEvidence.mjs'
import { createGitOrigin, git } from '../author/fixtures/gitOrigin.mjs'
import { authorClosed } from '../local-run/fixtures/pipeline.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CHECKOUT = join(HERE, '../analyze/fixtures/sql-view-checkout')
const SQL_VIEW = join(HERE, '../analyze/fixtures/sql-view-checkout')
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-gates'
const CONTRACT = loadContractFixture('tc-shape')

const readJsonl = (path) => {
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  } catch {
    return []
  }
}

function gatesOf(runDir, id) {
  return readJsonl(join(runDir, 'trace.jsonl')).filter((row) => row.kind === 'gate' && row.gate === id)
}

function seedSqlView(originRoot) {
  cpSync(join(SQL_VIEW, 'tests'), join(originRoot, 'tests'), { recursive: true })
  git(originRoot, 'add', '-A')
  git(originRoot, 'commit', '-qm', 'sql-view stub')
  const head = git(originRoot, 'rev-parse', 'HEAD')
  git(originRoot, 'update-ref', 'refs/remotes/origin/m2021', head)
  return head
}

describe('contract_validation via driveAnalyze', () => {
  let runDir
  let task

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-gate-analyze-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
    task = {
      ...defaultTask(FEATURE, {}, { runId: RUN_ID }),
      qa_plan: '/tmp/qa_plan_final.md',
    }
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  const save = async (next) => {
    task = next
  }

  it('records pass when a valid draft is promoted', async () => {
    await writeDraft(runDir, loadContractFixture('tc-shape'))
    await writeExtract(runDir, loadContractFixture('tc-shape'))
    const result = await driveAnalyze({
      runDir,
      runId: RUN_ID,
      parsed: { feature: FEATURE, requestText: 'TC81200_1' },
      task,
      save,
      checkoutRoot: CHECKOUT,
    })
    expect(result.task.stages.analyze.status).toBe('completed')
    expect(gatesOf(runDir, 'contract_validation')).toEqual([
      expect.objectContaining({ verdict: 'pass', gate: 'contract_validation' }),
    ])
  })
})

describe('plan_approval via drivePlan', () => {
  let runDir
  let task
  let fixture

  beforeEach(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-gate-plan-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
    mkdirSync(join(runDir, 'work'), { recursive: true })
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    fixture = createGitOrigin()
    await writeReuseEvidence(runDir, fixture.originRoot)
    task = defaultTask(FEATURE, { env: 'pq2sm' }, { runId: RUN_ID })
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(fixture.sandbox, { recursive: true, force: true })
  })

  const save = async (next) => {
    task = next
  }

  it('records fail on halt and pass on --approve-plan without a second cost start', async () => {
    const halted = await drivePlan({
      runDir,
      runId: RUN_ID,
      parsed: { feature: FEATURE, approvePlan: false },
      task,
      save,
    })
    expect(halted.task.stages.plan.status).toBe('halted')
    expect(gatesOf(runDir, 'plan_approval').map((row) => row.verdict)).toEqual(['fail'])

    const approved = await drivePlan({
      runDir,
      runId: RUN_ID,
      parsed: { feature: FEATURE, approvePlan: true },
      task: halted.task,
      save,
    })
    expect(approved.task.stages.plan.status).toBe('completed')
    expect(gatesOf(runDir, 'plan_approval').map((row) => row.verdict)).toEqual(['fail', 'pass'])
    const cost = readJsonl(join(runDir, 'cost_events.jsonl'))
      .filter((event) => event.stage === 'plan')
    expect(cost.map((event) => event.kind)).toEqual(['start', 'end'])
    const opens = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'plan' && row.lifecycle === 'open')
    expect(opens).toHaveLength(1)
  })
})

describe('author_completion via driveAuthor', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('records pass when the receipt and contract files match', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-gate-author-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
    mkdirSync(join(runDir, 'work'), { recursive: true })
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    await writeReuseEvidence(runDir, fixture.originRoot)
    let task = defaultTask(FEATURE, {}, { runId: RUN_ID })
    const digest = contractDigest(CONTRACT)
    const evidence = JSON.parse(readFileSync(reuseEvidencePath(runDir), 'utf8'))
    const reuseDigest = reuseEvidenceDigest(evidence)
    task = {
      ...task,
      plan_digest: digest,
      plan_reuse_digest: reuseDigest,
      plan_approval: {
        approved: true,
        digest,
        reuse_digest: reuseDigest,
        approved_at: '2026-09-21T00:00:00.000Z',
      },
    }
    const save = async (next) => {
      task = next
    }
    const result = await driveAuthor({
      runDir,
      runId: RUN_ID,
      task,
      save,
      env: {
        VITEST: 'true',
        WEB_DOSSIER_ROOT: fixture.originRoot,
        QA_WDIO_WORKTREE: fixture.worktreePath,
      },
      policyFn: async () => ({ ok: true, errors: [] }),
    })
    expect(result.task.stages.author.status).toBe('completed')
    expect(gatesOf(runDir, 'author_completion')).toEqual([
      expect.objectContaining({ verdict: 'pass', gate: 'author_completion' }),
    ])
  })
})

describe('local_green via driveLocalRun', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-gate-local-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(join(worktreePath, 'tests/wdio'), { recursive: true })
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('records pass when the local run is green', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const { task } = await authorClosed({
      runDir,
      feature: FEATURE,
      contract: sqlView.contract,
      envUrl: sqlView.baseUrl,
      env: 'pq2sm',
      automationUser: sqlView.username,
      roleEnv: { primary: 'WDIO_PRIMARY' },
    })
    const result = await driveLocalRun({
      runDir,
      runId: RUN_ID,
      task,
      save: (next) => saveState(runDir, {
        task: next,
        run: { run_id: FEATURE, feature: FEATURE, finalized_at: null },
      }),
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_WORKTREE: worktreePath,
        QA_WDIO_RUNNER: stubs.wdio,
        QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
      },
      verifyPolicyFn: async () => ({ ok: true, errors: [] }),
      changedPathsFn: () => [],
    })
    expect(result.fail).toBeUndefined()
    expect(result.task.stages.local_run.status).toBe('completed')
    expect(gatesOf(runDir, 'local_green')).toEqual([
      expect.objectContaining({ verdict: 'pass', gate: 'local_green' }),
    ])
  })
})
