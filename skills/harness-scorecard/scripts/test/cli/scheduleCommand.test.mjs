import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LABEL, scheduleCommand } from '../../lib/cli/scheduleCommand.mjs'

describe('schedule install | status | uninstall (fake launchctl, temp HOME)', () => {
  let home, calls, deps, paths
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'hs-home-'))
    paths = { dir: join(home, 'primary', 'output', 'harness-scorecard'), root: join(home, 'primary') }
    calls = []
    deps = { home, uid: 501, env: { PATH: '/usr/bin', HTTPS_PROXY: 'http://p:1' }, launchctl: (args) => { calls.push(args); return { status: 0, stdout: args[0] === 'print' ? 'state = waiting' : '' } } }
  })
  afterEach(() => rmSync(home, { recursive: true, force: true }))
  const plistPath = () => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
  const wrapperPath = () => join(home, 'Library', 'Application Support', 'qa-skills', 'harness-scorecard', 'collect.sh')

  it('install writes one plist, boots out any old one, then bootstraps it', async () => {
    const out = await scheduleCommand(paths, ['install'], deps)
    expect(out).toMatchObject({ exitCode: 0, installed: true, plist: plistPath(), wrapper: wrapperPath(), times: ['09:00', '15:00'] })
    expect(readFileSync(plistPath(), 'utf8')).toContain(`<string>${wrapperPath()}</string>`)
    expect(readFileSync(wrapperPath(), 'utf8')).toMatch(/exec '.+node' '.+run\.mjs' collect/)
    expect(readFileSync(wrapperPath(), 'utf8').split('\n')[1]).toBe('# harness-scorecard twice-daily collect (written by run.sh schedule install)')
    expect(calls).toEqual([['bootout', `gui/501/${LABEL}`], ['bootstrap', 'gui/501', plistPath()]])
  })

  it('status reports installed and loaded with the run times', async () => {
    await scheduleCommand(paths, ['install'], deps)
    expect(await scheduleCommand(paths, ['status'], deps)).toMatchObject({ exitCode: 0, installed: true, loaded: true, times: ['09:00', '15:00'] })
  })

  it('uninstall boots it out and removes the plist; status then says not installed', async () => {
    await scheduleCommand(paths, ['install'], deps)
    expect(await scheduleCommand(paths, ['uninstall'], deps)).toMatchObject({ exitCode: 0, installed: false })
    expect(existsSync(plistPath())).toBe(false)
    expect(existsSync(wrapperPath())).toBe(false)
    expect(await scheduleCommand(paths, ['status'], { ...deps, launchctl: () => ({ status: 113, stdout: '' }) })).toMatchObject({ installed: false, loaded: false })
  })

  it('a failed bootstrap is an environment error, not a silent success', async () => {
    const failing = { ...deps, launchctl: (args) => ({ status: args[0] === 'bootstrap' ? 5 : 0, stdout: '', stderr: 'Bootstrap failed: 5' }) }
    expect(await scheduleCommand(paths, ['install'], failing)).toMatchObject({ exitCode: 2, error: 'LAUNCHCTL_BOOTSTRAP_FAILED' })
  })

  it('an unknown action is a usage error', async () => {
    expect(await scheduleCommand(paths, ['nope'], deps)).toMatchObject({ exitCode: 1, error: 'UNKNOWN_SCHEDULE_ACTION' })
  })
})
