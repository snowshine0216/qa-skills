import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { contractPath, sourceInventoryPath } from '../../lib/contract/paths.mjs'
import { approvedPathAllowlist } from '../../lib/author/approvedPaths.mjs'
import {
  authorCoverageReceiptPath,
  authorPromptPath,
  authorReceiptPath,
  authorValidationPath,
} from '../../lib/author/artifactPaths.mjs'
import { applyAuthorHelpers } from '../../lib/author/applyAuthorHelpers.mjs'
import { fillImplementerTask } from '../../lib/author/fillImplementerTask.mjs'
import { bindMapDest } from '../../lib/bind/confirmBind.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'
import { writeAuthorManifest } from '../../lib/author/writeAuthorManifest.mjs'
import { writeAuthorDiff } from '../../lib/author/writeAuthorDiff.mjs'
import { ensureWorktree } from '../../lib/author/ensureWorktree.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'
import { seedSqlView } from './fixtures/seedSqlView.mjs'
import {
  LIVE_WEB_DOSSIER,
  envFor,
  isTempCheckout,
  listWdioFiles,
  makeAuthorRun,
} from './fixtures/authorHarness.mjs'

const CONTRACT = loadContractFixture('tc-shape')
const SPEC = CONTRACT.spec_paths[0]
const CONFIG = CONTRACT.config_path
const CASE_ID = CONTRACT.selected_cases[0].id
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-author-a1'
const FORBIDDEN_TASK = Object.freeze([
  'BCED-5250',
  'ItemInfo_Description',
  'item-description',
  'itemInfoDescription',
  'homeDashboard',
  LIVE_WEB_DOSSIER,
])

function openSqlView(fixture) {
  return ensureWorktree({
    originRoot: fixture.originRoot,
    worktreePath: fixture.worktreePath,
    branch: CONTRACT.head,
    base: CONTRACT.base,
    env: envFor(fixture),
  })
}

describe('applyAuthorHelpers on SQL View refactor', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a1-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('leaves existing spec/config and writes no objects.js or users.js', async () => {
    const { worktreePath } = openSqlView(fixture)
    const specBefore = readFileSync(join(worktreePath, SPEC), 'utf8')
    const configBefore = readFileSync(join(worktreePath, CONFIG), 'utf8')
    const contract = cloneJson(CONTRACT)
    const before = JSON.stringify(contract)
    await applyAuthorHelpers({ worktreePath, runDir, contract })
    expect(JSON.stringify(contract)).toBe(before)
    expect(readFileSync(join(worktreePath, SPEC), 'utf8')).toBe(specBefore)
    expect(readFileSync(join(worktreePath, CONFIG), 'utf8')).toBe(configBefore)
    expect(specBefore).toContain(CASE_ID)
    expect(configBefore).toContain(CASE_ID)
    expect(configBefore).toContain('<TestConfig>')
    const wdioFiles = listWdioFiles(worktreePath)
    expect(wdioFiles.sort()).toEqual([CONFIG, SPEC].sort())
    expect(wdioFiles.some((path) => path.endsWith('objects.js'))).toBe(false)
    expect(wdioFiles.some((path) => path.endsWith('users.js'))).toBe(false)
    expect(wdioFiles.join('\n')).not.toMatch(/ItemInfo|item-description|itemInfo/)
    expect(isTempCheckout(fixture.originRoot)).toBe(true)
    expect(isTempCheckout(worktreePath)).toBe(true)
    const diff = await writeAuthorDiff({ worktreePath, runDir, base: CONTRACT.base })
    const changed = diff.text.split('\n').map((line) => line.trim()).filter(Boolean)
    const allow = new Set(approvedPathAllowlist(CONTRACT))
    expect(changed.every((path) => allow.has(path))).toBe(true)
  })

  it('does not replace extra suites when the selected TC is missing', async () => {
    const extraConfig = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<TestConfig>',
      '  <TestSuite id="keep" name="OtherSuite.spec.js">',
      '    <TC>TC99999_1</TC>',
      '  </TestSuite>',
      '  <extra-suite>preserve-me</extra-suite>',
      '</TestConfig>',
      '',
    ].join('\n')
    const { worktreePath } = openSqlView(fixture)
    writeFileSync(join(worktreePath, CONFIG), extraConfig)
    await applyAuthorHelpers({
      worktreePath,
      runDir,
      contract: cloneJson(CONTRACT),
    })
    expect(readFileSync(join(worktreePath, CONFIG), 'utf8')).toBe(extraConfig)
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    const result = await makeAuthorRun({
      fixture, runDir, feature: FEATURE, runId: RUN_ID,
    }).drive()
    expect(result.spawn).toBeUndefined()
    expect(result.fail).toBeDefined()
    expect(result.fail.stderr).toContain(CASE_ID)
    expect(result.task.stages.author.status).not.toBe('completed')
    expect(readFileSync(join(worktreePath, CONFIG), 'utf8')).toBe(extraConfig)
    const validation = await readJson(authorValidationPath(runDir))
    expect(validation.ok).toBe(false)
    expect(validation.errors.some((error) => (
      error.includes(CASE_ID) && /config/i.test(error)
    ))).toBe(true)
  })
})

