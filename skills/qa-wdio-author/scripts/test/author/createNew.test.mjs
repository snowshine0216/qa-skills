import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { cloneJson } from '../contract/loadFixture.mjs'
import { validateContract } from '../../lib/contract/validate.mjs'
import { contractPath } from '../../lib/contract/paths.mjs'
import { approvedPathAllowlist } from '../../lib/author/approvedPaths.mjs'
import {
  authorReceiptPath,
  authorValidationPath,
} from '../../lib/author/artifactPaths.mjs'
import { applyAuthorHelpers } from '../../lib/author/applyAuthorHelpers.mjs'
import { ensureWorktree } from '../../lib/author/ensureWorktree.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'
import {
  LIVE_WEB_DOSSIER,
  envFor,
  listWdioFiles,
  makeAuthorRun,
} from './fixtures/authorHarness.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CONTRACT = JSON.parse(
  readFileSync(join(HERE, 'fixtures/create-contract.json'), 'utf8'),
)
const SPEC = CONTRACT.spec_paths[0]
const CONFIG = CONTRACT.config_path
const CASE_ID = CONTRACT.selected_cases[0].id
const FEATURE = 'FEAT-SYN'
const RUN_ID = '20260826T000000Z-author-a2'

function openCreate(fixture) {
  return ensureWorktree({
    originRoot: fixture.originRoot,
    worktreePath: fixture.worktreePath,
    branch: CONTRACT.head,
    base: CONTRACT.base,
    env: envFor(fixture),
  })
}

describe('create-contract fixture', () => {
  it('validates for FEAT-SYN with empty bindings', () => {
    const result = validateContract(CONTRACT, { feature: FEATURE })
    expect(result.ok).toBe(true)
    expect(result.value.mode).toBe('create')
    expect(result.value.head).toBe('codex/feat-syn-folder-filter')
    expect(result.value.binding_requirements).toEqual([])
    expect(result.value.user_roles[0].username).toBe('synuser')
  })
})

describe('applyAuthorHelpers on synthetic create', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a2-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('creates only the declared config and not the spec or binding modules', async () => {
    const { worktreePath } = openCreate(fixture)
    const contract = cloneJson(CONTRACT)
    const before = JSON.stringify(contract)
    await applyAuthorHelpers({ worktreePath, runDir, contract })
    expect(JSON.stringify(contract)).toBe(before)
    expect(existsSync(join(worktreePath, CONFIG))).toBe(true)
    expect(existsSync(join(worktreePath, SPEC))).toBe(false)
    const xml = readFileSync(join(worktreePath, CONFIG), 'utf8')
    expect(xml).toContain(CASE_ID)
    expect(xml).toContain('FolderFilter.spec.js')
    expect(listWdioFiles(worktreePath)).toEqual([CONFIG])
    expect(fixture.originRoot).not.toBe(LIVE_WEB_DOSSIER)
    expect(worktreePath.startsWith(`${LIVE_WEB_DOSSIER}/`)).toBe(false)
  })
})

describe('driveAuthor close after synthetic create', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-a2-close-'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('closes with only declared config and spec in the name-only diff', async () => {
    const { worktreePath } = openCreate(fixture)
    mkdirSync(dirname(join(worktreePath, SPEC)), { recursive: true })
    writeFileSync(
      join(worktreePath, SPEC),
      `describe('folder filter', () => {\n  it('${CASE_ID} creates the suite', () => {})\n})\n`,
    )
    await writeJsonAtomic(contractPath(runDir), cloneJson(CONTRACT))
    await writeJsonAtomic(authorReceiptPath(runDir), { ok: true })
    const result = await makeAuthorRun({
      fixture, runDir, feature: FEATURE, runId: RUN_ID,
    }).drive()
    expect(result.spawn).toBeUndefined()
    expect(result.task.stages.author.status).toBe('completed')
    const validation = await readJson(authorValidationPath(runDir))
    const allow = approvedPathAllowlist(CONTRACT)
    expect(validation).toMatchObject({ ok: true, errors: [] })
    expect(validation.allowlist).toEqual(allow)
    expect(validation.changed_paths.every((path) => allow.includes(path))).toBe(true)
    expect(listWdioFiles(worktreePath).sort()).toEqual([CONFIG, SPEC].sort())
    expect(worktreePath.startsWith(`${LIVE_WEB_DOSSIER}/`)).toBe(false)
  })
})
