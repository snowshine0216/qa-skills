import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { confirmPr } from '../../lib/pr/confirmPr.mjs'
import { prIdentity, renderPrBody } from '../../lib/pr/prIdentity.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { readSpy, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const { sqlView, synthetic } = localRunSuites()

function flagValue(argv, name) {
  const index = argv.indexOf(name)
  return index === -1 ? undefined : argv[index + 1]
}

function assertNoAssigneeOrMerge(argv, receipt) {
  expect(argv).not.toContain('--assignee')
  expect(argv.join(' ')).not.toContain('bohu_mstr')
  expect(argv.join(' ')).not.toMatch(/auto-merge/i)
  expect(argv).not.toContain('merge')
  expect(JSON.stringify(receipt)).not.toContain('--assignee')
  expect(JSON.stringify(receipt)).not.toContain('bohu_mstr')
  expect(JSON.stringify(receipt)).not.toMatch(/auto-merge/i)
}

async function confirmCreate(suite) {
  const root = mkdtempSync(join(tmpdir(), 'qa-wdio-pr-two-'))
  try {
    const runDir = join(root, 'run')
    const worktreePath = join(root, 'wt')
    mkdirSync(runDir, { recursive: true })
    mkdirSync(worktreePath, { recursive: true })
    const stubs = writeStage5Stubs(root, { gh: { head: suite.head } })
    await confirmPr({
      worktreePath,
      runDir,
      contract: suite.contract,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_GIT: stubs.git,
        QA_WDIO_GIT_SPY: stubs.gitSpy,
        QA_WDIO_GH: stubs.gh,
        QA_WDIO_GH_SPY: stubs.ghSpy,
        QA_WDIO_GH_LIST: 'empty',
      },
      task: {},
      verifyPolicyFn: async () => ({ ok: true, errors: [] }),
      changedPathsFn: () => [],
    })
    const gh = readSpy(stubs.ghSpy)
    const list = gh.find((entry) => entry.argv.includes('list'))
    const create = gh.find((entry) => entry.argv.includes('create'))
    const receipt = JSON.parse(readFileSync(join(runDir, 'pr.json'), 'utf8'))
    return { listArgv: list.argv, createArgv: create.argv, receipt }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('two-suite PR identity', () => {
  it('prIdentity matches each contract and bases/heads differ', () => {
    const sql = prIdentity(sqlView.contract)
    const syn = prIdentity(synthetic.contract)
    expect(sql).toMatchObject({
      repository: 'mstr-kiai/web-dossier',
      base: 'm2021',
      head: 'codex/bcin-9122-report-sql-view',
      title: 'BCIN-9122; keep report SQL View coverage',
    })
    expect(sql.body).toBe(renderPrBody(sqlView.contract))
    expect(sql.body).toContain('keep report SQL View coverage')
    expect(sql.body).toContain('SQL View report')
    expect(syn).toMatchObject({
      repository: 'mstr-kiai/web-dossier',
      base: 'release',
      head: 'codex/feat-syn-folder-filter',
      title: 'FEAT-SYN; add folder-filter suite',
    })
    expect(syn.body).toBe(renderPrBody(synthetic.contract))
    expect(syn.body).toContain('add folder-filter suite')
    expect(syn.body).toMatch(/\| none \|/)
    expect(sql.base).not.toBe(syn.base)
    expect(sql.head).not.toBe(syn.head)
    expect(sql.title).not.toBe(syn.title)
  })

  it('gh pr create argv and pr.json match each contract; no assignee or merge', async () => {
    const sql = await confirmCreate(sqlView)
    const syn = await confirmCreate(synthetic)
    const expected = [
      [sql, sqlView],
      [syn, synthetic],
    ]
    for (const [{ listArgv, createArgv, receipt }, suite] of expected) {
      const { repository, base, title } = suite.contract.pr
      expect(flagValue(listArgv, '--repo')).toBe(repository)
      expect(flagValue(listArgv, '--head')).toBe(suite.head)
      expect(flagValue(createArgv, '--repo')).toBe(repository)
      expect(flagValue(createArgv, '--base')).toBe(base)
      expect(flagValue(createArgv, '--head')).toBe(suite.head)
      expect(flagValue(createArgv, '--title')).toBe(title)
      expect(flagValue(createArgv, '--body')).toBe(renderPrBody(suite.contract))
      expect(receipt).toMatchObject({
        title, base, head: suite.head, repository, branch: suite.head, assignee: null,
      })
      assertNoAssigneeOrMerge(createArgv, receipt)
      assertNoAssigneeOrMerge(listArgv, receipt)
    }
    expect(flagValue(sql.createArgv, '--base')).not.toBe(flagValue(syn.createArgv, '--base'))
    expect(flagValue(sql.createArgv, '--head')).not.toBe(flagValue(syn.createArgv, '--head'))
  })
})
