import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { confirmPr } from '../../lib/pr/confirmPr.mjs'
import { PrError } from '../../lib/pr/prError.mjs'
import { prIdentity, renderPrBody } from '../../lib/pr/prIdentity.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { readSpy, STUB_PR_URL, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const { sqlView } = localRunSuites()
const contract = sqlView.contract
const identity = {
  repository: contract.pr.repository,
  base: contract.pr.base,
  head: contract.head,
  title: contract.pr.title,
}

function flagValue(argv, name) {
  const index = argv.indexOf(name)
  return index === -1 ? undefined : argv[index + 1]
}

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

  const runConfirm = (stubs, extra = {}, overrides = {}) =>
    confirmPr({
      worktreePath,
      runDir,
      contract,
      task: { plan_approval: { approved: true } },
      verifyPolicyFn: async () => ({ ok: true, errors: [] }),
      changedPathsFn: () => [],
      env: envFor(stubs, extra),
      ...overrides,
    })

  it('throws PrError under VITEST when git/gh binaries are blank', async () => {
    await expect(
      confirmPr({
        worktreePath,
        runDir,
        contract,
        env: {
          ...process.env,
          VITEST: 'true',
          QA_WDIO_GIT: '',
          QA_WDIO_GH: '',
        },
      }),
    ).rejects.toBeInstanceOf(PrError)
  })

  it('git-adds only declared/config/spec paths with deletion-aware staging', async () => {
    touch(worktreePath, contract.config_path)
    touch(worktreePath, contract.spec_paths[0])
    touch(worktreePath, 'featureMapping.json')
    touch(worktreePath, 'constants/library.js')
    touch(worktreePath, 'bind_map.json')
    touch(worktreePath, 'tests/wdio/specs/regression/itemInfoDescription/objects.js')
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    await runConfirm(stubs)
    const add = readSpy(stubs.gitSpy).find((entry) => entry.argv[0] === 'add')
    expect(add.argv.slice(1)).toEqual(['-A', '--', contract.config_path, contract.spec_paths[0]])
    const added = add.argv.join(' ')
    expect(added).not.toContain('constants/library.js')
    expect(added).not.toContain('featureMapping.json')
    expect(added).not.toContain('bind_map.json')
    expect(added).not.toContain('itemInfoDescription')
  })

  it('creates with contract identity and records pr.json without assignee', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    const result = await runConfirm(stubs)
    expect(result.url).toBe(STUB_PR_URL)
    const create = readSpy(stubs.ghSpy).find((entry) => entry.argv.includes('create'))
    expect(flagValue(create.argv, '--repo')).toBe(identity.repository)
    expect(flagValue(create.argv, '--base')).toBe(identity.base)
    expect(flagValue(create.argv, '--head')).toBe(identity.head)
    expect(flagValue(create.argv, '--title')).toBe(identity.title)
    expect(flagValue(create.argv, '--body')).toBe(renderPrBody(contract))
    expect(create.argv).not.toContain('--assignee')
    expect(create.argv.join(' ')).not.toContain('bohu_mstr')
    expect(create.argv.join(' ')).not.toMatch(/auto-merge/i)
    const receipt = JSON.parse(readFileSync(join(runDir, 'pr.json'), 'utf8'))
    expect(receipt).toMatchObject({
      url: STUB_PR_URL,
      title: identity.title,
      base: identity.base,
      head: identity.head,
      repository: identity.repository,
      branch: identity.head,
      assignee: null,
    })
  })

  it('commits with the contract title when git status is dirty', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    await runConfirm(stubs)
    const commit = readSpy(stubs.gitSpy).find((entry) => entry.argv[0] === 'commit')
    expect(commit.argv).toContain('-m')
    expect(commit.argv[commit.argv.indexOf('-m') + 1]).toBe(identity.title)
  })

  it('skips commit when git status is clean but still pushes head', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    await runConfirm(stubs, { QA_WDIO_GIT_STATUS: 'clean' })
    const gitArgv = readSpy(stubs.gitSpy)
    expect(gitArgv.some((entry) => entry.argv[0] === 'commit')).toBe(false)
    const push = gitArgv.find((entry) => entry.argv[0] === 'push')
    expect(push.argv).toEqual(['push', '-u', 'origin', identity.head])
  })

  it('reuses an existing PR url from gh pr list and does not create a second', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    await runConfirm(stubs, { QA_WDIO_GH_LIST: '' })
    const gh = readSpy(stubs.ghSpy)
    const list = gh.find((entry) => entry.argv.includes('list'))
    const edit = gh.find((entry) => entry.argv.includes('edit'))
    expect(flagValue(list.argv, '--repo')).toBe(identity.repository)
    expect(flagValue(list.argv, '--head')).toBe(identity.head)
    expect(flagValue(edit.argv, '--repo')).toBe(identity.repository)
    expect(flagValue(edit.argv, '--body')).toBe(renderPrBody(contract))
    expect(gh.some((entry) => entry.argv.includes('create'))).toBe(false)
  })

  it('refuses push after source changes invalidate policy', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: identity.head } })
    await expect(
      confirmPr({
        worktreePath,
        runDir,
        contract,
        task: { plan_approval: { approved: true } },
        env: envFor(stubs),
        verifyPolicyFn: async () => ({
          ok: false,
          errors: ['repository checker digest changed after author validation'],
        }),
        changedPathsFn: () => [contract.spec_paths[0]],
      }),
    ).rejects.toThrow(/digest changed after author validation/)
    expect(readSpy(stubs.gitSpy)).toEqual([])
    expect(readSpy(stubs.ghSpy)).toEqual([])
  })

})

describe('renderPrBody', () => {
  it('is the PR title plus an automation coverage table from purpose and objects', () => {
    const body = renderPrBody(contract)
    const row = contract.selected_cases[0]
    expect(prIdentity(contract).body).toBe(body)
    expect(body.startsWith(`${contract.pr.title}\n`)).toBe(true)
    expect(body).toContain('## Automation coverage')
    expect(body).toContain('| id | purpose | objects |')
    expect(body).toContain(row.id)
    expect(body).toContain(row.purpose)
    expect(body).toContain(row.objects.join(', '))
    expect(body).not.toContain(row.spec_path)
  })
})
