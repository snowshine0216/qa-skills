import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { confirmLocalRun } from '../../lib/local-run/confirmLocalRun.mjs'
import { writeStage5Stubs } from './fixtures/stubBinaries.mjs'

const BASE_URL = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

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

  it('writes the receipt before a green WDIO result', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { checks: 5, exitCode: 0 } })
    const result = await confirmLocalRun({
      worktreePath,
      baseUrl: BASE_URL,
      username: 'eligible',
      runDir,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_RUNNER: stubs.wdio,
        QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
      },
    })
    expect(result.verdict.green).toBe(true)
    expect(result.receiptPath).toBe(join(runDir, 'local-run-command.txt'))
    const receipt = readFileSync(result.receiptPath, 'utf8')
    expect(receipt).toContain('HEADLESS=1 npm run regression --')
    expect(receipt).toContain('--xml=specs/regression/config/ItemInfo_Description.config.xml')
    expect(receipt).toContain('--params.credentials.username=eligible')
    expect(receipt).toMatch(/--params\.credentials\.password=\s*$/m)
    expect(receipt).not.toContain('--tcList')
    expect(receipt).not.toMatch(/spectre/i)
    expect(receipt).not.toMatch(/password=\S/)
  })

  it('still writes the receipt when WDIO is red', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { checks: 4, exitCode: 0 } })
    const result = await confirmLocalRun({
      worktreePath,
      baseUrl: BASE_URL,
      username: 'eligible',
      runDir,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_RUNNER: stubs.wdio,
        QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
      },
    })
    expect(result.verdict.green).toBe(false)
    expect(readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')).toContain('HEADLESS=1')
  })
})
