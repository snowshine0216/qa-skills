import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { buildLocalRunCommand } from '../../lib/local-run/buildLocalRunCommand.mjs'

const WORKTREE = '/tmp/wt-bced-5250'
const BASE_URL = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const USER = 'eligible'

function command() {
  return buildLocalRunCommand({
    worktreePath: WORKTREE,
    baseUrl: BASE_URL,
    username: USER,
  })
}

describe('buildLocalRunCommand', () => {
  it('A4: cwd is worktree tests/wdio and argv is regression xml without tcList', () => {
    const built = command()
    expect(built.cwd).toBe(join(WORKTREE, 'tests/wdio'))
    expect(built.argv).toEqual([
      'run',
      'regression',
      '--',
      '--xml=specs/regression/config/ItemInfo_Description.config.xml',
      `--baseUrl=${BASE_URL}`,
      `--params.credentials.username=${USER}`,
      '--params.credentials.password=',
    ])
    expect(built.argv.join(' ')).not.toContain('--tcList')
    expect(built.envPatch).toEqual({ HEADLESS: '1' })
  })

  it('A4: receipt text is the operator-visible command with empty password', () => {
    const { receiptText } = command()
    expect(receiptText).toContain('HEADLESS=1 npm run regression --')
    expect(receiptText).toContain('--xml=specs/regression/config/ItemInfo_Description.config.xml')
    expect(receiptText).toContain(`--baseUrl=${BASE_URL}`)
    expect(receiptText).toContain(`--params.credentials.username=${USER}`)
    expect(receiptText).toMatch(/--params\.credentials\.password=$/m)
    expect(receiptText).not.toContain('--tcList')
    expect(receiptText).not.toMatch(/spectre/i)
    expect(receiptText).not.toMatch(/password=\S/)
  })
})