describe('fillImplementerTask for BCIN-9122 SQL View', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a1-task-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('names the SQL View suite, TDD, and permitted paths without tracer literals', async () => {
    const { worktreePath } = openSqlView(fixture)
    const input = {
      worktreePath,
      feature: FEATURE,
      contract: cloneJson(CONTRACT),
      qaPlanPath: join(runDir, 'qa_plan_final.md'),
      inventoryPath: sourceInventoryPath(runDir),
      reuseEvidencePath: join(runDir, 'context', 'page_object_reuse.json'),
      contractPath: contractPath(runDir),
      receiptPath: authorReceiptPath(runDir),
      coverageReceiptPath: authorCoverageReceiptPath(runDir),
      bindMapPath: bindMapDest(runDir),
    }
    const before = JSON.stringify(input)
    const filled = fillImplementerTask(input)
    expect(JSON.stringify(input)).toBe(before)
    expect(filled).toContain(FEATURE)
    expect(filled).toContain(CASE_ID)
    expect(filled).toContain(SPEC)
    expect(filled).toContain(CONFIG)
    expect(filled).toContain('tqmsuser')
    expect(filled).toContain('refactor')
    expect(filled).toMatch(/TDD/i)
    expect(filled).toMatch(/permitted path/i)
    expect(filled).toContain(worktreePath)
    expect(filled).not.toMatch(/\{\{[A-Z_]+\}\}/)
    for (const needle of FORBIDDEN_TASK) expect(filled, needle).not.toContain(needle)
    const written = await writeAuthorManifest({
      worktreePath,
      runDir,
      feature: FEATURE,
      contract: input.contract,
      qaPlanPath: input.qaPlanPath,
    })
    expect(readFileSync(authorPromptPath(runDir), 'utf8')).toBe(filled)
    expect(dispatchOf(written.manifest.requests[0]).args.task).toBe(filled)
    expect(dispatchOf(buildAuthorManifest({
      worktreePath, runDir, feature: FEATURE, contract: input.contract,
      qaPlanPath: input.qaPlanPath,
    }).requests[0]).args.output_file).toBe(authorReceiptPath(runDir))
  })
})

describe('driveAuthor close after SQL View implementer edit', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    seedSqlView(fixture.originRoot)
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a1-close-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('closes when only the existing spec is edited and a receipt is written', async () => {
    const { worktreePath } = openSqlView(fixture)
    writeFileSync(
      join(worktreePath, SPEC),
      `${readFileSync(join(worktreePath, SPEC), 'utf8')}\n// keep ${CASE_ID}\n`,
    )
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    const result = await makeAuthorRun({ fixture, runDir, feature: FEATURE, runId: RUN_ID }).drive()
    expect(result.spawn).toBeUndefined()
    expect(result.task.stages.author.status).toBe('completed')
    const validation = await readJson(authorValidationPath(runDir))
    const allow = approvedPathAllowlist(CONTRACT)
    expect(validation).toMatchObject({ ok: true, errors: [] })
    expect(validation.allowlist).toEqual(allow)
    expect(validation.changed_paths.every((path) => allow.includes(path))).toBe(true)
    expect(validation.changed_paths.every((path) => path === SPEC || path === CONFIG)).toBe(true)
    expect(listWdioFiles(worktreePath).sort()).toEqual([CONFIG, SPEC].sort())
    expect(isTempCheckout(worktreePath)).toBe(true)
  })
})
