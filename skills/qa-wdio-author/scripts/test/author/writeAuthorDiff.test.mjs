import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WDIO_CONFIG_XML,
  WDIO_OBJECTS_JS,
  WDIO_USERS_JS,
} from '../../lib/author/paths.mjs'
import { ensureWorktree } from '../../lib/author/ensureWorktree.mjs'
import { writeScriptFiles } from '../../lib/author/writeScriptFiles.mjs'
import { materializeAuthorFixtures } from '../../lib/author/materializeFixtures.mjs'
import { AUTHOR_DIFF_FILENAME, writeAuthorDiff } from '../../lib/author/writeAuthorDiff.mjs'
import { createGitOrigin } from './fixtures/gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIFF_SRC = readFileSync(join(HERE, '../../lib/author/writeAuthorDiff.mjs'), 'utf8')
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

describe('writeAuthorDiff', () => {
  let fixture
  let runDir

  beforeEach(() => {
    fixture = createGitOrigin()
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-author-diff-'))
    copyFileSync(PLAN_EVIDENCE, join(runDir, 'automation_plan.md'))
    copyFileSync(BIND_FIXTURE, join(runDir, 'bind_map.json'))
  })

  afterEach(() => {
    rmSync(fixture.sandbox, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('names XML/objects.js/users.js/specs/PO/api and omits password and bind_map.json', async () => {
    const { worktreePath } = ensureWorktree({ env: envFor(fixture) })
    await writeScriptFiles({
      worktreePath,
      runDir,
      ineligibleUser: 'hidden',
    })
    await materializeAuthorFixtures(worktreePath)
    const result = await writeAuthorDiff({ worktreePath, runDir })

    expect(result.path).toBe(join(runDir, AUTHOR_DIFF_FILENAME))
    const diff = readFileSync(result.path, 'utf8')
    expect(diff).toContain(WDIO_CONFIG_XML)
    expect(diff).toContain(WDIO_OBJECTS_JS)
    expect(diff).toContain(WDIO_USERS_JS)
    expect(diff).toContain('ItemInfo_Description.spec.js')
    expect(diff).toContain('objectDescription.js')
    expect(diff).toContain('InfoWindow.js')
    expect(diff).toContain('ListView.js')
    expect(diff).not.toMatch(/password/i)
    expect(diff).not.toContain('bind_map.json')
  })

  it('bounds git diff --name-only and ls-files at 8000ms', () => {
    expect(DIFF_SRC).toMatch(/WORKTREE_ADD_TIMEOUT_MS = 8000/)
    expect(DIFF_SRC).toMatch(/'diff', '--name-only'/)
    expect(DIFF_SRC).toMatch(/'ls-files'/)
  })
})
