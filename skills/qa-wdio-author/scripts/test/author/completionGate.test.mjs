import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { evaluateAuthorCompletion } from '../../lib/author/evaluateAuthorCompletion.mjs'
import { approvedPathAllowlist } from '../../lib/author/approvedPaths.mjs'
import {
  completeSixCaseReceipt,
  CONFIG as SIX_CONFIG,
  GRID as SIX_GRID,
  SIX_CASE_CONTRACT,
  sixCaseFileTexts,
  SPEC as SIX_SPEC,
} from './fixtures/sixCaseCoverage.mjs'
import {
  authorDiffPath,
  authorManifestPath,
  authorReceiptPath,
  authorValidationPath,
} from '../../lib/author/artifactPaths.mjs'
import { confirmAuthor } from '../../lib/author/confirmAuthor.mjs'
import { driveAuthor } from '../../lib/author/driveAuthor.mjs'
import { ensureWorktree, WorktreeError } from '../../lib/author/ensureWorktree.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { contractDigest } from '../../lib/contract/paths.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import {
  reuseEvidenceDigest,
  reuseEvidencePath,
} from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { reusePreeditPath } from '../../../../../lib/wdio/reuse/reuseAuthorization.mjs'
import { createGitOrigin, git, snapshotOrigin } from './fixtures/gitOrigin.mjs'

const CONTRACT = loadContractFixture('tc-shape')
const SPEC = CONTRACT.spec_paths[0]
const CONFIG = CONTRACT.config_path
const CASE_ID = CONTRACT.selected_cases[0].id

function validInput(overrides = {}) {
  const contract = cloneJson(CONTRACT)
  return {
    receipt: { ok: true },
    existingPaths: [contract.config_path, ...contract.spec_paths],
    fileTexts: {
      [contract.config_path]: `${CASE_ID} ${basename(SPEC)}`,
      [SPEC]: `describe ${CASE_ID}`,
    },
    changedPaths: [],
    branch: contract.head,
    contract,
    checksOk: true,
    ...overrides,
  }
}

