import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
} from '../../lib/author/paths.mjs'
import { confirmAuthor, requiredWdioFilesPresent } from '../../lib/author/confirmAuthor.mjs'
import { ensureWorktree } from '../../lib/author/ensureWorktree.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const PLAN_EVIDENCE = join(
  HERE,
  '../../../../../docs/evidence/qa-wdio-author/s3/automation_plan.md',
)

const envFor = (fixture) => ({
  WEB_DOSSIER_ROOT: fixture.originRoot,
  QA_WDIO_WORKTREE: fixture.worktreePath,
  VITEST: 'true',
})

describe('confirmAuthor / requiredWdioFilesPresent', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-author-'))
    copyFileSync(PLAN_EVIDENCE, join(runDir, 'automation_plan.md'))
    copyFileSync(BIND_FIXTURE, join(runDir, 'bind_map.json'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes script files and reports required WDIO files missing', async () => {
    const result = await confirmAuthor({
      runDir,
      task: { ineligible_user: 'hidden' },
      env: envFor(fixture),
    })
    expect(result.requiredPresent).toBe(false)
    expect(result.worktreePath).toBeTruthy()
    expect(await requiredWdioFilesPresent(result.worktreePath)).toBe(false)
  })

  it('materialize copies fixture specs/PO/api so the close gate passes', async () => {
    const result = await confirmAuthor({
      runDir,
      task: { ineligible_user: 'hidden' },
      env: { ...envFor(fixture), TEST_SPAWN_OUTPUT_MODE: 'materialize' },
    })
    expect(result.requiredPresent).toBe(true)
    expect(existsSync(join(result.worktreePath, WDIO_SPEC_ELIGIBLE))).toBe(true)
    expect(existsSync(join(result.worktreePath, WDIO_SPEC_PRIVILEGE))).toBe(true)
    expect(existsSync(join(result.worktreePath, WDIO_API_OBJECT_DESCRIPTION))).toBe(true)
    expect(readFileSync(join(result.worktreePath, WDIO_INFO_WINDOW), 'utf8'))
      .toContain('library-item-info-edit-description')
    expect(readFileSync(join(result.worktreePath, WDIO_LIST_VIEW), 'utf8'))
      .toContain('library-item-info-edit-description')
    expect(existsSync(join(result.worktreePath, 'constants/library.js'))).toBe(false)
    expect(existsSync(join(result.worktreePath, 'featureMapping.json'))).toBe(false)
  })

  it('does not materialize fixtures without VITEST', async () => {
    const result = await confirmAuthor({
      runDir,
      task: { ineligible_user: 'hidden' },
      env: {
        WEB_DOSSIER_ROOT: fixture.originRoot,
        QA_WDIO_WORKTREE: fixture.worktreePath,
        VITEST: '',
        TEST_SPAWN_OUTPUT_MODE: 'materialize',
      },
    })
    expect(result.requiredPresent).toBe(false)
    expect(existsSync(join(result.worktreePath, WDIO_SPEC_ELIGIBLE))).toBe(false)
    expect(existsSync(join(result.worktreePath, WDIO_SPEC_PRIVILEGE))).toBe(false)
    expect(existsSync(join(result.worktreePath, WDIO_API_OBJECT_DESCRIPTION))).toBe(false)
  })

  it('does not invent spec bodies without materialize', async () => {
    const { worktreePath } = ensureWorktree({ env: envFor(fixture) })
    await confirmAuthor({
      runDir,
      task: { ineligible_user: 'hidden' },
      env: envFor(fixture),
    })
    expect(existsSync(join(worktreePath, WDIO_SPEC_ELIGIBLE))).toBe(false)
    expect(existsSync(join(worktreePath, WDIO_SPEC_PRIVILEGE))).toBe(false)
  })
})
