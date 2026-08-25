import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { WDIO_CONFIG_XML, WDIO_OBJECTS_JS, WDIO_TRACER_PATHS } from '../../lib/author/paths.mjs'
import { confirmPr } from '../../lib/pr/confirmPr.mjs'
import { PR_BASE, PR_TITLE } from '../../lib/pr/prConstants.mjs'
import { PrError } from '../../lib/pr/prError.mjs'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { readSpy, STUB_PR_URL, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

function touch(worktreePath, relative) {
  const path = join(worktreePath, relative)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${relative}\n`)
}

describe('confirmPr', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-pr-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(runDir, { recursive: true })
    mkdirSync(worktreePath, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const envFor = (stubs, extra = {}) => ({
    ...process.env,
    VITEST: 'true',
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
    QA_WDIO_GH_LIST: 'empty',
    ...extra,
  })

  it('throws PrError under VITEST when git/gh binaries are blank', async () => {
    await expect(confirmPr({
      worktreePath, runDir, env: { ...process.env, VITEST: 'true', QA_WDIO_GIT: '', QA_WDIO_GH: '' },
    })).rejects.toBeInstanceOf(PrError)
  })

  it('git-adds only tracer paths that exist', async () => {
    touch(worktreePath, WDIO_CONFIG_XML)
    touch(worktreePath, WDIO_OBJECTS_JS)
    const stubs = writeStage5Stubs(root)
    await confirmPr({ worktreePath, runDir, env: envFor(stubs) })
    const add = readSpy(stubs.gitSpy).find((entry) => entry.argv[0] === 'add')
    expect(add.argv.slice(2)).toEqual([WDIO_CONFIG_XML, WDIO_OBJECTS_JS])
    expect(add.argv.join(' ')).not.toContain('constants/library.js')
    expect(add.argv.join(' ')).not.toContain('featureMapping.json')
    expect(add.argv.join(' ')).not.toContain('bind_map.json')
    expect(WDIO_TRACER_PATHS).toContain(WDIO_CONFIG_XML)
  })

  it('A5: gh pr create uses exact title, base m2021, WDIO branch, no assignee', async () => {
    const stubs = writeStage5Stubs(root)
    const result = await confirmPr({ worktreePath, runDir, env: envFor(stubs) })
    expect(result.url).toBe(STUB_PR_URL)
    const create = readSpy(stubs.ghSpy).find((entry) => entry.argv.includes('create'))
    const argv = create.argv
    expect(argv).toContain('--base')
    expect(argv[argv.indexOf('--base') + 1]).toBe(PR_BASE)
    expect(argv).toContain('--head')
    expect(argv[argv.indexOf('--head') + 1]).toBe(WDIO_BRANCH)
    expect(argv).toContain('--title')
    expect(argv[argv.indexOf('--title') + 1]).toBe(PR_TITLE)
    expect(argv).not.toContain('--assignee')
    expect(argv.join(' ')).not.toContain('bohu_mstr')
    expect(argv.join(' ')).not.toMatch(/auto-merge/i)
    const receipt = JSON.parse(readFileSync(join(runDir, 'pr.json'), 'utf8'))
    expect(receipt).toMatchObject({
      url: STUB_PR_URL,
      title: PR_TITLE,
      base: PR_BASE,
      branch: WDIO_BRANCH,
      head: WDIO_BRANCH,
      assignee: null,
    })
  })

  it('commits with the exact title when git status is dirty', async () => {
    const stubs = writeStage5Stubs(root)
    await confirmPr({ worktreePath, runDir, env: envFor(stubs) })
    const commit = readSpy(stubs.gitSpy).find((entry) => entry.argv[0] === 'commit')
    expect(commit.argv).toContain('-m')
    expect(commit.argv[commit.argv.indexOf('-m') + 1]).toBe(PR_TITLE)
  })

  it('skips commit when git status is clean', async () => {
    const stubs = writeStage5Stubs(root)
    await confirmPr({
      worktreePath, runDir, env: envFor(stubs, { QA_WDIO_GIT_STATUS: 'clean' }),
    })
    const gitArgv = readSpy(stubs.gitSpy)
    expect(gitArgv.some((entry) => entry.argv[0] === 'commit')).toBe(false)
    expect(gitArgv.some((entry) => entry.argv[0] === 'push')).toBe(true)
  })

  it('reuses an existing PR url from gh pr list and does not create a second', async () => {
    const stubs = writeStage5Stubs(root)
    await confirmPr({
      worktreePath, runDir, env: envFor(stubs, { QA_WDIO_GH_LIST: '' }),
    })
    const gh = readSpy(stubs.ghSpy)
    expect(gh.some((entry) => entry.argv.includes('list'))).toBe(true)
    expect(gh.some((entry) => entry.argv.includes('create'))).toBe(false)
  })
})
