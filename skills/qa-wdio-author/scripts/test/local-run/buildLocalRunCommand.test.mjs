import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { buildLocalRunCommand } from '../../lib/local-run/buildLocalRunCommand.mjs'
import { localRunSuites } from './fixtures/suites.mjs'

const WORKTREE = '/tmp/wt-sql-view'
const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'

function command(extra = {}) {
  const { sqlView } = localRunSuites()
  return buildLocalRunCommand({
    worktreePath: WORKTREE,
    configPath: sqlView.configPath,
    baseUrl: sqlView.baseUrl,
    username: sqlView.username,
    ...extra,
  })
}

describe('buildLocalRunCommand', () => {
  it('uses worktree tests/wdio and SQL View xml without tcList', () => {
    const { sqlView } = localRunSuites()
    const built = command()
    expect(built.cwd).toBe(join(WORKTREE, 'tests/wdio'))
    expect(built.argv).toEqual([
      'run',
      'regression',
      '--',
      SQL_XML,
      `--baseUrl=${sqlView.baseUrl}`,
      `--params.credentials.username=${sqlView.username}`,
      '--params.credentials.password=',
    ])
    expect(built.argv.join(' ')).not.toContain('--tcList')
    expect(built.envPatch).toEqual({ HEADLESS: '1' })
  })

  it('receipt text is the operator-visible command with empty password', () => {
    const { sqlView } = localRunSuites()
    const { receiptText } = command()
    expect(receiptText).toContain('HEADLESS=1 npm run regression --')
    expect(receiptText).toContain(SQL_XML)
    expect(receiptText).toContain(`--baseUrl=${sqlView.baseUrl}`)
    expect(receiptText).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(receiptText).toMatch(/--params\.credentials\.password=$/m)
    expect(receiptText).not.toContain('--tcList')
    expect(receiptText).not.toMatch(/spectre/i)
    expect(receiptText).not.toMatch(/password=\S/)
  })

  it('receipt may name the password env var without a value', () => {
    const { receiptText } = command({ passwordEnvName: 'WDIO_PRIMARY_PASSWORD' })
    expect(receiptText).toContain('WDIO_PRIMARY_PASSWORD')
    expect(receiptText).toMatch(/--params\.credentials\.password=$/m)
    expect(receiptText).not.toMatch(/password=\S/)
  })
})