describe('evaluateAuthorCompletion', () => {
  it('fails when the receipt is missing', () => {
    const result = evaluateAuthorCompletion(validInput({ receipt: null }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /receipt/i.test(error))).toBe(true)
  })

  it('fails when the config path is missing from the worktree', () => {
    const result = evaluateAuthorCompletion(validInput({
      existingPaths: [SPEC],
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /config/i.test(error))).toBe(true)
  })

  it('fails when a spec path is missing from the worktree', () => {
    const result = evaluateAuthorCompletion(validInput({
      existingPaths: [CONFIG],
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /spec/i.test(error))).toBe(true)
  })

  it('fails when the selected TC is absent from the spec text', () => {
    const result = evaluateAuthorCompletion(validInput({
      fileTexts: {
        [CONFIG]: `${CASE_ID} ${basename(SPEC)}`,
        [SPEC]: 'describe without the selected case',
      },
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => error.includes(CASE_ID) && /spec/i.test(error))).toBe(true)
  })

  it('fails when the selected TC is absent from the config text', () => {
    const result = evaluateAuthorCompletion(validInput({
      fileTexts: {
        [CONFIG]: `<spec>${basename(SPEC)}</spec>`,
        [SPEC]: `describe ${CASE_ID}`,
      },
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => error.includes(CASE_ID) && /config/i.test(error))).toBe(true)
  })

  it('fails when two spec_paths share a basename', () => {
    const contract = cloneJson(CONTRACT)
    contract.spec_paths = [
      SPEC,
      'tests/wdio/specs/regression/other/ReportEditor_sqlView_1.spec.js',
    ]
    const result = evaluateAuthorCompletion(validInput({
      contract,
      existingPaths: [CONFIG, ...contract.spec_paths],
      fileTexts: {
        [CONFIG]: `${CASE_ID} ReportEditor_sqlView_1.spec.js`,
        [SPEC]: `describe ${CASE_ID}`,
        [contract.spec_paths[1]]: `describe ${CASE_ID}`,
      },
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /basename/i.test(error))).toBe(true)
  })

  it('fails when a changed path is outside the allowlist', () => {
    const extra = 'tests/wdio/unrelated.spec.js'
    const result = evaluateAuthorCompletion(validInput({
      changedPaths: [CONFIG, extra],
    }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => error.includes(extra))).toBe(true)
    expect(approvedPathAllowlist(CONTRACT)).toEqual([CONFIG, SPEC])
  })

  it('fails when checksOk is false', () => {
    const asBoolean = evaluateAuthorCompletion(validInput({ checksOk: false }))
    expect(asBoolean.ok).toBe(false)
    expect(asBoolean.errors.some((error) => /check/i.test(error))).toBe(true)

    const asObject = evaluateAuthorCompletion(validInput({
      checksOk: { ok: false, errors: ['wdio lint failed'] },
    }))
    expect(asObject.ok).toBe(false)
    expect(asObject.errors).toContain('wdio lint failed')
  })

  it('fails when the worktree branch is not contract.head', () => {
    const result = evaluateAuthorCompletion(validInput({ branch: 'other-head' }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /branch/i.test(error))).toBe(true)
    expect(result.errors.some((error) => error.includes(CONTRACT.head))).toBe(true)
  })

  it('accepts a valid refactor with empty declared_changes', () => {
    const result = evaluateAuthorCompletion(validInput({
      changedPaths: [CONFIG],
    }))
    expect(result).toEqual({ ok: true, errors: [] })
    expect(approvedPathAllowlist(CONTRACT)).toEqual([CONFIG, SPEC])
  })

  it('still passes v1 with only the spawn receipt', () => {
    const result = evaluateAuthorCompletion(validInput({
      coverageReceipt: null,
    }))
    expect(result).toEqual({ ok: true, errors: [] })
  })
})

function validV2Input(overrides = {}) {
  const contract = cloneJson(SIX_CASE_CONTRACT)
  const coverageReceipt = overrides.coverageReceipt ?? completeSixCaseReceipt(contract)
  const fileTexts = overrides.fileTexts ?? sixCaseFileTexts(contract, coverageReceipt)
  return {
    receipt: { ok: true },
    existingPaths: [
      contract.config_path,
      ...contract.spec_paths,
      ...(Array.isArray(contract.declared_changes) ? contract.declared_changes : [])
        .map((item) => item.path),
    ],
    fileTexts,
    changedPaths: [],
    branch: contract.head,
    contract,
    checksOk: true,
    coverageReceipt,
    ...overrides,
  }
}

describe('evaluateAuthorCompletion v2 coverage receipt', () => {
  it('accepts a complete coverage receipt in addition to case-id checks', () => {
    const result = evaluateAuthorCompletion(validV2Input())
    expect(result).toEqual({ ok: true, errors: [] })
  })

  it('fails when the v2 coverage receipt is missing', () => {
    const result = evaluateAuthorCompletion(validV2Input({ coverageReceipt: null }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /coverage receipt/i.test(error))).toBe(true)
  })

  it('fails duplicate coverage rows', () => {
    const coverageReceipt = completeSixCaseReceipt()
    coverageReceipt.cases[0].steps.push(cloneJson(coverageReceipt.cases[0].steps[0]))
    const result = evaluateAuthorCompletion(validV2Input({ coverageReceipt }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /duplicate/i.test(error))).toBe(true)
  })

  it('fails an out-of-allowlist coverage path', () => {
    const coverageReceipt = completeSixCaseReceipt()
    coverageReceipt.cases[1].steps[0].expected = {
      path: 'tests/wdio/unrelated.spec.js',
      anchor: coverageReceipt.cases[1].steps[0].expected.anchor,
    }
    const result = evaluateAuthorCompletion(validV2Input({ coverageReceipt }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /allowlist/i.test(error))).toBe(true)
  })

  it('fails when a coverage anchor is not in the post-author file text', () => {
    const coverageReceipt = completeSixCaseReceipt()
    const fileTexts = sixCaseFileTexts()
    fileTexts[SIX_GRID] = 'getFooterText without the expected anchors'
    const result = evaluateAuthorCompletion(validV2Input({ coverageReceipt, fileTexts }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /anchor/i.test(error))).toBe(true)
  })

  it('keeps selected case-id and config checks additive', () => {
    const fileTexts = sixCaseFileTexts()
    fileTexts[SIX_CONFIG] = basename(SIX_SPEC)
    const result = evaluateAuthorCompletion(validV2Input({ fileTexts }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /config/i.test(error))).toBe(true)
  })
})

const HERE = dirname(fileURLToPath(import.meta.url))
const SQL_VIEW = join(HERE, '../analyze/fixtures/sql-view-checkout')
const CONFIRM_SRC = readFileSync(join(HERE, '../../lib/author/confirmAuthor.mjs'), 'utf8')
const DIFF_SRC = readFileSync(join(HERE, '../../lib/author/writeAuthorDiff.mjs'), 'utf8')
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-author'

function seedSqlView(originRoot) {
  cpSync(join(SQL_VIEW, 'tests'), join(originRoot, 'tests'), { recursive: true })
  git(originRoot, 'add', '-A')
  git(originRoot, 'commit', '-qm', 'sql-view stub')
  const head = git(originRoot, 'rev-parse', 'HEAD')
  git(originRoot, 'update-ref', 'refs/remotes/origin/m2021', head)
  return head
}

function envFor(fixture) {
  return Object.freeze({
    VITEST: 'true',
    WEB_DOSSIER_ROOT: fixture.originRoot,
    QA_WDIO_WORKTREE: fixture.worktreePath,
  })
}

const passingPolicy = async () => ({
  ok: true,
  errors: [],
  architecture: { ok: true, issues: [], files: [], sourceMode: 'worktree' },
  hook: { ok: true, errors: [] },
  reuse: { ok: true, errors: [] },
})

function makeRun(fixture, { policyFn = passingPolicy } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-gate-'))
  let task = defaultTask(FEATURE, {}, { runId: RUN_ID })
  const save = async (next) => {
    task = next
  }
  const env = envFor(fixture)
  return {
    runDir,
    env,
    get task() { return task },
    save,
    drive: (current = task) => driveAuthor({
      runDir,
      runId: RUN_ID,
      parsed: { feature: FEATURE },
      task: current,
      save,
      env,
      policyFn,
    }),
  }
}

async function primedRun(fixture, options) {
  const run = makeRun(fixture, options)
  const contract = cloneJson(CONTRACT)
  const evidence = {
    version: 'wdio-page-object-reuse/v1',
    sourceRevision: git(fixture.originRoot, 'rev-parse', 'HEAD'),
    newPageObjectFiles: [],
    operations: [],
  }
  await writeJsonAtomic(contractPath(run.runDir), contract)
  await writeJsonAtomic(join(run.runDir, 'context', 'source_inventory.json'), {
    checkout_root: fixture.originRoot,
    wdio_paths: [],
  })
  await writeJsonAtomic(reuseEvidencePath(run.runDir), evidence)
  const digest = contractDigest(contract)
  const reuseDigest = reuseEvidenceDigest(evidence)
  await run.save({
    ...run.task,
    plan_digest: digest,
    plan_reuse_digest: reuseDigest,
    plan_approval: {
      approved: true,
      digest,
      reuse_digest: reuseDigest,
      approved_at: '2026-09-21T00:00:00.000Z',
    },
  })
  return run
}

describe('driveAuthor / confirmAuthor', () => {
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

  it('returns the task when author is already completed', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    const completed = {
      ...run.task,
      stages: {
        ...run.task.stages,
        author: { ...run.task.stages.author, status: 'completed' },
      },
    }
    const result = await run.drive(completed)
    expect(result).toEqual({ task: completed })
    expect(result.spawn).toBeUndefined()
  })

  it('closes author when receipt, files, TCs, allowlist, and branch match', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.task.stages.author.status).toBe('completed')
    expect(await readJson(authorValidationPath(run.runDir))).toMatchObject({
      ok: true,
      errors: [],
    })
    expect(existsSync(authorDiffPath(run.runDir))).toBe(true)
    expect(readFileSync(authorDiffPath(run.runDir), 'utf8')).not.toMatch(/password/i)
    expect(git(fixture.worktreePath, 'branch', '--show-current')).toBe(CONTRACT.head)
    expect(snapshotOrigin(fixture.originRoot).branch).toBe('m2021')
  })

  it('spawns when the receipt is missing and does not close author', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    const result = await run.drive()
    expect(result.spawn.manifestPath).toBe(authorManifestPath(run.runDir))
    expect(existsSync(result.spawn.manifestPath)).toBe(true)
    expect(result.task.stages.author.status).toBe('in_progress')
    const manifest = await readJson(result.spawn.manifestPath)
    expect(dispatchOf(manifest.requests[0]).args.output_file).toBe(
      authorReceiptPath(run.runDir),
    )
    expect(dispatchOf(manifest.requests[0]).args.output_file).toContain('/work/')
    expect(existsSync(reusePreeditPath(run.runDir))).toBe(true)
  })

  it('rejects forbidden spec selectors even when checksOk is true', async () => {
    const run = await primedRun(fixture, {
      policyFn: async () => ({
        ok: false,
        errors: [`wdio-no-raw-selector ${SPEC}:1:1 raw selector call`],
        architecture: {
          ok: false,
          issues: [{
            ruleId: 'wdio-no-raw-selector',
            path: SPEC,
            line: 1,
            column: 1,
            message: 'raw selector call',
          }],
          files: [],
          sourceMode: 'worktree',
        },
        hook: { ok: true, errors: [] },
        reuse: { ok: true, errors: [] },
      }),
    })
    runDir = run.runDir
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail.stderr).toContain('wdio-no-raw-selector')
    expect(result.task.stages.author.status).not.toBe('completed')
  })

  it('allows first dispatch to repair an approved existing architecture violation', async () => {
    const repairPolicy = async () => ({
      ok: false,
      errors: [`${SPEC}:1:1 wdio-no-raw-selector raw selector call`],
      preEditOk: true,
      preEditErrors: [],
      architecture: {
        ok: false,
        issues: [{
          ruleId: 'wdio-no-raw-selector', path: SPEC,
          line: 1, column: 1, message: 'raw selector call',
        }],
        files: [],
        sourceMode: 'worktree',
      },
      hook: { ok: true, errors: [] },
      reuse: { ok: true, errors: [] },
    })
    const run = await primedRun(fixture, { policyFn: repairPolicy })
    runDir = run.runDir
    const result = await run.drive()
    expect(result.spawn).toBeDefined()
    expect(result.task.stages.author.status).toBe('in_progress')

    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const completion = await run.drive(result.task)
    expect(completion.spawn).toBeUndefined()
    expect(completion.fail.stderr).toContain('wdio-no-raw-selector')
  })

  it('blocks first author dispatch when hook setup fails', async () => {
    const run = await primedRun(fixture, {
      policyFn: async () => ({
        ok: false,
        errors: ['repository WDIO pre-commit hook is not installed'],
        architecture: null,
        hook: { ok: false, errors: ['repository WDIO pre-commit hook is not installed'] },
        reuse: { ok: true, errors: [] },
      }),
    })
    runDir = run.runDir
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail.stderr).toMatch(/pre-commit hook is not installed/)
  })

  it('verifies reuse before any author helper write', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    rmSync(reuseEvidencePath(run.runDir))
    const original = readFileSync(join(fixture.originRoot, CONFIG), 'utf8')
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail.stderr).toMatch(/page_object_reuse\.json.*required/)
    expect(readFileSync(join(fixture.worktreePath, CONFIG), 'utf8')).toBe(original)
    expect(existsSync(reusePreeditPath(run.runDir))).toBe(false)
  })

  it('resume rejects missing pre-edit receipt rather than inventing success', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: CONTRACT.head,
      base: CONTRACT.base,
      env: envFor(fixture),
    })
    writeFileSync(join(fixture.worktreePath, SPEC), `describe ${CASE_ID}\n// pre-existing edit\n`)
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail.stderr).toMatch(/reuse_preedit\.json.*missing.*pre-existing author changes/i)
    expect(existsSync(reusePreeditPath(run.runDir))).toBe(false)
  })

  it('stays open with validation errors when a selected TC is missing after receipt', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    await confirmAuthor({
      runDir: run.runDir,
      env: envFor(fixture),
      task: run.task,
      policyFn: passingPolicy,
    })
    ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: CONTRACT.head,
      base: CONTRACT.base,
      env: envFor(fixture),
    })
    writeFileSync(join(fixture.worktreePath, SPEC), 'describe without the selected case\n')
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail).toBeDefined()
    expect(result.fail.stderr).toContain(CASE_ID)
    expect(result.task.stages.author.status).not.toBe('completed')
    expect(result.task.stages.author.status).not.toBe('failed')
    const validation = await readJson(authorValidationPath(run.runDir))
    expect(validation.ok).toBe(false)
    expect(validation.errors.some((error) => error.includes(CASE_ID))).toBe(true)
    expect(result.fail.stderr).toContain(
      validation.errors.find((error) => error.includes(CASE_ID)),
    )
  })

  it('fails the gate when an undeclared path name matches /password/i', async () => {
    const undeclared = 'tests/wdio/loginWithPassword.spec.js'
    const run = await primedRun(fixture)
    runDir = run.runDir
    ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: CONTRACT.head,
      base: CONTRACT.base,
      env: envFor(fixture),
    })
    writeFileSync(join(fixture.worktreePath, undeclared), 'describe("login")\n')
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail).toBeDefined()
    expect(result.task.stages.author.status).not.toBe('completed')
    const validation = await readJson(authorValidationPath(run.runDir))
    expect(validation.ok).toBe(false)
    expect(validation.errors.some((error) => error.includes(undeclared))).toBe(true)
    expect(result.fail.stderr).toContain(undeclared)
    expect(readFileSync(authorDiffPath(run.runDir), 'utf8')).toContain(undeclared)
  })

  it('does not close when an undeclared WDIO file is in the name-only diff', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    ensureWorktree({
      originRoot: fixture.originRoot,
      worktreePath: fixture.worktreePath,
      branch: CONTRACT.head,
      base: CONTRACT.base,
      env: envFor(fixture),
    })
    writeFileSync(join(fixture.worktreePath, 'tests/wdio/unrelated.spec.js'), 'extra\n')
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.task.stages.author.status).not.toBe('completed')
    const validation = await readJson(authorValidationPath(run.runDir))
    expect(validation.ok).toBe(false)
    expect(validation.errors.some((error) => error.includes('tests/wdio/unrelated.spec.js'))).toBe(true)
  })

  it('fails or stays open when the existing worktree is on another branch', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    git(
      fixture.originRoot,
      'worktree', 'add', '-q', '-b', 'other-head', fixture.worktreePath, 'origin/m2021',
    )
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    try {
      const result = await run.drive()
      expect(result.task.stages.author.status).not.toBe('completed')
    } catch (error) {
      expect(error).toBeInstanceOf(WorktreeError)
    }
    expect(snapshotOrigin(fixture.originRoot).branch).toBe('m2021')
  })

  it('restores confirmAuthor as contract-driven without tracer writers', async () => {
    const run = await primedRun(fixture)
    runDir = run.runDir
    await writeJsonAtomic(authorReceiptPath(run.runDir), { ok: true })
    const confirmed = await confirmAuthor({
      runDir: run.runDir,
      env: envFor(fixture),
      task: run.task,
      policyFn: passingPolicy,
    })
    expect(confirmed.evaluation.ok).toBe(true)
    expect(existsSync(authorDiffPath(run.runDir))).toBe(true)
    expect(existsSync(authorValidationPath(run.runDir))).toBe(true)
    expect(CONFIRM_SRC).not.toMatch(/writeScriptFiles/)
    expect(CONFIRM_SRC).not.toMatch(/library-item-info-edit-description/)
    expect(CONFIRM_SRC).not.toMatch(/ItemInfo_Description/)
    expect(CONFIRM_SRC).not.toMatch(/materializeAuthorFixtures/)
    expect(DIFF_SRC).not.toMatch(/origin\/m2021/)
    expect(DIFF_SRC).toMatch(/origin\/\$\{base\}/)
    expect(DIFF_SRC).toMatch(/WORKTREE_ADD_TIMEOUT_MS = 8000/)
  })
})
