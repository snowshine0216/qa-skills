import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { confirmPr } from '../../lib/pr/confirmPr.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { readSpy, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const { sqlView } = localRunSuites()
const contract = sqlView.contract

describe('confirmPr post-commit policy', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-post-commit-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(runDir, { recursive: true })
    mkdirSync(worktreePath, { recursive: true })
  })

  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('rechecks committed revision after hooks and before push', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: contract.head } })
    const env = {
      ...process.env,
      VITEST: 'true',
      QA_WDIO_GIT: stubs.git,
      QA_WDIO_GIT_SPY: stubs.gitSpy,
      QA_WDIO_GH: stubs.gh,
      QA_WDIO_GH_SPY: stubs.ghSpy,
      QA_WDIO_GH_LIST: 'empty',
    }
    const injected = 'tests/wdio/pageObjects/Injected.js'
    let policyCalls = 0
    await expect(confirmPr({
      worktreePath,
      runDir,
      contract,
      task: { plan_approval: { approved: true } },
      env,
      changedPathsFn: () => (
        policyCalls === 0 ? [contract.spec_paths[0]] : [contract.spec_paths[0], injected]
      ),
      verifyPolicyFn: async (options) => {
        policyCalls += 1
        if (policyCalls === 1) return { ok: true, errors: [] }
        expect(options).toMatchObject({
          sourceMode: 'revision',
          baseRef: `origin/${contract.base}`,
          headRef: 'HEAD',
        })
        return { ok: false, errors: [`undeclared path ${injected}`] }
      },
    })).rejects.toThrow(`undeclared path ${injected}`)
    const git = readSpy(stubs.gitSpy)
    expect(git.some((entry) => entry.argv[0] === 'commit')).toBe(true)
    expect(git.some((entry) => entry.argv[0] === 'push')).toBe(false)
    expect(readSpy(stubs.ghSpy)).toEqual([])
  })
})
