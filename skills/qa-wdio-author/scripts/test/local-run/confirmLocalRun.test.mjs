import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { confirmLocalRun } from '../../lib/local-run/confirmLocalRun.mjs'
import { localRunSuites } from './fixtures/suites.mjs'
import { writeStage5Stubs } from './fixtures/stubBinaries.mjs'

const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'
const PASSWORD_ENV = 'WDIO_PRIMARY_PASSWORD'

describe('confirmLocalRun', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-local-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(join(worktreePath, 'tests/wdio'), { recursive: true })
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  function envFor(stubs) {
    return {
      ...process.env,
      VITEST: 'true',
      QA_WDIO_RUNNER: stubs.wdio,
      QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
    }
  }

  function sqlArgs(stubs) {
    const { sqlView } = localRunSuites()
    return {
      worktreePath,
      contract: sqlView.contract,
      baseUrl: sqlView.baseUrl,
      username: sqlView.username,
      roleEnv: { primary: PASSWORD_ENV },
      runDir,
      env: envFor(stubs),
      task: { plan_approval: { approved: true } },
      verifyPolicyFn: async () => ({ ok: true, errors: [] }),
      changedPathsFn: () => [],
    }
  }

  it('writes the receipt before a green WDIO result', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const result = await confirmLocalRun(sqlArgs(stubs))
    expect(result.verdict.green).toBe(true)
    expect(result.receiptPath).toBe(join(runDir, 'local-run-command.txt'))
    const receipt = readFileSync(result.receiptPath, 'utf8')
    expect(receipt).toContain('HEADLESS=1 npm run regression --')
    expect(receipt).toContain(SQL_XML)
    expect(receipt).toContain(`--baseUrl=${sqlView.baseUrl}`)
    expect(receipt).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(receipt).toContain(PASSWORD_ENV)
    expect(receipt).toMatch(/--params\.credentials\.password=\s*$/m)
    expect(receipt).not.toContain('--tcList')
    expect(receipt).not.toMatch(/spectre/i)
    expect(receipt).not.toMatch(/password=\S/)
    expect(receipt).not.toContain('s3cret')
  })

  it('still writes the receipt when WDIO is red', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, {
      wdio: { caseIds: sqlView.caseIds, exitCode: 0, failId: sqlView.caseIds[0] },
    })
    const result = await confirmLocalRun(sqlArgs(stubs))
    expect(result.verdict.green).toBe(false)
    expect(readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')).toContain('HEADLESS=1')
    expect(readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')).toContain(SQL_XML)
  })

  it('blocks runtime when current architecture or reuse policy fails', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const result = await confirmLocalRun({
      ...sqlArgs(stubs),
      verifyPolicyFn: async () => ({
        ok: false,
        errors: ['wdio-no-raw-selector changed after author validation'],
      }),
    })
    expect(result.verdict.green).toBe(false)
    expect(result.verdict.reason).toContain('wdio-no-raw-selector')
    expect(readFileSync(stubs.wdioSpy, 'utf8')).toBe('')
  })
})
