// ADR 0055: the local headless run of the plan's TCs, pure parts: the command and the green rule.
import { describe, expect, it } from 'vitest'
import { localGreen, localRunCommand, redactPassword } from '../../lib/approved/localRun.mjs'

describe('localRunCommand', () => {
  it('runs the regression script headless from tests/wdio with the TCs, the base URL, the tester and an empty password', () => {
    expect(localRunCommand({ worktree: '/wt', baseUrl: 'https://env.example/MicroStrategyLibrary/', tester: 'tester_auto', caseIds: ['TC1', 'TC2'] })).toEqual({
      cwd: '/wt/tests/wdio',
      argv: ['run', 'regression', '--', '--baseUrl=https://env.example/MicroStrategyLibrary/', '--params.credentials.username=tester_auto', '--params.credentials.password=', '--tcList=TC1,TC2'],
      env: { HEADLESS: '1' },
    })
  })
})

describe('localRunCommand with a stored password (SPEC D7)', () => {
  const base = { worktree: '/wt', baseUrl: 'https://env.example/L/', tester: 't', caseIds: ['TC1'] }
  it('puts the password in the argv; absent stays empty', () => {
    expect(localRunCommand({ ...base, password: 'Pw #1' }).argv).toContain('--params.credentials.password=Pw #1')
    expect(localRunCommand(base).argv).toContain('--params.credentials.password=')
  })
  it('redacts the password from any text; an empty password changes nothing', () => {
    expect(redactPassword('login Pw #1 failed, Pw #1', 'Pw #1')).toBe('login [redacted] failed, [redacted]')
    expect(redactPassword('keep', '')).toBe('keep')
  })
})

describe('localGreen', () => {
  const ok = '👉✅ [TC1] opens the menu\n👉✅ [TC2] closes it\n'
  it('green: exit 0 and 👉✅ for every TC', () => {
    expect(localGreen({ exitCode: 0, output: ok, caseIds: ['TC1', 'TC2'] })).toEqual({ green: true, reason: 'local-green' })
  })

  it('red: a non-zero exit, a missing 👉✅, a 👉❌ or 👉🚫, or a skipped TC', () => {
    expect(localGreen({ exitCode: 1, output: ok, caseIds: ['TC1', 'TC2'] })).toEqual({ green: false, reason: 'WDIO exited 1' })
    expect(localGreen({ exitCode: 0, output: '👉✅ [TC1] x\n', caseIds: ['TC1', 'TC2'] })).toEqual({ green: false, reason: 'missing 👉✅ for [TC2]' })
    expect(localGreen({ exitCode: 0, output: `${ok}👉❌ [TC2] retry failed\n`, caseIds: ['TC1', 'TC2'] }).reason).toBe('[TC2] is 👉❌')
    expect(localGreen({ exitCode: 0, output: '👉🚫 [TC1] x\n👉✅ [TC2] x\n', caseIds: ['TC1', 'TC2'] }).reason).toBe('[TC1] is 👉🚫')
    expect(localGreen({ exitCode: 0, output: '👉✅ [TC1] x\n[TC2] pending\n', caseIds: ['TC1', 'TC2'] }).reason).toBe('[TC2] is skipped')
    expect(localGreen({ exitCode: 0, output: ok, caseIds: [] }).reason).toBe('no selected case ids')
  })
})
