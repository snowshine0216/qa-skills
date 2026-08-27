import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildLocalRunCommand } from '../../lib/local-run/buildLocalRunCommand.mjs'
import { LocalRunError } from '../../lib/local-run/localRunError.mjs'
import { runWdio } from '../../lib/local-run/runWdio.mjs'
import { localRunSuites } from './fixtures/suites.mjs'
import { readSpy, writeStage5Stubs } from './fixtures/stubBinaries.mjs'

const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'

function sqlCommand(worktreePath) {
  const { sqlView } = localRunSuites()
  return buildLocalRunCommand({
    worktreePath,
    configPath: sqlView.configPath,
    baseUrl: sqlView.baseUrl,
    username: sqlView.username,
  })
}

describe('runWdio', () => {
  let root
  let cwd

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-runner-'))
    cwd = join(root, 'tests/wdio')
    mkdirSync(cwd, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('throws LocalRunError under VITEST when QA_WDIO_RUNNER is blank', () => {
    const command = sqlCommand(root)
    expect(() => runWdio({
      command,
      env: { ...process.env, VITEST: 'true', QA_WDIO_RUNNER: '' },
    })).toThrow(LocalRunError)
  })

  it('stub runner records cwd, regression argv, HEADLESS=1, empty password', () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const command = sqlCommand(root)
    const result = runWdio({
      command,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_RUNNER: stubs.wdio,
        QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
      },
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('👉✅ [TC81200_1]')
    const spy = readSpy(stubs.wdioSpy)
    expect(spy).toHaveLength(1)
    expect(spy[0].cwd.endsWith('tests/wdio')).toBe(true)
    expect(realpathSync(spy[0].cwd)).toBe(realpathSync(command.cwd))
    expect(spy[0].HEADLESS).toBe('1')
    const argv = spy[0].argv.join(' ')
    expect(argv).toContain('regression')
    expect(argv).toContain(SQL_XML)
    expect(argv).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(argv).toMatch(/--params\.credentials\.password=(?:\s|$)/)
    expect(argv).not.toContain('--tcList')
    expect(argv).not.toMatch(/spectre/i)
  })

  it('pins spawn maxBuffer at 64MiB so WDIO stdout is not truncated', () => {
    const src = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../lib/local-run/runWdio.mjs'),
      'utf8',
    )
    expect(src).toContain('maxBuffer: 64 * 1024 * 1024')
  })
})
